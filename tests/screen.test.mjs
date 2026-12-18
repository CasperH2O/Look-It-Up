// The skill from opening to close: the right steps in order, and nothing left running or on screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib, flush, fakeViews, FakeBeSkill } from './helpers.mjs';
const createScreen = lib('screen'), lines = lib('lines');
const ANSWER = { ok: true, answer: 'Felipe VI.', hosts: ['x.org'], untrusted: true, notice: null };

function setup({ fadeMs = 0, openMs = 200, say, remove, add, problem = null, result = ANSWER, heard = { text: 'who is the king', failed: false }, silent, stopped, scene = true, own } = {}) {
  const log = [], views = fakeViews({ remove, add }), hold = {}, hotword = new Set();
  const jibo = { face: { views, tween: { stop() {} } }, jetstream: { events: { hjHeard: { on: (fn) => hotword.add(fn), off: (fn) => hotword.delete(fn) } } }, embodied: { speech: {
    speak(text) {
      log.push('say ' + text);
      if (say) return say(text);
      return silent ? new Promise(() => {}) : Promise.resolve(stopped ? 'STOPPED' : 'SUCCEEDED');
    },
    stop() { log.push('hush'); return Promise.resolve(); }
  } } };
  const picture = {};
  for (const name of ['listening', 'searching', 'speaking', 'problem']) picture[name] = (value) => log.push(name + ' ' + (value.title || value));
  picture.fadeOut = () => { hold.left = (hold.left || 0) + 1; if (scene === 'fade throws') throw Error('x'); return 600; };   // kept out of the log: tested on its own
  picture.destroy = () => log.push('picture gone');
  const service = { problem: () => problem, noticeSaid: () => log.push('notice said'), ask(request) {
    log.push(`ask ${request.language} ${request.question}`);
    request.track(() => { log.push('cancel ask'); });
    return result === 'never' ? new Promise(() => {}) : result === 'throws' ? Promise.reject(Error('x')) : Promise.resolve(result);
  } };
  const made = [], createInstance = () => { made.push(1); if (own === 'throws') throw Error('x'); return service; };
  const listen = () => ({ cancel: () => log.push('cancel listen'), promise: heard === 'never' ? new Promise((r) => { hold.heard = r; }) : Promise.resolve(heard) });
  const Skill = createScreen(jibo, FakeBeSkill, { openMs, closeMs: 20, speakMs: 20, fadeMs, listen, createInstance, scene: scene ? () => picture : () => { throw Error('no PIXI'); } });
  return { skill: new Skill(), views, log, hold, hotword, made, service };
}
const close = (skill) => new Promise((resolve) => skill.close(resolve));
const launch = (question) => ({ asr: { text: '' }, nlu: { entities: { question } } });

test('a question in the phrase: search, answer, close', async () => {
  const { skill, log } = setup();
  skill.open(launch('who is the king'));
  await flush();
  assert.deepEqual(log, ['ask en who is the king', 'searching who is the king', 'speaking who is the king', 'say Felipe VI.']);
  assert.equal(skill.exits, 1);
});
test('no question: ask, listen once, then search', async () => {
  const { skill, log } = setup();
  skill.open({ nlu: { intent: 'menu' } });
  await flush();
  assert.deepEqual(log.slice(0, 3), ['listening ' + lines.ASK, 'say ' + lines.ASK, 'searching who is the king']);
  assert.equal(skill.exits, 1);
});
test('silence closes without a word; a failed listen gets one line', async () => {
  for (const [failed, expected] of [[false, []], [true, ['say ' + lines.NOT_HEARD]]]) {
    const { skill, log } = setup({ heard: { text: '', failed } });
    skill.open();
    await flush();
    assert.deepEqual(log.slice(2), expected);
    assert.equal(skill.exits, 1);
  }
});
test('a dismissal ("never mind") closes without a word and nothing is searched', async () => {
  const { skill, log } = setup({ heard: { text: 'Never mind.', failed: false } });
  skill.open();
  await flush();
  assert.deepEqual(log.slice(2), []);
  assert.equal(skill.exits, 1);
});
test('no key or the limit reached: said before anything is asked', async () => {
  for (const problem of ['no-key', 'daily-limit']) {
    const { skill, log } = setup({ problem });
    skill.open(launch('who'));
    await flush();
    assert.deepEqual(log, ['problem ' + lines.PROBLEMS[problem].title, 'say ' + lines.PROBLEMS[problem].spoken]);
    assert.equal(skill.exits, 1);
  }
});
test('a problem during the search is shown and said', async () => {
  for (const [result, name] of [[{ ok: false, problem: 'nothing-found' }, 'nothing-found'], [{ ok: false, problem: 'odd' }, 'unreachable'], ['throws', 'unreachable']]) {
    const { skill, log } = setup({ result });
    skill.open(launch('who'));
    await flush();
    assert.deepEqual(log.slice(2), ['problem ' + lines.PROBLEMS[name].title, 'say ' + lines.PROBLEMS[name].spoken]);
    assert.equal(skill.exits, 1);
  }
});
test('an answer without sources is said after a warning, in one speech that Jibo can take', async () => {
  const { skill, log } = setup({ result: { ...ANSWER, hosts: [] } });
  skill.open(launch('who'));
  await flush();
  assert.ok(log.includes('say ' + lines.NO_SOURCE + ' Felipe VI.'));
  assert.ok(lines.NO_SOURCE.length + 1 + lines.ANSWER_MAX < 500);
});
test('the month\'s warning is said after the answer', async () => {
  const { skill, log } = setup({ result: { ...ANSWER, notice: lines.NOTICES.used } });
  skill.open(launch('who'));
  await flush();
  assert.deepEqual(log.slice(-3), ['say Felipe VI.', 'say ' + lines.NOTICES.used, 'notice said']);
});
test('interrupted ("Hey Jibo"): nothing more is said or heard, and it closes', async () => {
  const asking = setup({ stopped: true });
  asking.skill.open();
  await flush();
  assert.deepEqual(asking.log.slice(1), ['say ' + lines.ASK]);
  const answering = setup({ stopped: true, result: { ...ANSWER, notice: lines.NOTICES.used } });
  answering.skill.open(launch('who'));
  await flush();
  assert.equal(answering.log.at(-1), 'say Felipe VI.');
  assert.equal(asking.skill.exits + answering.skill.exits, 2);
});
test('the screen makes its service once and keeps it private', async () => {
  const { skill, log, made } = setup();
  for (let i = 0; i < 2; i++) {
    skill.open(launch('who'));
    await flush();
    await close(skill);
  }
  assert.equal(log.filter((line) => line === 'say Felipe VI.').length, 2);
  assert.equal(made.length, 1);
  assert.equal('lookItUpService' in global, false);
});
test('without the service or the picture Jibo still says something and closes', async () => {
  const none = setup({ own: 'throws' });
  none.skill.open(launch('who'));
  await flush();
  assert.equal(none.log.at(-1), 'say ' + lines.PROBLEMS.unreachable.spoken);
  assert.equal(none.skill.exits, 1);
  const blind = setup({ scene: false, fadeMs: 1000 });
  blind.skill.open(launch('who'));
  await flush();
  assert.equal(blind.log.at(-1), 'say Felipe VI.');
  assert.equal(blind.skill.exits, 1, 'no picture to fade: it closes at once');
});
test('a speech that never ends does not keep the skill open', async () => {
  const { skill, log } = setup({ silent: true, result: { ...ANSWER, answer: 'A.' } });
  skill.open(launch('who'));
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(skill.exits, 1);
  assert.equal(log.at(-1), 'hush');
});
test('closing while listening, searching or speaking stops it, and nothing follows', async () => {
  for (const [options, stopped] of [[{ heard: 'never' }, 'cancel listen'], [{ result: 'never' }, 'cancel ask'], [{ silent: true }, 'hush']]) {
    const { skill, log, hold } = setup(options);
    skill.open(options.heard ? undefined : launch('who'));
    await flush();
    await close(skill);
    if (hold.heard) hold.heard({ text: 'too late', failed: false });
    await flush();
    assert.ok(log.includes(stopped), stopped);
    assert.equal(log.at(-1), 'picture gone');
    assert.equal(skill.exits, 0);
    assert.equal(skill.view, null);
  }
});
test('swipe down leaves once', async () => {
  const { skill } = setup({ result: 'never' });
  skill.open(launch('who'));
  const action = skill.view.actions[0];
  assert.equal(action.gesture, 'swipeDown');
  action.data.callback(); action.data.callback();
  assert.equal(skill.exits, 1);
});
test('a close that fails or never finishes still clears the view and the picture', async () => {
  for (const remove of ['never', 'fail']) {
    const { skill, log, views } = setup({ remove, result: 'never' });
    skill.open(launch('who'));
    await flush();
    assert.match(String(await close(skill)), /view_close/);
    assert.equal(skill.view, null);
    assert.equal(log.at(-1), 'picture gone');
    skill.open(launch('again'));
    assert.equal(views.currentView, skill.view);
  }
});
test('opening again while on screen closes the first and keeps the new question', async () => {
  const { skill, views, log } = setup({ result: 'never' });
  skill.open(launch('first'));
  await flush();
  skill.open(launch('second'));
  await flush();
  assert.equal(views.created.length, 2);
  assert.ok(log.indexOf('cancel ask') < log.indexOf('ask en second'));
});
test('"Hey Jibo" during the search drops it and closes without a word', async () => {
  const { skill, log, hotword } = setup({ result: 'never' });
  skill.open(launch('who'));
  await flush();
  assert.equal(hotword.size, 1);
  [...hotword].forEach((heard) => heard());
  await close(skill);
  assert.deepEqual(log.slice(2), ['cancel ask', 'picture gone']);
  assert.deepEqual([skill.exits, hotword.size], [1, 0]);
});
test('nothing watches for "Hey Jibo" after the search or after a close', async () => {
  const answered = setup();
  answered.skill.open(launch('who'));
  await flush();
  assert.equal(answered.hotword.size, 0);
  const closed = setup({ result: 'never' });
  closed.skill.open(launch('who'));
  await flush();
  await close(closed.skill);
  assert.equal(closed.hotword.size, 0);
});
test('opened again and then closed by Be: the waiting opening does not come back', async () => {
  const { skill, views, log } = setup({ result: 'never', remove: 10 });
  skill.open(launch('first'));
  await flush();
  skill.open(launch('second'));
  await close(skill);
  await flush();
  assert.deepEqual([skill.view, skill.session, views.created.length], [null, null, 1]);
  assert.ok(!log.includes('ask en second'));
});
test('a view that fails to open leaves; a close before it is open reports an error, so Be resets the face', async () => {
  const failing = setup({ add: 'fail' });
  failing.skill.open(launch('who'));
  assert.equal(failing.skill.exits, 1);
  const opening = setup({ add: 'never' });
  opening.skill.open(launch('who'));
  assert.ok(await close(opening.skill) instanceof Error);
  assert.deepEqual([opening.skill.view, opening.skill.session, opening.log], [null, null, ['ask en who', 'cancel ask']]);
  await close(failing.skill);                               // Be closes the skill after its exit
  assert.deepEqual([failing.log, failing.hotword.size], [['ask en who', 'cancel ask'], 0], 'the search stops with it');
});
test('a question in the phrase is sent while the screen still appears; without one, or with a problem, nothing is', async () => {
  const opening = setup({ add: 'never', result: 'never' });
  opening.skill.open(launch('who'));
  assert.deepEqual(opening.log, ['ask en who']);
  assert.equal(opening.hotword.size, 1, '"Hey Jibo" is watched from then on');
  const asking = setup({ add: 'never' });
  asking.skill.open(launch(''));
  const limited = setup({ add: 'never', problem: 'daily-limit' });
  limited.skill.open(launch('who'));
  const broken = setup({ add: 'never', own: 'throws' });
  broken.skill.open(launch('who'));
  assert.deepEqual([asking.log, limited.log, broken.log], [[], [], []]);
});
test('"Hey Jibo" while the screen still appears: the search stops and the skill leaves', async () => {
  const { skill, log, hotword } = setup({ add: 'never', result: 'never' });
  skill.open(launch('who'));
  [...hotword].forEach((heard) => heard());
  assert.deepEqual([log, skill.exits, hotword.size], [['ask en who', 'cancel ask'], 1, 0]);
});
test('a view on top of ours: only our own is taken away', async () => {
  const { skill, views, log } = setup({ result: 'never' });
  skill.open(launch('who'));
  await flush();
  const own = skill.view, below = {}, top = { pausedParent: own };
  let destroyed = null;
  Object.assign(own, { viewStateStacked: true, pausedParent: below });
  Object.assign(views, { currentView: top, _viewProcess: { active: false, processQueue: [] }, STATE: { DESTROYED: 'destroyed' }, ComponentGroup: function () {} });
  views.ComponentGroup.prototype.destroy = function () { destroyed = this; };
  assert.equal(await close(skill), undefined);
  assert.deepEqual([destroyed === own, top.pausedParent === below, views.currentView === top, skill.view], [true, true, true, null]);
  assert.equal(log.at(-1), 'picture gone');
});
test('an answer that comes before the screen is up: searching, then speaking at once', async () => {
  const { skill, views, log } = setup({ add: 'manual' });
  skill.open(launch('who'));
  await flush();
  assert.deepEqual(log, ['ask en who']);
  views.opened();
  await flush();
  assert.deepEqual(log, ['ask en who', 'searching who', 'speaking who', 'say Felipe VI.']);
  assert.equal(skill.exits, 1);
});
test('"Hey Jibo" while the screen appears, and the screen is up before Be closes: nothing is said', async () => {
  const { skill, views, log, hotword } = setup({ add: 'manual', result: { ok: false, problem: 'unreachable' } });
  skill.open(launch('who'));
  [...hotword].forEach((heard) => heard());
  views.opened();
  await flush();
  assert.ok(!log.some((entry) => entry.startsWith('say')), log.join(', '));
  await close(skill);
  assert.deepEqual([skill.exits, hotword.size], [1, 0]);
});
test('at the end the picture fades first, then the skill leaves; a close during the fade leaves nothing to do', async () => {
  const ending = setup({ fadeMs: 40 });
  ending.skill.open(launch('who'));
  await flush();
  assert.deepEqual([ending.hold.left, ending.skill.exits], [1, 0]);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(ending.skill.exits, 1);
  const closed = setup({ fadeMs: 40 });
  closed.skill.open(launch('who'));
  await flush();
  await close(closed.skill);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual([closed.hold.left, closed.skill.exits], [1, 0]);
});
test('a picture that fails as it starts to fade still lets the skill close', async () => {
  const { skill, hold } = setup({ scene: 'fade throws', fadeMs: 1000 });
  skill.open(launch('who'));
  await flush();
  assert.deepEqual([hold.left, skill.exits], [1, 1]);
});
test('a view that never opens: the search stops and the skill leaves on its own', async () => {
  const { skill, views, log, hotword } = setup({ add: 'never', result: 'never', openMs: 20 });
  skill.open(launch('who'));
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual([log, skill.exits, skill.session, hotword.size], [['ask en who', 'cancel ask'], 1, null, 0]);
  assert.ok(await close(skill) instanceof Error, 'Be resets the face');
  assert.deepEqual([skill.view, views.currentView, log.length], [null, null, 2]);
});
test('a view that opens after its time: nothing starts', async () => {
  const { skill, views, log } = setup({ add: 'manual', result: 'never', openMs: 20 });
  skill.open(launch('who'));
  await new Promise((r) => setTimeout(r, 40));
  views.opened();
  await flush();
  assert.deepEqual([log, skill.exits], [['ask en who', 'cancel ask'], 1]);
});
test('a speech that ends after its time does not take the end of the next one', async () => {
  const pending = [];
  const { skill, log } = setup({ result: 'never', say: () => new Promise((r) => pending.push(r)) });
  skill.open(launch('who'));
  await flush();
  const session = skill.session;
  assert.equal(await skill.speak(session, ''), false);
  let second = null;
  skill.speak(session, 'B').then((said) => { second = said; });
  pending[0]('STOPPED');
  await flush();
  assert.equal(second, null);
  await close(skill);
  await flush();
  assert.deepEqual([second, log.filter((line) => line === 'hush').length], [false, 2], 'the close still ends it');
});
