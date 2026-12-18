// A written answer becomes a few plain spoken sentences, and every problem has its words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib } from './helpers.mjs';
const lines = lib('lines'), layout = lib('layout');

test('Markdown, links, source numbers and dashes are not spoken', () => {
  assert.equal(lines.forSpeech('## Answer\n- The **king** is [Felipe](https://x.org) [1][2].\n* See https://a.b/c.'), 'Answer The king is Felipe. See');
  assert.equal(lines.forSpeech('From 1939\u20131975 \u2014 a long time \u201cindeed\u201d.'), 'From 1939 to 1975, a long time indeed.');
});
test('list numbers go, a number that is the answer stays', () => {
  assert.equal(lines.forSpeech('1. Flour.\n2. Milk.'), 'Flour. Milk.');
  assert.equal(lines.forSpeech('1945. The war ended that year.'), '1945. The war ended that year.');
  assert.equal(lines.forSpeech('It is ~50 km.'), 'It is about 50 km.');
});
test('symbols become words of the answer\'s language', () => {
  assert.equal(lines.forSpeech('~50 mensen & 10\u201320 honden.', 'nl'), 'ongeveer 50 mensen en 10 tot 20 honden.');
  assert.equal(lines.forSpeech('~50 & 10\u201320.', 'fr'), 'environ 50 et 10 \u00e0 20.');
});
test('at most three whole sentences', () => {
  const text = Array.from({ length: 8 }, (_, i) => `Sentence ${i + 1}.`).join(' ');
  assert.equal(lines.forSpeech(text), 'Sentence 1. Sentence 2. Sentence 3.');
});
test('short forms, initials and decimals do not end a sentence', () => {
  assert.equal(lines.forSpeech('Dr. J. Smith of the U.S. Senate lives in St. Louis. He is 1.85 m tall. Two. Three.'),
    'Dr. J. Smith of the U.S. Senate lives in St. Louis. He is 1.85 m tall. Two.');
});
test('never longer than the cap, also with one endless sentence', () => {
  const endless = lines.forSpeech('word '.repeat(500));
  assert.ok(endless.length <= lines.ANSWER_MAX && endless.endsWith('word.'));
  const long = 'A fairly long sentence that goes on for a while and then some more to fill the space it has been given here today. ';
  assert.ok(lines.forSpeech(long.repeat(8)).length <= lines.ANSWER_MAX);
  assert.equal(lines.forSpeech(' \n'), '');
});
test('nothing is left that Jibo\'s speech would read as markup', () => {
  assert.equal(lines.forSpeech('AT&T says 3 < 4, <b>5 > 4</b> {x} [y].'), 'AT and T says 3 less than 4, 5 more than 4 x y.');
});
test('the instruction asks for a brief answer and for doubt, and holds the question', () => {
  const message = lines.withInstruction('who?');
  assert.match(message, /one or two short sentences/);
  assert.match(message, /not sure, say so/);
  assert.match(message, /symbols written as words/);
  assert.match(message, /\n\nQuestion: who\?\n\n/);
});
test('the instruction names the language of the answer before and after the question, whatever the question is in', () => {
  assert.match(lines.withInstruction('Wie is de koning?', 'en'), /^Answer in English, whatever the language of the question, /);
  assert.match(lines.withInstruction('Wie is de koning?', 'en'), /Write the whole answer in English\.$/);
  assert.match(lines.withInstruction('who?', 'nl'), /^Answer in Dutch,[^]*in Dutch\.$/);
  assert.match(lines.withInstruction('who?', 'fr'), /^Answer in French,[^]*in French\.$/);
  assert.match(lines.withInstruction('who?'), /^Answer in English,[^]*in English\.$/);
});
test('every problem has a title, text, spoken line and a ring colour', () => {
  for (const [name, p] of Object.entries(lines.PROBLEMS)) {
    for (const key of ['title', 'body', 'spoken']) assert.ok(p[key] && p[key].length < 130, name + ' ' + key);
    assert.ok(layout.gradient[p.color], name + ' color');
  }
});
