// Counting: per local day, per month, over restarts, in one small file; each warning once a month.
import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync, readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { lib, temporaryFile, quiet } from './helpers.mjs';
const createBudget = lib('budget');

function setup(day = '2030-05-30') {
  const file = temporaryFile('data/usage.json'), clock = { day };
  const open = () => createBudget({ file: file.path, today: () => clock.day, log: quiet });
  return { file, clock, open, budget: open() };
}
const saved = (file) => JSON.parse(readFileSync(file.path, 'utf8'));
test('counts per day and starts again the next day; the month keeps adding', () => {
  const { file, clock, budget } = setup();
  budget.record(3.98); budget.record(0.01);
  assert.equal(budget.askedToday(), 2);
  clock.day = '2030-05-31';
  assert.equal(budget.askedToday(), 0);
  budget.record(0.01);
  assert.equal(saved(file).spent, 4);
  assert.equal(budget.dueNotice(), 'almost', 'the month kept adding');
  clock.day = '2030-06-01';
  assert.equal(budget.dueNotice(), null, 'a new month starts at zero');
});
test('a restart keeps the count, the spending and the warnings given', () => {
  const { open, budget } = setup();
  budget.record(4.2);
  assert.equal(budget.dueNotice(), 'almost');
  budget.noticeSaid();
  const again = open();
  assert.equal(again.askedToday(), 1);
  assert.equal(again.dueNotice(), null);
  again.record(0.8);
  assert.equal(again.dueNotice(), 'used', 'the spending was kept');
});
test('a warning at 80% and one at 100%, once each, and again the next month', () => {
  const { clock, budget } = setup();
  const due = () => { const notice = budget.dueNotice(); budget.noticeSaid(); return notice; };
  budget.record(3.99);
  assert.equal(due(), null);
  budget.record(0.01);
  assert.deepEqual([due(), due()], ['almost', null]);
  budget.record(1);
  assert.equal(due(), 'used');
  budget.record(1);
  assert.equal(due(), null);
  clock.day = '2030-06-01';
  budget.record(6);
  assert.deepEqual([due(), due()], ['used', null], 'straight past both: only the last one');
});
test('a warning stays due until it was said', () => {
  const { open, budget } = setup();
  budget.record(4.2);
  assert.deepEqual([budget.dueNotice(), budget.dueNotice(), open().dueNotice()], ['almost', 'almost', 'almost']);
});
test('a question without a price counts as a usual one', () => {
  const { file, budget } = setup();
  budget.record(null);
  assert.equal(saved(file).spent, createBudget.UNKNOWN_COST);
});
test('the file stays small however many questions are asked, and leaves nothing beside it', () => {
  const { file, budget } = setup();
  for (let i = 0; i < 3000; i++) budget.record(0.0123456789);
  assert.ok(statSync(file.path).size < createBudget.FILE_MAX);
  assert.deepEqual(readdirSync(dirname(file.path)), ['usage.json']);
});
test('a file that cannot be replaced leaves no half-written one beside it', () => {
  const { file, open } = setup();
  mkdirSync(file.path, { recursive: true });
  open().record(0.01);
  assert.deepEqual(readdirSync(dirname(file.path)), ['usage.json']);
});
test('a broken or odd file starts at zero', () => {
  for (const text of ['{"day"', 'null', '[]', '{"day":"2030-05-30","count":-4,"spent":"x"}', ' '.repeat(5000)]) {
    const { file, open } = setup();
    file.write(text);
    const budget = open();
    assert.equal(budget.askedToday(), 0);
    assert.equal(budget.dueNotice(), null);
    budget.record(0.01);
    assert.deepEqual([saved(file).count, saved(file).spent], [1, 0.01]);
  }
});
test('a folder that cannot be written does not stop the skill', () => {
  const budget = createBudget({ file: '/proc/none/usage.json', today: () => '2030-05-30', log: quiet });
  budget.record(0.01);
  assert.equal(budget.askedToday(), 1);
});
