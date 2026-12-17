// The picture's life with a stand-in for PIXI: each state shows what belongs to it, and after
// destroy() nothing moves, nothing is kept, and an SDK that freed the layer first does no harm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib, quiet } from './helpers.mjs';
const createScene = lib('scene'), lines = lib('lines');

function setup() {
  const made = { textures: 0, freed: 0, texts: [] }, frames = [], clock = { t: 0 };
  class Node {
    constructor() { this.children = []; this.transform = {}; this.parent = null; const point = () => ({ set(x, y) { this.x = x; this.y = y; } });
      this.position = point(); this.scale = point(); this.anchor = point(); this.visible = true; }
    addChild(child) { child.parent = this; this.children.push(child); }
    removeChild(child) { this.children = this.children.filter((c) => c !== child); child.parent = null; }
    destroy() { if (!this.transform) throw Error('destroyed twice'); this.transform = null; this.children.forEach((c) => c.destroy()); }
  }
  class Graphics extends Node { beginFill() {} drawCircle() {} endFill() {} clear() {} lineStyle() {} drawEllipse() { if (!this.transform) throw Error('drawn after destroy'); } }
  class Text extends Node { constructor(text) { super(); made.texts.push(text); } destroy() { if (this.parent) this.parent.removeChild(this); super.destroy(); } }
  const PIXI = { Container: Node, Sprite: Node, Graphics, Text, Texture: { fromCanvas() { made.textures++; return { destroy() { made.freed++; } }; } } };
  const gradient = { addColorStop() {} };
  const context = new Proxy({}, { get: (o, key) => key in o ? o[key] : key === 'measureText' ? (text) => ({ width: text.length * 20 }) : () => gradient });
  const document = { createElement: () => ({ getContext: () => context }) };
  const parent = new Node();
  const scene = createScene({ PIXI, document, parent, log: quiet, now: () => clock.t, frame: (fn) => frames.push(fn) });
  const step = (ms) => { clock.t += ms; frames.splice(0).forEach((fn) => fn()); };
  return { scene, parent, made, frames, step };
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
