// The service is on `global` from start to stop, under a name Be's loader leaves alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const background = createRequire(import.meta.url)('../look-it-up/background.js');
const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const pkg = read('../look-it-up/package.json'), manifest = read('../manifest.json');
const log = { info() {}, warn() {}, error() {} };

test('start publishes the service, a second start replaces it, stop withdraws it', () => {
  background.start({ log });
  const first = global.lookItUpService;
  assert.equal(first.version, pkg.version);
  assert.equal(typeof first.ask, 'function');
  background.start({ log });
  assert.notEqual(global.lookItUpService, first);
  background.stop(); background.stop();
  assert.equal('lookItUpService' in global, false);
});
test('stop leaves another owner\'s object alone', () => {
  background.start();
  const other = global.lookItUpService = {};
  background.stop();
  assert.equal(global.lookItUpService, other);
  delete global.lookItUpService;
});
test('the package names the script and the manifest asks for what is used', () => {
  assert.equal(pkg.jibo.background, 'background.js');
  assert.deepEqual(manifest.permissions, ['microphone', 'background']);
  assert.equal(manifest.version, pkg.version);
});
