// ET-025: all business-day logic must use Asia/Dhaka (UTC+6), not the server timezone.
require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const t = require('../src/utils/dhakaTime');

// 23:30 UTC on 14 Dec is already 05:30 on 15 Dec in Dhaka.
const lateUtc = new Date('2026-12-14T23:30:00Z');
// 02:00 BST on 15 Dec is 20:00 UTC on 14 Dec.
const earlyBst = new Date('2026-12-14T20:00:00Z');

test('dhakaDateStr: "today" rolls over at midnight Dhaka time, not UTC', () => {
  assert.equal(t.dhakaDateStr(lateUtc), '2026-12-15');
  assert.equal(t.dhakaDateStr(earlyBst), '2026-12-15');
  assert.equal(t.dhakaDateStr(new Date('2026-12-14T17:59:59Z')), '2026-12-14');
  assert.equal(t.dhakaDateStr(new Date('2026-12-14T18:00:00Z')), '2026-12-15');
});

test('dhakaTimeStr is zero-padded Dhaka time', () => {
  assert.equal(t.dhakaTimeStr(earlyBst), '02:00');
  assert.equal(t.dhakaTimeStr(new Date('2026-12-15T03:05:00Z')), '09:05');
});

test('date arithmetic works across month/year ends', () => {
  assert.equal(t.addDaysToDateStr('2026-12-31', 1), '2027-01-01');
  assert.equal(t.addDaysToDateStr('2026-03-01', -1), '2026-02-28');
  assert.equal(t.addDaysToDateStr('2028-02-28', 1), '2028-02-29');
});

test('dhakaDaysAgoStart is 00:00 BST, i.e. 18:00 UTC of the previous day', () => {
  assert.equal(t.dhakaDaysAgoStart(0, lateUtc).toISOString(), '2026-12-14T18:00:00.000Z');
  assert.equal(t.dhakaDaysAgoStart(7, lateUtc).toISOString(), '2026-12-07T18:00:00.000Z');
});

test('dhakaDayOfWeek uses the Dhaka calendar day', () => {
  // 15 Dec 2026 is a Tuesday (2); 14 Dec 23:30 UTC is already Tuesday in Dhaka.
  assert.equal(t.dhakaDayOfWeek(lateUtc), 2);
  assert.equal(t.dhakaDayOfWeek(new Date('2026-12-14T12:00:00Z')), 1);
});

test('hasSlotStarted compares against Dhaka wall-clock time', () => {
  const now = new Date('2026-12-15T04:30:00Z'); // 10:30 BST
  assert.equal(t.hasSlotStarted({ date: '2026-12-15', startTime: '10:00' }, now), true);
  assert.equal(t.hasSlotStarted({ date: '2026-12-15', startTime: '10:30' }, now), true);
  assert.equal(t.hasSlotStarted({ date: '2026-12-15', startTime: '11:00' }, now), false);
  assert.equal(t.hasSlotStarted({ date: '2026-12-14', startTime: '23:00' }, now), true);
  assert.equal(t.hasSlotStarted({ date: '2026-12-16', startTime: '06:00' }, now), false);
  // 23:30 UTC on the 14th is 05:30 BST on the 15th: a 06:00 slot on the 15th is still ahead.
  assert.equal(t.hasSlotStarted({ date: '2026-12-15', startTime: '06:00' }, lateUtc), false);
  assert.equal(t.hasSlotStarted({ date: '2026-12-15', startTime: '05:00' }, lateUtc), true);
  assert.equal(t.hasSlotStarted({ date: 'garbage', startTime: 'x' }, now), true);
});

test('upcomingSlotFilter targets later today or any later date', () => {
  const f = t.upcomingSlotFilter(new Date('2026-12-15T04:30:00Z'));
  assert.deepEqual(f, { $or: [{ date: { $gt: '2026-12-15' } }, { date: '2026-12-15', startTime: { $gt: '10:30' } }] });
});
