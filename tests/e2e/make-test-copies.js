// Writes test copies of both workflows to ./out:
// OpenAI calls go to the local mock, Sheets and Gmail nodes are disabled (disabled nodes pass data through),
// the wait is 3 seconds, and "Collect" nodes report what reached each step back to the mock.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SRC = path.join(__dirname, '..', '..', 'workflows');
const OUT = path.join(__dirname, 'out');
const MOCK = 'http://127.0.0.1:5999';

function collector(name, tag, position) {
  return {
    parameters: { method: 'POST', url: `${MOCK}/collect/${tag}`, sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json) }}', options: {} },
    id: crypto.randomUUID(),
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position,
  };
}

function copy(file, suffix, id, collect) {
  const wf = JSON.parse(fs.readFileSync(path.join(SRC, file), 'utf8'));
  wf.name = `TEST ${wf.name}`;
  wf.id = id;
  for (const n of wf.nodes) {
    if (n.type === 'n8n-nodes-base.httpRequest' && n.parameters.url.includes('api.openai.com')) {
      n.parameters.url = `${MOCK}/v1/chat/completions`;
      n.parameters.authentication = 'none';
      delete n.parameters.nodeCredentialType;
      n.waitBetweenTries = 1000;
    }
    if (n.type === 'n8n-nodes-base.googleSheets' || n.type === 'n8n-nodes-base.gmail') n.disabled = true;
    if (n.type === 'n8n-nodes-base.wait') Object.assign(n.parameters, { amount: 3, unit: 'seconds' });
    if (n.type === 'n8n-nodes-base.webhook') n.parameters.path = `new-lead-${suffix}`;
  }
  for (const [after, tag] of collect) {
    const pos = wf.nodes.find((n) => n.name === after).position;
    const node = collector(`Collect ${tag}`, `${tag}-${suffix}`, [pos[0] + 100, pos[1] + 160]);
    wf.nodes.push(node);
    wf.connections[after] ??= { main: [[]] };
    wf.connections[after].main[0].push({ node: node.name, type: 'main', index: 0 });
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `test-${suffix}.json`), JSON.stringify(wf, null, 2));
}

copy('01-ai-lead-scoring.json', '01', 'testLeadScore001', [
  ['Parse AI score', 'score'],
  ['Save to Google Sheets', 'sheet'],
  ['Alert me about hot lead', 'alert'],
]);
copy('02-ai-lead-follow-up.json', '02', 'testLeadFollow02', [
  ['Parse AI score', 'score'],
  ['Alert me about hot lead', 'alert'],
  ['Parse follow up', 'followup'],
  ['Send reminder', 'reminder'],
]);
console.log('test copies written to', OUT);
