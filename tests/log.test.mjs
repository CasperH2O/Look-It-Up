// A log line is tagged and has a limit, and logging never throws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib } from './helpers.mjs';

test('lines are tagged and cut at 500 characters', () => {
  const written = [], log = lib('log')({ warn: (text) => written.push(text), error() { throw Error('x'); } });
  log.warn('a', 1);
  log.warn('x'.repeat(5000));
  log.error('y');
  assert.equal(written[0], '[look-it-up] a 1');
  assert.equal(written[1].length, 503);
});
