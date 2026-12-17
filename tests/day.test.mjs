// The day turns at midnight where Jibo lives, not where the system clock is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lib } from './helpers.mjs';
const localDay = lib('day');
const MS = Date.UTC(2030, 0, 5, 23, 30);
const jiboAt = (hours) => ({ utils: { Location: { jiboHome: { timezone: hours } }, DateTime: class {
  constructor(ms, zone) { this.at = new Date(ms + zone * 3600000); }
  getLocalTime() { return { year: this.at.getUTCFullYear(), monthNum: this.at.getUTCMonth(), date: this.at.getUTCDate() }; }
} } });

test('the date in Jibo\'s home time zone', () => {
  assert.equal(localDay(jiboAt(0), MS), '2030-01-05');
  assert.equal(localDay(jiboAt(1), MS), '2030-01-06');
});
test('the system date when his location is not known', () => {
  for (const jibo of [null, {}, { utils: {} }]) assert.match(localDay(jibo, MS), /^2030-01-0[56]$/);
});
