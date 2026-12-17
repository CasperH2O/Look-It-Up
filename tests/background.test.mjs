// The service is on `global` from start to stop, under a name Be's loader leaves alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const background = createRequire(import.meta.url)('../look-it-up/background.js');
const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const pkg = read('../look-it-up/package.json'), manifest = read('../manifest.json');
const on = () => ({ runAlways: true });
const log = { info() {}, warn() {}, error() {} };

test('start publishes the service, a second start replaces it, stop withdraws it', () => {
  background.start({ log }, on);
  const first = global.lookItUpService;
  assert.equal(first.version, pkg.version);
  assert.equal(typeof first.ask, 'function');
  background.start({ log }, on);
  assert.notEqual(global.lookItUpService, first);
  background.stop(); background.stop();
  assert.equal('lookItUpService' in global, false);
});
test('without "Run all the time" nothing is published, and switching it off ends it at the next start', () => {
  background.start({ log });
  assert.equal('lookItUpService' in global, false, 'no settings file: off');
  background.start({ log }, on);
  background.start({ log }, () => ({ runAlways: false }));
  assert.equal('lookItUpService' in global, false);
  background.stop();
});
test('stop leaves another owner\'s object alone', () => {
  background.start(undefined, on);
  const other = global.lookItUpService = {};
  background.stop();
  assert.equal(global.lookItUpService, other);
  delete global.lookItUpService;
});
test('log lines go to Jibo\'s own logger, which reaches the system log; without it, to the given one', () => {
  const system = [], given = [], load = Module._load;
  const to = (list) => ({ info: (text) => list.push(text), warn() {}, error() {} });
  Module._load = function (name) {
    return name === 'jibo' ? { log: { createChild: (tag) => (system.push(tag), to(system)) } } : load.apply(this, arguments);
  };
  try { background.start({ log: to(given) }, on); } finally { Module._load = load; background.stop(); }
  assert.deepEqual(system, ['LookItUp.Service', `[look-it-up] service ready, version ${pkg.version}`]);
  assert.equal(given.length, 0);
  background.start({ log: to(given) }, on); background.stop();
  assert.equal(given.length, 1);
});
test('the package names the script and the manifest asks for what is used', () => {
  assert.equal(pkg.jibo.background, 'background.js');
  assert.deepEqual(manifest.permissions, ['microphone', 'background']);
  assert.equal(manifest.version, pkg.version);
});
