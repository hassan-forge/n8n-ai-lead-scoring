// Sends the sample leads (plus one lead that makes the mock fail) to both test workflows
// and checks what reached every step.
const assert = require('node:assert/strict');
const path = require('path');

const leads = require(path.join(__dirname, '..', '..', 'samples', 'leads.json'));
leads.push({ name: 'Error Test', email: 'err@example.com', message: 'FORCE_ERROR please', expected_label: 'review' });

// A 404 means n8n has not registered the webhook yet and nothing ran, so it is safe to try again.
async function post(url, body) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (res.status !== 404) return res;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`webhook never came up: ${url}`);
}
const byName = (rows) => Object.fromEntries(rows.map((r) => [r.name, r]));
const names = (rows = []) => rows.map((r) => r.name).sort();

(async () => {
  for (const suffix of ['01', '02']) {
    for (const lead of leads) {
      const res = await post(`http://127.0.0.1:5678/webhook/new-lead-${suffix}`, lead);
      assert.equal(res.status, 200, `webhook ${suffix} answered`);
    }
  }
  await new Promise((r) => setTimeout(r, 25000));
  const { requests, collected, errorsServed } = await (await fetch('http://127.0.0.1:5999/results')).json();

  const hot = leads.filter((l) => l.expected_label === 'hot').map((l) => l.name).sort();
  const followUp = leads.filter((l) => ['hot', 'warm'].includes(l.expected_label)).map((l) => l.name).sort();
  for (const suffix of ['01', '02']) {
    const scores = byName(collected[`score-${suffix}`] || []);
    for (const lead of leads) assert.equal(scores[lead.name]?.label, lead.expected_label, `${suffix} ${lead.name}`);
    assert.deepEqual(names(collected[`alert-${suffix}`]), hot, `${suffix} alerts only for hot leads`);
  }
  assert.equal(collected['sheet-01'].length, leads.length, 'every lead reaches the sheet, failed ones too');
  assert.deepEqual(names(collected['followup-02']), followUp, 'follow up only for hot and warm leads');
  assert.deepEqual(names(collected['reminder-02']), followUp, 'reminder after the wait when there is no reply');
  assert.equal(errorsServed, 6, 'the failing AI call was tried 3 times in each workflow');
  for (const body of requests) {
    assert.equal(body.response_format.json_schema.strict, true);
    assert.ok(body.model, 'model is set');
  }
  console.log(`end to end OK: ${requests.length} AI calls, ${leads.length} leads per workflow`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
