// A stand-in for Brave's Answers API: it streams an answer with <citation> and <usage> tags, as
// Brave documents it. Start it in a test, or by hand with: node tests/mock-brave.mjs [port]
//
// The question picks the behaviour: "slow" answers after 4 s, "silent" never, "broken" stops halfway,
// "nothing" gives text without sources, "empty" no text at all, "long" eight sentences; "badkey",
// "grant", "credit", "quota", "rate" and "down" give Brave's errors.
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const ERRORS = { badkey: [422, 'SUBSCRIPTION_TOKEN_INVALID'], credit: [402, 'CREDIT_EXHAUSTED'], quota: [429, 'QUOTA_LIMITED'],
  grant: [403, 'API_KEY_NOT_GRANTED'], rate: [429, 'RATE_LIMITED'], down: [503, 'INTERNAL'] };

export function reply(question) {
  if (/empty/.test(question)) return '';
  if (/long/.test(question)) return Array.from({ length: 8 }, (_, i) => `This is sentence number ${i + 1}.`).join(' ');
  return 'The king of Spain is **Felipe VI**. He has reigned since June 2014.';
}
const citation = (number, url) => `<citation>${JSON.stringify({ start_index: 0, end_index: 10, number, url, favicon: '', snippet: 'A "quoted" snippet' })}</citation>`;
const usage = (cost) => `<usage>${JSON.stringify({ 'X-Request-Requests': 1, 'X-Request-Queries': 1, 'X-Request-Tokens-In': 9876,
  'X-Request-Tokens-Out': 38, 'X-Request-Total-Cost': cost })}</usage>`;
export const event = (content) => `data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content } }] })}\n\n`;

export function startMock({ port = 0, cost = 0.05357, slowMs = 4000 } = {}) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', async () => {
      const json = JSON.parse(body), question = json.messages[0].content.split('Question: ').pop().split('\n')[0];
      requests.push({ headers: req.headers, body: json, question, closed: false });
      const entry = requests[requests.length - 1];
      res.on('close', () => { entry.closed = !res.writableFinished; });
      const error = Object.keys(ERRORS).find((name) => question.includes(name));
      if (error) {
        res.writeHead(ERRORS[error][0], { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ type: 'ErrorResponse', error: { status: ERRORS[error][0], code: ERRORS[error][1], detail: 'no' } }));
        return;
      }
      if (/silent/.test(question)) return;
      if (/slow/.test(question)) await new Promise((r) => setTimeout(r, slowMs));
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const text = reply(question);
      res.write(event(text.slice(0, 11)));
      if (/broken/.test(question)) { setTimeout(() => res.destroy(), 20); return; }
      res.write(event(text.slice(11)));
      // A tag over two chunks, and one event over two writes.
      const sources = /nothing/.test(question) ? '' : citation(1, 'https://www.example.org/king') + citation(2, 'https://news.example.com/a?b=1') + citation(3, 'https://example.org/b');
      res.write(event(sources.slice(0, 25)));
      const rest = event(sources.slice(25));
      res.write(rest.slice(0, 30));
      await new Promise((r) => setTimeout(r, 5));
      res.write(rest.slice(30));
      res.write(`data: ${JSON.stringify({ choices: [], usage: { total_tokens: 9914 } })}\n\n`);
      res.write(event(usage(cost)));
      res.end('data: [DONE]\n\n');
    });
  });
  // Replaces https.request: the same call, sent to the mock.
  const transport = { request: (options, answered) => http.request({ ...options, protocol: 'http:', hostname: '127.0.0.1', port: server.address().port }, answered) };
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({
    requests, transport, port: server.address().port,
    stop: () => new Promise((done) => { server.closeAllConnections(); server.close(done); })
  })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mock = await startMock({ port: Number(process.argv[2] || 38222) });
  console.log('mock Brave on port', mock.port);
}
