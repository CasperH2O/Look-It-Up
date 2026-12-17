// Words and art stay out of the outer 52 px, which Jibo's screen darkens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib } from './helpers.mjs';
const L = lib('layout');

test('every text block stays inside the edge, with all its lines', () => {
  for (const [name, spec] of Object.entries({ question: L.question, title: L.title, body: L.body })) {
    const lines = spec.lines || 1, line = spec.line || spec.size * 1.2;
    // The body grows down from its first line, the others from their middle.
    const top = name === 'body' ? spec.y - line / 2 : spec.y - lines * line / 2;
    assert.ok(spec.x - spec.width / 2 >= L.screen.edge && spec.x + spec.width / 2 <= L.screen.width - L.screen.edge, name);
    assert.ok(top >= L.screen.edge && top + lines * line <= L.screen.height - L.screen.edge, name);
  }
});
test('the land on the earth is a whole map: rows of one length that go round once', () => {
  const world = lib('world'), dots = world.join('').replace(/[^#]/g, '').length / (world.length * world[0].length);
  assert.ok(world.every((row) => row.length === world[0].length && /^[#.]+$/.test(row)));
  assert.equal(world[0].length, 2 * world.length, 'half of it faces us, as wide as it is high');
  assert.ok(dots > 0.2 && dots < 0.4, 'about 29% of the earth is land');
});
test('the earth, the glass and the problem ring stay inside the edge and above the words', () => {
  // The handle ends 1.95 glass radii from the middle, at 45 degrees, and is 0.3 wide.
  const handle = L.searching.lensR * (1.95 * Math.SQRT1_2 + 0.15);
  const lowest = Math.max(L.earth.y + L.earth.r + 14, L.earth.y - L.searching.lift + L.searching.sweepY + handle);
  assert.ok(L.earth.y - L.earth.r - 14 >= L.screen.edge);
  assert.ok(lowest <= L.question.y - L.question.line * L.question.lines / 2);
  assert.ok(L.problem.y - L.problem.ringR - 4 >= L.screen.edge);
});
