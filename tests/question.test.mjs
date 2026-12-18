// A question is clean and short before it leaves Jibo, and is taken from a launch phrase.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lib } from './helpers.mjs';
const { clean, fromLaunch, MAX, dismissed } = lib('question');

test('control characters, line breaks and hidden characters go', () => {
  assert.equal(clean('  who\u0000 is\r\n the\u200b  king\u202e? '), 'who is the king ?');
  assert.equal(clean(null), '');
  assert.equal(clean(undefined), '');
});
test('a long question is cut after a whole word, a single long word hard', () => {
  const cut = clean('word '.repeat(100));
  assert.ok(cut.length <= MAX && cut.endsWith('word'));
  assert.equal(clean('a'.repeat(1000)).length, MAX);
});
test('the launch slot, with the words as they were heard when they can be found', () => {
  const launch = (text, question) => fromLaunch({ asr: { text }, nlu: { entities: question === undefined ? {} : { question } } });
  assert.equal(launch('Hey Jibo, search online for who is the king of Spain?', 'who is the king of spain'), 'who is the king of Spain?');
  assert.equal(launch("search the internet for what's new please", 'whats new'), "what's new");
  assert.equal(launch('search for the king of Spain', 'the king of spain'), 'the king of Spain');
  assert.equal(launch('Search online for pancakes, please.', 'pancakes'), 'pancakes');
  assert.equal(launch('search on the internet for who sings "search for me"', 'x'), 'who sings "search for me"');
  assert.equal(launch('', 'who is the king of spain'), 'who is the king of spain');
  assert.equal(launch('search online'), '');
  assert.equal(launch('Search the internet for.'), '');
  // Another skill that opens this one passes the question without a heard sentence.
  assert.equal(fromLaunch({ asr: { text: '', confidence: 1 }, nlu: { intent: 'menu', entities: { domain: '@be/look-it-up', question: 'Wie is de koning van Nederland?' } } }),
    'Wie is de koning van Nederland?');
  assert.equal(fromLaunch(undefined), '');
  assert.equal(fromLaunch({ nlu: { intent: 'menu' } }), '');
});
test('every phrase with a question also works without it, because a pause can end the sentence', () => {
  const { phrases } = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const withQuestion = phrases.filter((phrase) => phrase.endsWith(' {question}'));
  assert.ok(withQuestion.length >= 4);
  for (const phrase of withQuestion) assert.ok(phrases.includes(phrase.replace(' {question}', '')), phrase);
});
test('a reply that means no question is a dismissal only as a whole', () => {
  for (const reply of ['stop', 'Stop.', 'never mind', 'Never mind, Jibo.', 'nothing', 'No thanks!', 'cancel please', 'okay', 'um, forget it', 'that\u2019s all', 'thank you', 'Please.', 'stop it', 'stop stop', 'Cancel that.', 'never mind then', 'no, never mind', 'stop, stop, stop', 'stop please stop'])
    assert.equal(dismissed(reply), true, reply);
  for (const reply of ['the answer is 42', 'take it easy', 'do it later', 'i will call you later', 'is that a call', 'how do I stop a nosebleed',
    'who sings Never Mind', 'is nothing faster than light', 'how deep is a well', 'Jibo', 'Jibo?', 'hey Jibo', 'stop the clock', 'Wie is de koning?', '\u5bcc\u58eb\u5c71\u6709\u591a\u9ad8'])
    assert.equal(dismissed(reply), false, reply);
});
