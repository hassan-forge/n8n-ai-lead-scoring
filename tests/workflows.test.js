// Offline tests for the two n8n workflows. No n8n, network or API key needed.
// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const load = (file) => JSON.parse(fs.readFileSync(path.join(root, 'workflows', file), 'utf8'));
const workflows = {
  scoring: load('01-ai-lead-scoring.json'),
  followUp: load('02-ai-lead-follow-up.json'),
};
const samples = JSON.parse(fs.readFileSync(path.join(root, 'samples', 'leads.json'), 'utf8'));

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const node = (wf, name) => {
  const found = wf.nodes.find((n) => n.name === name);
  assert.ok(found, `node "${name}" exists`);
  return found;
};
const configOf = (wf) =>
  Object.fromEntries(node(wf, 'Config').parameters.assignments.assignments.map((a) => [a.name, a.value]));

// Runs a Code node the way n8n does in "Run Once for All Items" mode.
async function runCode(wf, name, input, otherNodes = {}) {
  const items = (list) => list.map((json) => ({ json }));
  const nodes = { Config: [configOf(wf)], ...otherNodes };
  const $input = { all: () => items(input), first: () => items(input)[0] };
  const $ = (nodeName) => {
    if (!nodes[nodeName]) throw new Error(`test has no data for node "${nodeName}"`);
    return { all: () => items(nodes[nodeName]), first: () => items(nodes[nodeName])[0] };
  };
  const out = await new AsyncFunction('$input', '$', node(wf, name).parameters.jsCode)($input, $);
  return out.map((item) => item.json);
}

const aiAnswer = (obj) => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(obj) } }] });

for (const [label, wf] of Object.entries(workflows)) {
  test(`${label}: node names are unique and every connection points to a real node`, () => {
    const names = wf.nodes.map((n) => n.name);
    assert.equal(new Set(names).size, names.length);
    for (const [from, conn] of Object.entries(wf.connections)) {
      assert.ok(names.includes(from), `${from} exists`);
      for (const output of conn.main) for (const edge of output) assert.ok(names.includes(edge.node), `${edge.node} exists`);
    }
  });

  test(`${label}: every Code node compiles`, () => {
    for (const n of wf.nodes.filter((x) => x.type === 'n8n-nodes-base.code')) {
      assert.doesNotThrow(() => new AsyncFunction('$input', '$', n.parameters.jsCode), n.name);
    }
  });

  test(`${label}: the webhook takes POST on /new-lead and answers right away`, () => {
    const hook = node(wf, 'New lead');
    assert.equal(hook.parameters.httpMethod, 'POST');
    assert.equal(hook.parameters.path, 'new-lead');
    assert.equal(hook.parameters.responseMode, 'onReceived');
  });
}

test('normalize: cleans a form post and keeps the fields the AI needs', async () => {
  const wf = workflows.scoring;
  const [lead] = await runCode(wf, 'Normalize lead', [
    { headers: {}, body: { 'your-name': '  Sarah Mitchell ', Email: 'x', email: 'SARAH@EXAMPLE.COM', message: 'Need a chatbot', budget: '$3,000' } },
  ]);
  assert.equal(lead.name, 'Sarah Mitchell');
  assert.equal(lead.email, 'sarah@example.com');
  assert.equal(lead.message, 'Need a chatbot');
  assert.equal(lead.source, 'website form');
  assert.equal(lead.has_contact, true);
  assert.ok(!Number.isNaN(Date.parse(lead.received_at)));
});

test('normalize: a lead with no email and no phone is flagged', async () => {
  const [lead] = await runCode(workflows.scoring, 'Normalize lead', [{ body: { name: 'No contact', message: 'hi' } }]);
  assert.equal(lead.has_contact, false);
});

test('scoring request: uses the model and rules from Config and asks for strict JSON', async () => {
  const wf = workflows.scoring;
  const config = configOf(wf);
  const [lead] = await runCode(wf, 'Normalize lead', [{ body: samples[0] }]);
  const [built] = await runCode(wf, 'Build scoring request', [lead]);
  const body = built.request_body;
  assert.equal(body.model, config.openai_model);
  assert.equal(body.reasoning_effort, config.reasoning_effort);
  assert.match(body.messages[0].content, new RegExp(config.hot_lead_rules.slice(0, 20)));
  assert.equal(body.response_format.type, 'json_schema');
  assert.equal(body.response_format.json_schema.strict, true);
  assert.equal(JSON.parse(body.messages[1].content).message, samples[0].message);
  assert.equal(built.lead.email, samples[0].email);
});

test('scoring request: leaves reasoning_effort out when Config has it empty', async () => {
  const wf = structuredClone(workflows.scoring);
  node(wf, 'Config').parameters.assignments.assignments.find((a) => a.name === 'reasoning_effort').value = '';
  const [built] = await runCode(wf, 'Build scoring request', [{ name: 'A', message: 'B' }]);
  assert.equal('reasoning_effort' in built.request_body, false);
});

test('parse score: labels follow the score and the thresholds in Config', async () => {
  const wf = workflows.scoring;
  const built = [{ lead: { name: 'A', email: 'a@example.com' } }, { lead: { name: 'B' } }, { lead: { name: 'C' } }];
  const out = await runCode(
    wf,
    'Parse AI score',
    [aiAnswer({ score: 86, label: 'hot', reason: 'Owner with budget' }), aiAnswer({ score: 55, label: 'warm', reason: 'No budget yet' }), aiAnswer({ score: 7, label: 'cold', reason: 'Spam' })],
    { 'Build scoring request': built },
  );
  assert.deepEqual(out.map((x) => x.label), ['hot', 'warm', 'cold']);
  assert.equal(out[0].email, 'a@example.com');
  assert.equal(out[0].reason, 'Owner with budget');
});

test('parse score: out of range scores are clamped', async () => {
  const [out] = await runCode(workflows.scoring, 'Parse AI score', [aiAnswer({ score: 140, label: 'hot', reason: 'x' })], {
    'Build scoring request': [{ lead: {} }],
  });
  assert.equal(out.score, 100);
});

test('parse score: a failed AI call is saved with the label review', async () => {
  const cases = [
    { error: { message: 'Rate limit reached' } },
    { choices: [{ message: { refusal: 'I cannot help with that' } }] },
    { choices: [{ message: { content: 'not json at all' } }] },
    {},
  ];
  const out = await runCode(workflows.scoring, 'Parse AI score', cases, {
    'Build scoring request': cases.map(() => ({ lead: { email: 'x@example.com' } })),
  });
  for (const row of out) {
    assert.equal(row.label, 'review');
    assert.equal(row.score, null);
    assert.match(row.reason, /^AI scoring failed/);
    assert.equal(row.email, 'x@example.com');
  }
  assert.match(out[0].reason, /Rate limit/);
});

test('parse score: keeps working when the model wraps the JSON in extra text', async () => {
  const [out] = await runCode(
    workflows.scoring,
    'Parse AI score',
    [{ choices: [{ message: { content: 'Here you go:\n{"score": 72, "label": "hot", "reason": "Ready this week"}' } }] }],
    { 'Build scoring request': [{ lead: {} }] },
  );
  assert.equal(out.label, 'hot');
});

test('follow up: uses the AI email when it is valid', async () => {
  const wf = workflows.followUp;
  const [built] = await runCode(wf, 'Build follow up request', [{ name: 'Sarah Mitchell', email: 's@example.com', message: 'Need a chatbot' }]);
  assert.match(built.request_body.messages[0].content, /cal\.com/);
  const [out] = await runCode(wf, 'Parse follow up', [aiAnswer({ subject: 'Your chatbot question', body: 'Hi Sarah, thanks.' })], {
    'Build follow up request': [built],
  });
  assert.equal(out.follow_up_written_by, 'ai');
  assert.equal(out.follow_up_subject, 'Your chatbot question');
  assert.equal(out.email, 's@example.com');
});

test('follow up: falls back to a safe template when the AI call fails', async () => {
  const wf = workflows.followUp;
  const config = configOf(wf);
  const [out] = await runCode(wf, 'Parse follow up', [{ error: { message: 'timeout' } }], {
    'Build follow up request': [{ lead: { name: 'Daniel Reed', email: 'd@example.com' } }],
  });
  assert.equal(out.follow_up_written_by, 'template');
  assert.match(out.follow_up_body, /^Hi Daniel,/);
  assert.ok(out.follow_up_body.includes(config.booking_link));
});

test('samples: every sample lead has the fields the form sends and an expected label', () => {
  for (const lead of samples) {
    for (const key of ['name', 'email', 'message', 'expected_label']) assert.ok(key in lead, key);
    assert.ok(['hot', 'warm', 'cold'].includes(lead.expected_label));
  }
});
