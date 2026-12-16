// ET-084: the pure rules for spending points. The discount comes out of the platform commission only.
require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const { computePointsRedemption } = require('../src/utils/pointsRedemption');

const on = { enabled: true, takaPerPoint: 1, maxPercentPerBooking: 20 };
const calc = (o) => computePointsRedemption({ priceAfterCoupon: 1000, commissionRate: 0.15, availablePoints: 500, config: on, ...o });

test('limited by the commission, the percent cap and the points held, whichever is smallest', () => {
  assert.deepEqual(calc({}), { pointsUsed: 150, discount: 150 }, 'commission (150) is below the 20% cap (200)');
  assert.deepEqual(calc({ config: { ...on, maxPercentPerBooking: 10 } }), { pointsUsed: 100, discount: 100 }, '10% cap');
  assert.deepEqual(calc({ availablePoints: 40 }), { pointsUsed: 40, discount: 40 }, 'only 40 points held');
});

test('a point can be worth several taka; the discount is always whole taka', () => {
  assert.deepEqual(calc({ config: { ...on, takaPerPoint: 4 } }), { pointsUsed: 37, discount: 148 }, '150 / 4 rounds down to 37 points');
  assert.deepEqual(calc({ config: { ...on, takaPerPoint: 2.9 } }), { pointsUsed: 75, discount: 150 }, 'a fractional value is floored to 2');
});

test('nothing happens when off, when there are no points, or when the price is too small to matter', () => {
  const none = { pointsUsed: 0, discount: 0 };
  assert.deepEqual(calc({ config: { ...on, enabled: false } }), none);
  assert.deepEqual(calc({ availablePoints: 0 }), none);
  assert.deepEqual(calc({ config: { ...on, takaPerPoint: 0 } }), none);
  assert.deepEqual(calc({ config: { ...on, maxPercentPerBooking: 0 } }), none);
  assert.deepEqual(calc({ priceAfterCoupon: 0 }), none);
  assert.deepEqual(calc({ priceAfterCoupon: 3 }), none, 'commission rounds to 0');
  assert.deepEqual(calc({ commissionRate: 0 }), none, 'a free-of-commission booking cannot fund a discount');
});

test('the discount never exceeds the commission or the price, for any inputs', () => {
  for (const price of [1, 7, 99, 100, 333, 1000, 25000]) for (const rate of [0, 0.05, 0.15, 0.5, 1]) for (const percent of [0, 5, 20, 100]) for (const value of [1, 2, 5]) {
    const r = computePointsRedemption({ priceAfterCoupon: price, commissionRate: rate, availablePoints: 1e6, config: { enabled: true, takaPerPoint: value, maxPercentPerBooking: percent } });
    const commission = Math.min(Math.max(Math.round(price * rate), 0), price);
    assert.ok(r.discount <= commission && r.discount <= price, `price ${price} rate ${rate}: ${r.discount}`);
    assert.equal(r.discount, r.pointsUsed * value);
    assert.ok(Number.isInteger(r.discount));
  }
});
