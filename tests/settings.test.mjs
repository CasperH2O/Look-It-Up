// The popup's settings: what the code reads equals what the manifest offers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lib, temporaryFile } from './helpers.mjs';
const settings = lib('settings');
const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url)));
const DEFAULTS = { apiKey: '', safeSearch: true, dailyLimit: 5, runAlways: false };

test('ids and defaults equal the manifest', () => {
  assert.deepEqual(Object.fromEntries(manifest.settings.map((s) => [s.id, s.default])), DEFAULTS);
});
test('a missing, broken or huge file gives the defaults', () => {
  const file = temporaryFile('settings.json');
  assert.deepEqual(settings.read(file.path), DEFAULTS);
  file.write('{"apiKey": "half');
  assert.deepEqual(settings.read(file.path), DEFAULTS);
  file.write(JSON.stringify({ apiKey: 'x'.repeat(20000) }));
  assert.deepEqual(settings.read(file.path), DEFAULTS);
  file.write('null');
  assert.deepEqual(settings.read(file.path), DEFAULTS);
});
test('saved values are read, trimmed and kept in range', () => {
  const file = temporaryFile('settings.json');
  file.write(JSON.stringify({ apiKey: ' key \n', safeSearch: false, dailyLimit: 35, runAlways: true }));
  assert.deepEqual(settings.read(file.path), { apiKey: 'key', safeSearch: false, dailyLimit: 35, runAlways: true });
  for (const bad of [0, 101, '30', null, NaN]) {
    file.write(JSON.stringify({ dailyLimit: bad }));
    assert.equal(settings.read(file.path).dailyLimit, DEFAULTS.dailyLimit);
  }
});
