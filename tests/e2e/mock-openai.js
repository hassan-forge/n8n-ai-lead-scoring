// A tiny stand in for the OpenAI Chat Completions API, plus a collector for test results.
// The mock scores with simple keyword rules so the expected labels are known in advance.
const http = require('http');

const requests = [];
const collected = {};
let errorsServed = 0;

const send = (res, code, obj) => {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
};

http
  .createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      if (req.method === 'GET' && req.url === '/results') return send(res, 200, { requests, collected, errorsServed });
      let body = {};
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        return send(res, 400, { error: { message: 'bad json' } });
      }
      if (req.url.startsWith('/collect/')) {
        (collected[req.url.slice('/collect/'.length)] ??= []).push(body);
        return send(res, 200, { ok: true });
      }
      if (req.url !== '/v1/chat/completions') return send(res, 404, { error: { message: 'not found' } });

      requests.push(body);
      const kind = body?.response_format?.json_schema?.name;
      const user = JSON.parse(body.messages?.[1]?.content || '{}');
      const text = `${user.message || ''} ${user.budget || ''} ${user.timeline || ''}`.toLowerCase();
      let answer;
      if (kind === 'lead_score') {
        if (text.includes('force_error')) {
          errorsServed += 1;
          return send(res, 500, { error: { message: 'mock server error' } });
        }
        if (/internship|rank your website|free audit/.test(text)) answer = { score: 6, label: 'cold', reason: 'Not a buyer.' };
        else if (/(budget|\$|approved)/.test(text) && /(this month|next week)/.test(text)) answer = { score: 88, label: 'hot', reason: 'Has budget and wants to start soon.' };
        else answer = { score: 55, label: 'warm', reason: 'Interested but no budget or date yet.' };
      } else if (kind === 'follow_up_email') {
        answer = { subject: 'About your request', body: `Hi ${(user.name || 'there').split(' ')[0]}, thanks for reaching out.` };
      } else {
        return send(res, 400, { error: { message: 'unknown response_format' } });
      }
      send(res, 200, {
        id: 'chatcmpl-mock',
        object: 'chat.completion',
        model: body.model,
        choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(answer) }, finish_reason: 'stop' }],
      });
    });
  })
  .listen(5999, '127.0.0.1', () => console.log('mock OpenAI listening on 127.0.0.1:5999'));
