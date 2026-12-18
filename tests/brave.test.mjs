// The Answers client: the request it sends, the stream it reads, and an end to every request.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lib } from './helpers.mjs';
import { startMock, event } from './mock-brave.mjs';
const ask = lib('brave');

const mock = await startMock({ slowMs: 60 });
test.after(() => mock.stop());
const send = (question, more) => ask({ key: 'test-key', message: 'Be brief. Question: ' + question, language: 'en', country: 'us', safeSearch: true, transport: mock.transport, ...more });
const failed = async (question, more) => { try { await send(question, more).promise; } catch (error) { return error; } throw Error('no failure'); };

test('one user message, streaming, with sources, strict safe search and the key in its header', async () => {
  await send('who').promise;
  const { body, headers } = mock.requests.at(-1);
  assert.deepEqual(body, { model: 'brave', stream: true, enable_citations: true, safesearch: 'strict', language: 'en', country: 'us',
    messages: [{ role: 'user', content: 'Be brief. Question: who' }] });
  assert.equal(headers['x-subscription-token'], 'test-key');
});
test('safe search off and another language', async () => {
  await send('wie', { safeSearch: false, language: 'nl', country: 'nl' }).promise;
  const { body } = mock.requests.at(-1);
  assert.deepEqual([body.safesearch, body.language, body.country], ['off', 'nl', 'nl']);
});
test('text, source hosts and the price come out of the stream, also when a tag is split', async () => {
  assert.deepEqual(await send('who').promise, { text: 'The king of Spain is **Felipe VI**. He has reigned since June 2014.',
    hosts: ['example.org', 'news.example.com'], cost: 0.05357 });
});
test('a broken tag or line is dropped, not spoken', () => {
  const parsed = ask.parse(event('Yes.<citation>{oops</citation><usage>[1]</usage>') + 'data: {broken\n\n: comment\n\n');
  assert.deepEqual(parsed, { text: 'Yes.', hosts: [], cost: null });
});
test('Brave\'s errors have a kind, are not charged, and never carry the key', async () => {
  for (const [question, kind] of [['badkey', 'bad-key'], ['grant', 'bad-key'], ['credit', 'no-credit'], ['quota', 'no-credit'], ['rate', 'unreachable'], ['down', 'unreachable']]) {
    const error = await failed(question);
    assert.deepEqual([error.kind, error.charged], [kind, false], question);
    assert.ok(!error.message.includes('test-key'));
  }
});
test('a silent Brave times out, and its connection is closed', async () => {
  const error = await failed('silent', { timeoutMs: 40 });
  assert.deepEqual([error.kind, error.charged], ['unreachable', true]);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(mock.requests.at(-1).closed, true);
});
test('an answer that breaks off is a failure, not half an answer', async () => {
  const error = await failed('broken');
  assert.deepEqual([error.kind, error.charged], ['unreachable', true]);
});
test('cancel ends it at once', async () => {
  const asked = send('slow');
  asked.cancel();
  await assert.rejects(asked.promise, { kind: 'cancelled' });
});
test('no connection, and a key with characters no header may hold', async () => {
  const offline = { request: () => ({ end() {}, abort() {},
    on(name, fn) { if (name === 'error') setImmediate(fn, Object.assign(Error('x'), { code: 'ENOTFOUND' })); } }) };
  const error = await failed('who', { transport: offline });
  assert.deepEqual([error.kind, error.charged], ['unreachable', false]);
  assert.equal((await failed('who', { key: 'a\nb' })).kind, 'bad-key');
});
test('a question counts once it may have reached Brave', async () => {
  const server = http.createServer((req) => { req.resume(); req.on('end', () => req.socket.destroy()); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const to = (target) => ({ request: (options, answered) => http.request({ ...options, protocol: 'http:', agent: false, ...target }, answered) });
  const dropped = await failed('who', { transport: to({ hostname: '127.0.0.1', port: server.address().port }) });
  assert.deepEqual([dropped.kind, dropped.charged], ['unreachable', true]);
  await new Promise((r) => server.close(r));
  const lookup = (host, options, done) => setImmediate(done, Object.assign(Error('x'), { code: 'ENOTFOUND' }));
  const offline = await failed('who', { transport: to({ hostname: 'nowhere.invalid', lookup }) });
  assert.deepEqual([offline.kind, offline.charged], ['unreachable', false]);
  const stuck = { request: () => ({ on() {}, end() {}, abort() {} }) };      // never gets a connection
  assert.equal((await failed('who', { transport: stuck, timeoutMs: 20 })).charged, false);
});
test('an endless answer is stopped', async () => {
  const endless = { request(options, answered) {
    const handlers = {};
    const response = { statusCode: 200, setEncoding() {}, on(name, fn) { handlers[name] = fn; } };
    setImmediate(() => { answered(response); for (let i = 0; i < 3; i++) handlers.data('x'.repeat(ask.STREAM_MAX / 2)); });
    return { on() {}, end() {}, abort() {} };
  } };
  assert.equal((await failed('who', { transport: endless })).message, 'answer too large');
});
