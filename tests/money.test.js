// ET-027: money is a whole number of taka; a commission split can never lose or invent a taka.
require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../src/utils/money');

test('isTaka accepts whole non-negative amounts up to the ceiling and nothing else', () => {
  for (const ok of [0, 1, 2500, m.MAX_TAKA]) assert.equal(m.isTaka(ok), true, String(ok));
  for (const bad of [-1, 0.5, 2500.01, NaN, Infinity, m.MAX_TAKA + 1, '2500', null, undefined]) assert.equal(m.isTaka(bad), false, String(bad));
});

test('roundTaka rounds half-up and percentOf applies a rate once', () => {
  assert.equal(m.roundTaka(0.5), 1);
  assert.equal(m.roundTaka(2.5), 3);
  assert.equal(m.roundTaka(2.49), 2);
  assert.equal(m.percentOf(2500, 0.15), 375);
  assert.equal(m.percentOf(1001, 0.15), 150); // 150.15
  assert.equal(m.percentOf(1003, 0.15), 150); // 150.45
  assert.equal(m.percentOf(1010, 0.15), 152); // 151.5 -> half-up
});

test('splitCommission: fee + owner share always equals the total, for every price and rate', () => {
  for (const rate of [0, 0.05, 0.1, 0.125, 0.15, 0.175, 0.2, 0.333, 1]) {
    for (let total = 0; total <= 5000; total += 7) {
      const { platformFee, ownerPayout } = m.splitCommission(total, rate);
      assert.ok(Number.isInteger(platformFee) && Number.isInteger(ownerPayout), `${total} @ ${rate}`);
      assert.equal(platformFee + ownerPayout, total, `${total} @ ${rate} lost or invented a taka`);
      assert.ok(platformFee >= 0 && ownerPayout >= 0, `${total} @ ${rate} went negative`);
    }
  }
});

test('splitCommission cannot charge more than the total even with a rate above 100%', () => {
  const { platformFee, ownerPayout } = m.splitCommission(1000, 1.5);
  assert.equal(platformFee, 1000);
  assert.equal(ownerPayout, 0);
});

test('summing split parts over many bookings stays exact (no float drift)', () => {
  let total = 0, fees = 0, owners = 0;
  for (let i = 0; i < 20000; i++) {
    const price = 800 + (i * 37) % 4200;
    const s = m.splitCommission(price, 0.15);
    total += price; fees += s.platformFee; owners += s.ownerPayout;
  }
  assert.equal(fees + owners, total);
});

test('request validators reject decimals, negatives, zero (positive) and absurd amounts', () => {
  assert.equal(m.takaSchema.safeParse(0).success, true);
  assert.equal(m.takaSchema.safeParse(2500).success, true);
  for (const bad of [2500.5, -1, m.MAX_TAKA + 1, '2500', NaN]) assert.equal(m.takaSchema.safeParse(bad).success, false, String(bad));
  assert.equal(m.positiveTakaSchema.safeParse(0).success, false);
  assert.equal(m.positiveTakaSchema.safeParse(1).success, true);
  assert.equal(m.positiveTakaSchema.safeParse(99.9).success, false);
});
