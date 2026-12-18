import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zonedDayRange } from './time';

test('UTC day', () => {
  const r = zonedDayRange('2026-12-18', 'UTC');
  assert.equal(r.start.toISOString(), '2026-12-18T00:00:00.000Z');
  assert.equal(r.end.toISOString(), '2026-12-19T00:00:00.000Z');
});

test('Tashkent (UTC+5)', () => {
  const r = zonedDayRange('2026-12-18', 'Asia/Tashkent');
  assert.equal(r.start.toISOString(), '2026-12-17T19:00:00.000Z');
});

test('DST change day in London is 23h', () => {
  const r = zonedDayRange('2026-03-29', 'Europe/London');
  assert.equal(r.end.getTime() - r.start.getTime(), 23 * 3_600_000);
});
