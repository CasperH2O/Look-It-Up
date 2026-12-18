// The picture's life with a stand-in for PIXI: each state shows what belongs to it, and after
// destroy() nothing moves, nothing is kept, and an SDK that freed the layer first does no harm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib, quiet } from './helpers.mjs';
const createScene = lib('scene'), lines = lib('lines');

// PIXI 4.6.2's TextMetrics.wordWrap with every letter 20 px wide, its quirk included: a word wider than a
// line is broken by letters (breakWords), and the space before it is not counted, so that line can be
// one space wider than the width.
const letters = (text) => text.length * 20;
function wrapText(text, style) {
  const width = style.wordWrapWidth, lines = [''];
  let left = width;
  text.split(' ').forEach((word, j) => {
    if (style.breakWords && letters(word) > width) {
      [...word].forEach((letter, c) => {
        if (letters(letter) > left) { lines.push(letter); left = width - letters(letter); return; }
        if (c === 0 && j > 0) lines[lines.length - 1] += ' ';
        lines[lines.length - 1] += letter;
        left -= letters(letter);
      });
    } else if (j === 0 || letters(' ' + word) > left) {
      if (j > 0) lines.push('');
      lines[lines.length - 1] += word;
      left = width - letters(word);
    } else {
      lines[lines.length - 1] += ' ' + word;
      left -= letters(' ' + word);
    }
  });
  return lines;
}

function setup() {
  const made = { textures: 0, freed: 0, texts: [], styles: [], measured: new Set() }, frames = [], clock = { t: 0 }, logged = [];
  class Node {
    constructor() { this.children = []; this.transform = {}; this.parent = null; const point = () => ({ set(x, y) { this.x = x; this.y = y; } });
      this.position = point(); this.scale = point(); this.anchor = point(); this.pivot = point(); this.visible = true; }
    addChild(child) { child.parent = this; this.children.push(child); }
    removeChild(child) { this.children = this.children.filter((c) => c !== child); child.parent = null; }
    destroy() { if (!this.transform) throw Error('destroyed twice'); this.transform = null; this.children.forEach((c) => c.destroy()); }
  }
  class Graphics extends Node { beginFill() {} drawCircle() {} endFill() {} clear() {} lineStyle() {} drawEllipse() { if (!this.transform) throw Error('drawn after destroy'); } }
  class Text extends Node {
    constructor(text, style) { super(); made.texts.push(text); made.styles.push(style); }
    destroy() { if (this.parent) this.parent.removeChild(this); super.destroy(); }
  }
  class TextStyle { constructor(options) { Object.assign(this, { wordWrap: false, breakWords: false }, options); } }
  const TextMetrics = {
    measureText(text, style, wordWrap) {
      made.measured.add(style);
      const lines = wordWrap || style.wordWrap ? wrapText(text, style) : text.split('\n');
      return { lines, width: Math.max(...lines.map(letters)) };
    }
  };
  const PIXI = { Container: Node, Sprite: Node, Graphics, Text, TextStyle, TextMetrics,
    Texture: { fromCanvas() { made.textures++; return { destroy() { made.freed++; } }; } } };
  const gradient = { addColorStop() {} };
  const context = new Proxy({}, { get: (o, key) => key in o ? o[key] : () => gradient });
  const document = { createElement: () => ({ getContext: () => context }) };
  const parent = new Node();
  const log = { ...quiet, info: (...words) => logged.push(words.join(' ')) };
  const scene = createScene({ PIXI, document, parent, log, now: () => clock.t, frame: (fn) => frames.push(fn) });
  const step = (ms) => { clock.t += ms; frames.splice(0).forEach((fn) => fn()); };
  return { scene, parent, made, frames, step, logged };
}
test('every state draws, and its words replace the last ones', () => {
  const { scene, made, step, parent } = setup();
  scene.listening(lines.ASK); step(40);
  scene.searching('word '.repeat(80).trim()); step(40);
  scene.speaking('who?'); step(40);
  for (const problem of Object.values(lines.PROBLEMS)) { scene.problem(problem); step(40); }
  assert.equal(made.texts[1].split('\n').length, 3);
  assert.ok(made.texts[1].endsWith('\u2026\u201D'));
  assert.equal(made.texts[2], '\u201Cwho?\u201D');
  const words = parent.children[0].children.at(-1);
  assert.equal(words.children.length, 2, 'only the last problem\'s title and text');
});
test('the words are wrapped to the width of their block and drawn with the style they were measured with', () => {
  const { scene, made, step } = setup(), L = lib('layout');
  scene.searching('word '.repeat(80).trim()); step(40);
  scene.speaking('a'.repeat(200)); step(40);
  scene.problem(lines.PROBLEMS['bad-key']); step(40);
  scene.searching('hi ' + 'a'.repeat(200)); step(40);
  const [question, long, title, body, after] = made.texts.map((text, i) => ({ lines: text.split('\n'), style: made.styles[i] }));
  for (const [block, spec] of [[question, L.question], [long, L.question], [body, L.body]]) {
    assert.ok(block.lines.length <= spec.lines && block.lines.every((line) => letters(line) <= spec.width));
    assert.ok(made.measured.has(block.style), 'measured with the style it is drawn with');
    assert.equal(block.style.wordWrap, false, 'PIXI draws the lines as given');
  }
  assert.equal(long.lines.length, 3, 'one long word is broken by letters');
  assert.ok(long.lines[2].endsWith('\u2026\u201D'));
  assert.ok(after.lines.every((line) => letters(line) <= L.question.width + letters(' ')), 'at most a space over');
  assert.equal(body.lines.length, 2);
  assert.equal(title.style.fontWeight, 'bold');
  assert.equal(body.style.fontWeight, 'normal');
});
test('every colour of a problem has its ring', () => {
  const { scene, step } = setup();
  for (const problem of Object.values(lines.PROBLEMS)) assert.doesNotThrow(() => { scene.problem(problem); step(40); });
});
test('destroy stops the movement and frees every texture, once', () => {
  const { scene, parent, made, frames, step } = setup();
  scene.searching('who?');
  scene.destroy(); scene.destroy();
  assert.equal(parent.children.length, 0);
  assert.equal(made.freed, made.textures);
  step(40);
  assert.equal(frames.length, 0);
  scene.speaking('late');
});
test('a layer the SDK destroyed first', () => {
  const { scene, parent, made, step } = setup();
  scene.searching('who?');
  parent.destroy();
  step(40);
  scene.destroy();
  assert.equal(made.freed, made.textures);
});
test('the land lies on the sphere: what faces us is where layout.js says, the far side is hidden, and it turns east', () => {
  const { scene, parent, step } = setup(), L = lib('layout'), world = lib('world');
  const places = world.flatMap((row) => [...row].map((c, i) => c === '#' && 2 * Math.PI * ((i + 0.5) / row.length - 0.5)).filter((lon) => lon !== false));
  const groups = [];
  const walk = (node) => { if (node.children.length === places.length) groups.push(node); node.children.forEach(walk); };
  const facing = () => { groups.length = 0; walk(parent); return groups[1].children; };    // the big earth's dots
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  for (const [show, rot] of [[() => scene.listening(lines.ASK), L.earth.rest], [() => scene.problem(lines.PROBLEMS.busy), L.problem.rot]]) {
    show(); step(40);
    const dots = facing();
    dots.forEach((dot, i) => assert.equal(dot.visible, Math.cos(places[i] + 2 * Math.PI * rot) > 0, 'only the near side'));
    const middle = dots.map((dot, i) => [dot, i]).filter(([dot]) => dot.visible).sort((a, b) => Math.abs(a[0].x) - Math.abs(b[0].x))[0][1];
    assert.ok(Math.abs(wrap(places[middle] + 2 * Math.PI * rot)) < 0.06, 'the longitude of rot is in the middle');
  }
  scene.speaking('who?'); step(40);
  const dots = facing(), i = dots.findIndex((dot) => dot.visible && Math.abs(dot.x) < 20), before = dots[i].x;
  step(300);
  assert.ok(dots[i].x > before, 'land moves to the right as the earth turns');
});

// The land groups (faint land and dots) of each earth that exists, in the order they were made.
function landGroups(parent) {
  const count = lib('world').join('').replace(/[^#]/g, '').length, found = [];
  const walk = (node) => { if (node.children.length === count) found.push(node); node.children.forEach(walk); };
  walk(parent);
  return found;
}
test('both earths are made before anything moves, and the time it took is logged', () => {
  const { parent, logged } = setup();
  assert.equal(landGroups(parent).length, 4);
  assert.match(logged[0], /^picture made in \d+ ms$/);
});
test('the question stays on screen from searching to speaking, and new words replace old ones', () => {
  const { scene, made, step, parent } = setup(), words = parent.children[0].children.at(-1);
  scene.searching('who?'); step(40);
  scene.speaking('who?'); step(40);
  assert.equal(made.texts.length, 1, 'the same question is not drawn again');
  assert.equal(words.children.length, 1, 'and it is still on screen');
  scene.problem(lines.PROBLEMS.busy);
  scene.listening(lines.ASK);
  scene.searching('who?');
  assert.equal(made.texts.length, 5, 'title and text, the prompt, the question');
  assert.equal(words.children.length, 1, 'only the last words are on screen');
});
test('from searching to speaking the glass fades out, the rings fade in and the earth slows down gently', () => {
  const { scene, parent, step } = setup(), L = lib('layout');
  const layer = parent.children[0], rings = layer.children[0], lens = layer.children[6];    // rings, earth, shade, 3 problem rings, glass
  scene.searching('who?');
  for (let i = 0; i < 60; i++) step(33);                    // up to speed
  const dots = landGroups(parent)[1].children;
  const angle = (dot) => Math.asin(dot.x / Math.sqrt(L.earth.r ** 2 - dot.position.y ** 2));
  const moved = () => {                                     // how far the earth turned in one frame, by a dot near the middle
    const dot = dots.filter((d) => d.visible).sort((a, b) => Math.abs(angle(a)) - Math.abs(angle(b)))[0], before = angle(dot);
    step(33);
    return angle(dot) - before;
  };
  const searching = moved();
  scene.speaking('who?');
  assert.equal(lens.visible, true, 'the glass is still there');
  assert.ok(Math.max(...rings.children.map((r) => r.alpha)) < 0.01, 'the rings start unseen');
  const first = moved();
  assert.ok(first > searching * 0.9, 'no sudden change of speed');
  assert.ok(lens.alpha > 0.9 && lens.alpha < 1);
  for (let k = 0; k < 25; k++) step(33);                    // 0.86 s: the voice has not started yet
  assert.ok(Math.max(...rings.children.map((r) => r.alpha)) < 0.01, 'the rings wait for the voice');
  assert.ok(lens.visible && lens.alpha < 0.2, 'the glass is nearly gone');
  for (let k = 0; k < 20; k++) step(33);
  assert.equal(lens.visible, false, 'the glass is gone after the fade');
  assert.ok(Math.max(...rings.children.map((r) => r.alpha)) > 0.2, 'the rings are there');
  const speaking = moved();
  assert.ok(Math.abs(speaking / searching - L.searching.turnMs / L.speaking.turnMs) < 0.1, 'at the speaking speed');
});
test('a problem during the search takes the glass away at once', () => {
  const { scene, parent, step } = setup(), lens = parent.children[0].children[6];
  scene.searching('who?');
  for (let i = 0; i < 10; i++) step(33);
  scene.problem(lines.PROBLEMS.unreachable);
  assert.equal(lens.visible, false);
  step(33);
  assert.equal(lens.visible, false);
});
test('one log line a state says how often the picture moved, and when it stalled longest', () => {
  const { scene, step, logged } = setup();
  scene.searching('who?');
  for (let i = 0; i < 10; i++) step(40);
  scene.speaking('who?'); step(40); step(40);
  scene.destroy();
  assert.deepEqual(logged.slice(1).map((line) => line.split(':')[0]), ['picture searching', 'picture speaking']);
  assert.match(logged[1], /^picture searching: 10 frames, every 40 ms, longest 40 ms at 0\.1 s, drawing \d+\.\d ms$/);
  assert.match(logged[2], /^picture speaking: \d+ frames, every \d+ ms, longest \d+ ms at \d+\.\d s, drawing \d+\.\d ms$/);
});
// For each listening ring: its radius, and how much of its own strength it shows (its alpha against the
// alpha its place in the beat gives it).
function fadedBy(rings) {
  const L = lib('layout');
  return rings.children.map((ring) => {
    const radius = ring.scale.x * 242, p = (L.listening.from - radius) / L.listening.shrink, full = 1.5 * p * (1 - p);
    return [radius, full > 0.01 ? ring.alpha / full : 1];
  });
}
test('from listening to searching the rings fade out, the glass fades in and grows from the middle, the question fades in', () => {
  const { scene, parent, step } = setup(), L = lib('layout');
  const layer = parent.children[0], rings = layer.children[0], lens = layer.children[6], words = layer.children.at(-1);
  scene.listening(lines.ASK);
  for (let i = 0; i < 40; i++) step(33);
  scene.searching('who?');
  assert.equal(rings.visible, true, 'the rings are still there');
  assert.ok(lens.alpha < 0.01 && words.alpha < 0.01, 'the glass and the question start unseen');
  assert.ok(Math.abs(lens.position.x - L.earth.x) < 1, 'in the middle');
  const before = fadedBy(rings);
  step(33); step(33); step(33);                             // 0.1 s
  const after = fadedBy(rings);
  after.forEach(([radius, share], i) => {
    assert.ok(radius < before[i][0] || radius > L.listening.from - 1, 'the listening rings keep closing in');
    assert.ok(share > 0 && share < before[i][1], 'and fade');
  });
  assert.ok(lens.alpha > 0 && lens.alpha < 0.5 && lens.scale.x < 0.9, 'the glass is coming, small');
  for (let i = 0; i < 20; i++) step(33);                    // 0.76 s
  assert.equal(rings.visible, false, 'the rings are gone');
  assert.equal(lens.alpha, 1);
  assert.equal(lens.scale.x, 1);
  assert.equal(words.alpha, 1);
});
test('an answer that comes at once never shows the glass', () => {
  const { scene, parent, step } = setup(), lens = parent.children[0].children[6];
  scene.searching('who?');
  scene.speaking('who?');
  let most = 0;
  for (let i = 0; i < 40; i++) { step(33); if (lens.visible) most = Math.max(most, lens.alpha); }
  assert.equal(most, 0);
  assert.equal(lens.visible, false);
});
test('an answer while the glass is still appearing: it leaves from where it was, without a jump', () => {
  const { scene, parent, step } = setup(), lens = parent.children[0].children[6];
  scene.searching('who?');
  for (let i = 0; i < 6; i++) step(33);                     // 0.2 s: half grown
  const alpha = lens.alpha, size = lens.scale.x;
  assert.ok(alpha > 0.1 && alpha < 0.9);
  scene.speaking('who?');
  assert.ok(Math.abs(lens.alpha - alpha) < 1e-9 && Math.abs(lens.scale.x - size) < 1e-9, 'no jump at the switch');
  step(33);
  assert.ok(lens.alpha < alpha && lens.scale.x < size, 'then it leaves');
});
test('an answer from memory right after listening: the listening rings still fade out', () => {
  const { scene, parent, step } = setup(), L = lib('layout'), rings = parent.children[0].children[0];
  scene.listening(lines.ASK);
  for (let i = 0; i < 40; i++) step(33);
  scene.searching('who?');
  scene.speaking('who?');
  step(33);
  assert.ok(Math.max(...rings.children.map((r) => r.alpha)) > 0.05, 'not cut off');
  assert.ok(rings.children.every((r) => r.scale.x * 242 <= L.listening.from), 'still the listening rings');
  for (let i = 0; i < 20; i++) step(33);                    // 0.7 s: faded out, the voice not yet due
  assert.ok(Math.max(...rings.children.map((r) => r.alpha)) < 0.01);
  for (let i = 0; i < 30; i++) step(33);                    // 1.7 s: the answer's rings
  assert.ok(Math.max(...rings.children.map((r) => r.alpha)) > 0.2);
  assert.ok(rings.children.every((r) => r.scale.x * 242 >= L.speaking.from - 1), 'the speaking rings');
});
test('fadeOut: the picture fades and shrinks around the middle, then stops drawing', () => {
  const { scene, parent, step } = setup(), root = parent.children[0], rings = root.children[0];
  scene.speaking('who?');
  for (let i = 0; i < 40; i++) step(33);
  assert.equal(scene.fadeOut(), 600, 'it says how long it takes');
  assert.deepEqual([root.pivot.x, root.pivot.y, root.position.x, root.position.y], [640, 360, 640, 360]);
  for (let i = 0; i < 9; i++) step(33);                     // 0.3 s
  assert.ok(root.alpha > 0.2 && root.alpha < 0.8 && root.scale.x < 1 && root.scale.x > 0.7, 'half way');
  for (let i = 0; i < 12; i++) step(33);                    // 0.7 s
  assert.equal(root.visible, false);
  const before = rings.children.map((r) => r.alpha);
  step(33); step(33);
  assert.deepEqual(rings.children.map((r) => r.alpha), before, 'nothing is drawn once it is gone');
  assert.equal(scene.fadeOut(), 0, 'asked again: already gone');
  assert.equal(root.visible, false);
});
