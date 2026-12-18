// One listening turn: what was heard, and an end whatever the speech service does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib, flush, quiet } from './helpers.mjs';
const listen = lib('listen');

function setup({ result, opens = true, never, refuses } = {}) {
  const calls = { options: null, canceled: 0 };
  const turn = { cancel() { calls.canceled++; return Promise.resolve(); }, promise: never ? new Promise(() => {}) : Promise.resolve(result) };
  const jibo = { jetstream: { startLocalTurn(options) {
    calls.options = options;
    if (refuses) throw Error('needs the microphone permission');
    return opens ? Promise.resolve(turn) : new Promise((resolve) => { calls.open = () => resolve(turn); });
  } } };
  return { jibo, calls };
}
const said = (text, annotation) => ({ result: { asr: { text, annotation } } });

test('the words that were heard', async () => {
  const { jibo, calls } = setup({ result: said(' who is the king ') });
  assert.deepEqual(await listen(jibo, quiet).promise, { text: 'who is the king', failed: false });
  assert.equal(calls.options.sosTimeout, 8);
});
test('silence is not a failure; a long or cut-off sentence still counts', async () => {
  const heard = (result) => listen(setup({ result }).jibo, quiet).promise;
  assert.deepEqual(await heard(said('', 'SOS_TIMEOUT')), { text: '', failed: false });
  for (const note of ['GARBAGE', 'MAX_SPEECH_TIMEOUT', 'FAST_EOS']) assert.equal((await heard(said('a long one', note))).text, 'a long one');
  assert.deepEqual(await heard({ status: 'INTERRUPTED' }), { text: '', failed: false });
  assert.deepEqual(await heard({ status: 'FAILED', message: 'no hub' }), { text: '', failed: true });
  assert.deepEqual(await heard(undefined), { text: '', failed: true });
});
test('a speech service that refuses or never answers', async () => {
  assert.deepEqual(await listen(setup({ refuses: true }).jibo, quiet).promise, { text: '', failed: true });
  const { jibo, calls } = setup({ never: true });
  assert.deepEqual(await listen(jibo, quiet, 20).promise, { text: '', failed: true });
  await flush();
  assert.equal(calls.canceled, 1);
});
test('cancel ends the turn, also one that has not opened yet', async () => {
  const open = setup({ never: true }), turn = listen(open.jibo, quiet);
  await flush();
  turn.cancel(); turn.cancel();
  assert.equal((await turn.promise).text, '');
  await flush();
  assert.equal(open.calls.canceled, 1);

  const late = setup({ never: true, opens: false }), waiting = listen(late.jibo, quiet);
  await flush();
  waiting.cancel();
  late.calls.open();
  await flush();
  assert.equal(late.calls.canceled, 1);
});
