// The service both doors use: key and limits first, one request at a time, a small short-lived
// cache, and a result for every question.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib, flush, quiet, temporaryFile } from './helpers.mjs';
const createService = lib('service'), createBudget = lib('budget'), lines = lib('lines');
const FOUND = { text: 'Felipe VI. [1]', hosts: ['example.org'], cost: 0.01 };

function setup({ settings = {}, answer = async () => FOUND, cacheMs } = {}) {
  const sent = [], values = { apiKey: 'k', safeSearch: true, dailyLimit: 20, ...settings };
  const budget = createBudget({ file: temporaryFile('usage.json').path, today: () => '2030-05-30', log: quiet });
  const brave = (options) => {
    let cancel;
    const entry = { ...options, cancelled: false };
    sent.push(entry);
    const promise = Promise.race([answer(options), new Promise((_, reject) => {
      cancel = () => { entry.cancelled = true; reject(Object.assign(Error('cancelled'), { kind: 'cancelled', charged: true })); };
    })]);
    return { promise, cancel };
  };
  const service = createService({ version: '1.0.0', log: quiet, budget, readSettings: () => values, brave, cacheMs });
  return { service, api: service.api, sent, budget, values };
}
test('an answer: cut for speech, marked as untrusted data, with its source hosts', async () => {
  const { api, sent } = setup();
  assert.deepEqual(await api.ask({ question: 'who?' }), { ok: true, answer: 'Felipe VI.', hosts: ['example.org'], untrusted: true, notice: null });
  assert.equal(sent[0].language, 'en');
  assert.match(sent[0].message, /\n\nQuestion: who\?\n\n/);
});
test('without a key nothing is sent', async () => {
  const { api, sent } = setup({ settings: { apiKey: '' } });
  assert.equal(api.problem(), 'no-key');
  assert.deepEqual(await api.ask({ question: 'who?' }), { ok: false, problem: 'no-key', line: lines.PROBLEMS['no-key'].spoken });
  assert.equal(sent.length, 0);
});
test('the daily limit counts questions sent; a cached answer still comes', async () => {
  const { api, sent, values } = setup({ settings: { dailyLimit: 2 } });
  await api.ask({ question: 'one' }); await api.ask({ question: 'two' });
  assert.equal(api.problem(), 'daily-limit');
  assert.equal((await api.ask({ question: 'three' })).problem, 'daily-limit');
  assert.equal((await api.ask({ question: 'ONE' })).ok, true);
  assert.equal(sent.length, 2);
  values.dailyLimit = 3;
  assert.equal((await api.ask({ question: 'three' })).ok, true, 'a raised limit counts at once');
});
test('the question is cleaned and an empty one is not sent', async () => {
  const { api, sent } = setup();
  assert.equal((await api.ask({ question: ' \u0000 ' })).problem, 'no-question');
  assert.equal((await api.ask()).problem, 'no-question');
  await api.ask({ question: 'who\n' + 'x '.repeat(400), language: 'fr' });
  assert.ok(sent[0].message.split('Question: ')[1].split('\n')[0].length <= 300);
  assert.equal(sent[0].language, 'fr');
  assert.match(sent[0].message, /^Answer in French,/);
  await api.ask({ question: 'who', language: 'xx' });
  assert.equal(sent[1].language, 'en');
});
test('no text is "no solid answer"; an answer without sources is given with no hosts; both counted, not cached', async () => {
  for (const [found, problem, answer] of [[{ ...FOUND, text: '' }, 'nothing-found', undefined], [{ ...FOUND, hosts: [] }, undefined, 'Felipe VI.']]) {
    const { api, sent, budget } = setup({ answer: async () => found });
    const result = await api.ask({ question: 'who' });
    assert.deepEqual([result.problem, result.answer, result.hosts], [problem, answer, answer && []]);
    await api.ask({ question: 'who' });
    assert.equal(sent.length, 2);
    assert.equal(budget.askedToday(), 2);
  }
});
test('a failure counts only when Brave may charge for it', async () => {
  for (const [kind, charged, count] of [['bad-key', false, 0], ['unreachable', true, 1], ['odd', false, 0]]) {
    const { api, budget } = setup({ answer: async () => { throw Object.assign(Error('x'), { kind, charged }); } });
    assert.equal((await api.ask({ question: 'who' })).problem, kind === 'odd' ? 'unreachable' : kind);
    assert.equal(budget.askedToday(), count);
  }
});
test('the month\'s warning comes with every answer until it was said', async () => {
  const { api } = setup({ answer: async () => ({ ...FOUND, cost: 4.5 }) });
  assert.equal((await api.ask({ question: 'one' })).notice, lines.NOTICES.almost);
  assert.equal((await api.ask({ question: 'one' })).notice, lines.NOTICES.almost, 'the first was interrupted');
  api.noticeSaid();
  assert.equal((await api.ask({ question: 'one' })).notice, null);
  assert.equal((await api.ask({ question: 'two' })).notice, lines.NOTICES.used);
  api.noticeSaid();
  assert.equal((await api.ask({ question: 'three' })).notice, null);
});
test('one request at a time: the same question joins it, another is told to wait', async () => {
  let finish;
  const { api, sent } = setup({ answer: () => new Promise((r) => { finish = () => r(FOUND); }) });
  const first = api.ask({ question: 'who' }), same = api.ask({ question: 'Who' });
  assert.equal((await api.ask({ question: 'what' })).problem, 'busy');
  finish();
  assert.equal((await first).ok && (await same).ok, true);
  assert.equal(sent.length, 1);
  assert.equal((await api.ask({ question: 'who' })).ok, true);
});
test('callers that share a request: one of them gets the warning, and not one that gave up', async () => {
  let finish;
  const { api } = setup({ answer: () => new Promise((r) => { finish = () => r({ ...FOUND, cost: 4.5 }); }) });
  const asked = [1, 2, 3].map((n) => api.ask({ question: 'who', track: (cancel) => { if (n === 1) cancel(); } }));
  finish();
  const notices = (await Promise.all(asked)).map((result) => result.notice);
  assert.equal(notices.filter(Boolean).length, 1);
  assert.equal(notices[0] || null, null);
});
test('a request stops when the last one waiting gives up, and the next question can go', async () => {
  const { api, sent } = setup({ answer: () => new Promise(() => {}) });
  const cancels = [];
  const track = (cancel) => cancels.push(cancel);
  const first = api.ask({ question: 'who', track });
  api.ask({ question: 'who', track });
  cancels[0](); cancels[0]();
  assert.equal(sent[0].cancelled, false);
  cancels[1]();
  assert.equal(sent[0].cancelled, true);
  assert.equal((await first).ok, false);
  api.ask({ question: 'what' });
  assert.equal(sent.length, 2);
});
test('the cache holds at most 20 answers, each for a limited time', async () => {
  const { api, sent } = setup({ settings: { dailyLimit: 100 }, cacheMs: 60 });
  for (let i = 0; i <= createService.CACHE_MAX; i++) await api.ask({ question: 'q' + i });
  await api.ask({ question: 'q0' });
  assert.equal(sent.length, createService.CACHE_MAX + 2, 'the oldest had gone');
  await api.ask({ question: 'q0' });
  assert.equal(sent.length, createService.CACHE_MAX + 2);
  await new Promise((r) => setTimeout(r, 90));
  await api.ask({ question: 'q0' });
  assert.equal(sent.length, createService.CACHE_MAX + 3);
});
test('safe search is part of what an answer is kept for', async () => {
  const { api, sent, values } = setup();
  await api.ask({ question: 'who' });
  values.safeSearch = false;
  await api.ask({ question: 'who' });
  assert.deepEqual(sent.map((s) => s.safeSearch), [true, false]);
});
test('stop cancels the request and answers everything after it', async () => {
  const { service, api, sent } = setup({ answer: () => new Promise(() => {}) });
  const asked = api.ask({ question: 'who' });
  service.stop();
  await flush();
  assert.equal((await asked).ok, false);
  assert.equal((await api.ask({ question: 'who' })).problem, 'unreachable');
  assert.equal(sent.length, 1);
});
test('the key is never in the log', async () => {
  const logged = [];
  const log = { info: (...a) => logged.push(a.join(' ')), warn: (...a) => logged.push(a.join(' ')) };
  const budget = createBudget({ file: temporaryFile('usage.json').path, today: () => '2030-05-30', log });
  const run = (brave) => createService({ log, budget, brave, readSettings: () => ({ apiKey: 'secret-key', safeSearch: true, dailyLimit: 20 }) }).api.ask({ question: 'my question' });
  await run(() => ({ promise: Promise.resolve(FOUND), cancel() {} }));
  await run(() => ({ promise: Promise.reject(Object.assign(Error('Brave answered 500'), { kind: 'unreachable' })), cancel() {} }));
  assert.equal(logged.length, 2);
  assert.ok(!/secret-key|my question/.test(logged.join()));
});
