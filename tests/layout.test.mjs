// Words and art stay out of the outer 52 px, which Jibo's screen darkens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib } from './helpers.mjs';
const L = lib('layout');
const fitsIn = (width) => (line) => line.length <= width;      // a font whose every letter is 1 wide

test('every text block stays inside the edge, with all its lines', () => {
  for (const [name, spec] of Object.entries({ question: L.question, title: L.title, body: L.body })) {
    const lines = spec.lines || 1, line = spec.line || spec.size * 1.2;
    // The body grows down from its first line, the others from their middle.
    const top = name === 'body' ? spec.y - line / 2 : spec.y - lines * line / 2;
    assert.ok(spec.x - spec.width / 2 >= L.screen.edge && spec.x + spec.width / 2 <= L.screen.width - L.screen.edge, name);
    assert.ok(top >= L.screen.edge && top + lines * line <= L.screen.height - L.screen.edge, name);
  }
});
test('the land on the earth is a whole globe: dots as far apart sideways as up and down, where they face us', () => {
  const world = lib('world'), equator = world[world.length / 2].length;
  assert.ok(world.every((row) => /^[#.]+$/.test(row)));
  world.forEach((row, j) => {
    const sin = 1 - 2 * (j + 0.5) / world.length, across = 2 * Math.PI * Math.sqrt(1 - sin * sin) / row.length, down = 2 / world.length;
    assert.ok(Math.abs(across / down - 1) < 0.05, 'row ' + j);
  });
  assert.equal(equator, Math.round(Math.PI * world.length));
  // Every row is an equal share of the globe's surface, so land is counted per row.
  const land = world.reduce((sum, row) => sum + row.replace(/[^#]/g, '').length / row.length, 0) / world.length;
  assert.ok(land > 0.2 && land < 0.4, 'about 29% of the earth is land');
});
test('the earth, the glass and the problem ring stay inside the edge and above the words', () => {
  // The handle ends 1.95 glass radii from the middle, at 45 degrees, and is 0.3 wide.
  const handle = L.searching.lensR * (1.95 * Math.SQRT1_2 + 0.15);
  const lowest = Math.max(L.earth.y + L.earth.r + 14, L.earth.y - L.searching.lift + L.searching.sweepY + handle);
  assert.ok(L.earth.y - L.earth.r - 14 >= L.screen.edge);
  assert.ok(lowest <= L.question.y - L.question.line * L.question.lines / 2);
  assert.ok(L.problem.y - L.problem.ringR - 4 >= L.screen.edge);
});
test('a text block keeps its lines when they fit, and its last line is cut with an ellipsis when not', () => {
  assert.deepEqual(L.cutLines(['one two', 'three'], 3, fitsIn(7)), ['one two', 'three']);
  assert.deepEqual(L.cutLines(['aaa', 'bbb', 'ccc', 'ddd'], 3, fitsIn(5)), ['aaa', 'bbb', 'ccc\u2026']);
  assert.deepEqual(L.cutLines(['aaa bbb', 'ccc, ddd', 'eee'], 2, fitsIn(5)), ['aaa bbb', 'ccc\u2026'], 'after a word, no comma');
  assert.deepEqual(L.cutLines(['abcdef', 'gh'], 1, fitsIn(4)), ['abc\u2026'], 'one long word is cut by letters');
});
test('the question keeps its closing quote when it is cut, and the cut always ends', () => {
  const lines = L.cutLines(['\u201Caaa bbb', 'ccc ddd', 'eee\u201D'], 2, fitsIn(8), '\u201D');
  assert.deepEqual(lines, ['\u201Caaa bbb', 'ccc\u2026\u201D']);
  assert.ok(lines.every(fitsIn(8)));
  assert.deepEqual(L.cutLines(['ab', 'cd', 'ef', 'gh'], 3, () => false), ['ab', 'cd', '\u2026']);
});
