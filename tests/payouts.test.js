// ET-016: payout calculation correctness, using in-memory stand-ins for the Mongoose models.
process.env.MONGODB_URI ??= 'mongodb://localhost:27017/test';
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const { Booking } = require('../src/models/Booking.model');
const { Venue } = require('../src/models/Venue.model');
const { User } = require('../src/models/User.model');
const { PayoutMethod } = require('../src/models/PayoutMethod.model');
const { Payout } = require('../src/models/Payout.model');
const { calculatePayouts } = require('../src/controllers/admin/payouts.controller');

const id = () => new Types.ObjectId();
const lean = (v) => ({ lean: async () => v, select() { return this; } });

function setup({ bookings, venues, users, methods }) {
  const payouts = [];
  const match = (b, f) =>
    b.status === f.status && b.paymentStatus === f.paymentStatus &&
    f.isManual.$ne !== !!b.isManual && b.paymentMethod !== f.paymentMethod.$ne &&
    (f.payoutId?.$exists === false ? !b.payoutId : true) &&
    b.date >= f.date.$gte && b.date <= f.date.$lte &&
    (!f.venueId || f.venueId.$in.some((v) => String(v) === String(b.venueId)));
  Booking.distinct = async (_k, f) => [...new Set(bookings.filter((b) => match(b, f)).map((b) => String(b.venueId)))].map((s) => new Types.ObjectId(s));
  Booking.updateMany = async (f, u) => {
    let n = 0;
    for (const b of bookings) {
      if (f.payoutId && !f.status) { if (String(b.payoutId) === String(f.payoutId)) { delete b.payoutId; n++; } continue; }
      if (match(b, f)) { b.payoutId = u.$set.payoutId; n++; }
    }
    return { modifiedCount: n };
  };
  Booking.find = (f) => lean(bookings.filter((b) => String(b.payoutId) === String(f.payoutId)));
  Venue.find = () => lean(venues);
  User.findById = (i) => lean(users.find((u) => String(u._id) === String(i)));
  PayoutMethod.findOne = (f) => lean(methods.find((m) => String(m.ownerId) === String(f.ownerId) && m.isDefault && m.isActive && m.verificationStatus === 'verified'));
  Payout.create = async (d) => { payouts.push(d); return d; };
  return payouts;
}

function run(body) {
  return new Promise((resolve, reject) => {
    const res = { status() { return this; }, json(v) { resolve(v.data); return this; } };
    calculatePayouts({ body }, res, reject);
  });
}

const mkBooking = (o) => ({ _id: id(), status: 'completed', paymentStatus: 'paid', isManual: false, paymentMethod: 'bkash', date: '2026-07-10', totalAmount: 1000, platformFee: 100, ownerPayout: 900, venueName: 'Alpha Turf', ...o });

test('pays the venue owner (not the player), sums stored ownerPayout, never invents details', async () => {
  const owner = id(), player = id(), venue = id();
  const bookings = [mkBooking({ venueId: venue, playerId: player }), mkBooking({ venueId: venue, playerId: player, ownerPayout: 850, platformFee: 150 })];
  const payouts = setup({
    bookings, venues: [{ _id: venue, ownerId: owner }],
    users: [{ _id: owner, name: 'Real Owner' }],
    methods: [{ ownerId: owner, isDefault: true, isActive: true, verificationStatus: 'verified', type: 'bkash', mfsPhone: '01811111111' }],
  });
  const r = await run({ startDate: '2026-07-01', endDate: '2026-07-31' });
  assert.equal(r.generatedPayouts, 1);
  assert.equal(String(payouts[0].ownerId), String(owner));
  assert.notEqual(String(payouts[0].ownerId), String(player));
  assert.equal(payouts[0].netPayoutAmount, 1750);
  assert.equal(payouts[0].platformCommission, 250);
  assert.equal(payouts[0].grossBookingValue, 2000);
  assert.equal(payouts[0].payoutMethod.accountNumber, '01811111111');
  assert.equal(payouts[0].ownerPhone, undefined);
  assert.ok(!JSON.stringify(payouts[0]).includes('01711223344'));
});

test('running twice never settles the same bookings again', async () => {
  const owner = id(), venue = id();
  const payouts = setup({
    bookings: [mkBooking({ venueId: venue, playerId: id() })], venues: [{ _id: venue, ownerId: owner }],
    users: [{ _id: owner, name: 'O' }],
    methods: [{ ownerId: owner, isDefault: true, isActive: true, verificationStatus: 'verified', type: 'bank', accountNumber: '123456' }],
  });
  const body = { startDate: '2026-07-01', endDate: '2026-07-31' };
  assert.equal((await run(body)).generatedPayouts, 1);
  assert.equal((await run(body)).generatedPayouts, 0);
  assert.equal(payouts.length, 1);
});

test('skips owners with no verified payout method and leaves their bookings unclaimed', async () => {
  const owner = id(), venue = id();
  const bookings = [mkBooking({ venueId: venue, playerId: id() })];
  const payouts = setup({ bookings, venues: [{ _id: venue, ownerId: owner }], users: [{ _id: owner, name: 'O' }], methods: [] });
  const r = await run({ startDate: '2026-07-01', endDate: '2026-07-31' });
  assert.equal(r.generatedPayouts, 0);
  assert.equal(r.skippedOwners.length, 1);
  assert.equal(payouts.length, 0);
  assert.equal(bookings[0].payoutId, undefined);
});

test('excludes cash, manual, unpaid, cancelled and out-of-range bookings', async () => {
  const owner = id(), venue = id();
  const v = { venueId: venue, playerId: id() };
  const bookings = [
    mkBooking({ ...v, paymentMethod: 'cash' }), mkBooking({ ...v, isManual: true }),
    mkBooking({ ...v, paymentStatus: 'unpaid' }), mkBooking({ ...v, status: 'cancelled' }),
    mkBooking({ ...v, date: '2026-08-01' }), mkBooking({ ...v }),
  ];
  const payouts = setup({
    bookings, venues: [{ _id: venue, ownerId: owner }], users: [{ _id: owner, name: 'O' }],
    methods: [{ ownerId: owner, isDefault: true, isActive: true, verificationStatus: 'verified', type: 'nagad', mfsPhone: '01922222222' }],
  });
  await run({ startDate: '2026-07-01', endDate: '2026-07-31' });
  assert.equal(payouts[0].totalBookings, 1);
  assert.equal(payouts[0].netPayoutAmount, 900);
});

test('rejects malformed or inverted date ranges', async () => {
  setup({ bookings: [], venues: [], users: [], methods: [] });
  await assert.rejects(run({ startDate: 'July', endDate: '2026-07-31' }));
  await assert.rejects(run({ startDate: '2026-08-01', endDate: '2026-07-31' }));
});
