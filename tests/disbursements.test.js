// ET-017: disbursement can only settle queued payouts, once, with a real reference.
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
const { Payout } = require('../src/models/Payout.model');
const { Disbursement } = require('../src/models/Disbursement.model');
const { executeDisbursement } = require('../src/controllers/admin/disbursements.controller');
const { ExecuteDisbursementSchema } = require('../src/schemas/admin.schema');

function setup(payouts, { failCreate = false } = {}) {
  const created = [];
  Payout.findOneAndUpdate = async (f, u) => {
    const p = payouts.find((x) => String(x._id) === String(f._id) && x.status === f.status);
    if (!p) return null;
    Object.assign(p, u.$set);
    return p;
  };
  Payout.updateMany = async (f, u) => {
    for (const p of payouts) if (f._id.$in.some((i) => String(i) === String(p._id)) && p.status === 'disbursed') { p.status = 'queued'; delete p.disbursedAt; }
  };
  Disbursement.create = async (d) => { if (failCreate) throw new Error('db down'); created.push(d); return d; };
  return created;
}
const run = (body) => new Promise((resolve, reject) => {
  executeDisbursement({ body, user: { _id: new Types.ObjectId() } }, { json(v) { resolve(v); return this; } }, reject);
});
const mk = (status = 'queued', amt = 900) => ({ _id: new Types.ObjectId(), status, netPayoutAmount: amt });

test('settles queued payouts and records the supplied transaction reference', async () => {
  const p = mk();
  const created = setup([p]);
  const r = await run({ payments: [{ payoutId: String(p._id), transactionRef: 'BKASH-ABC123' }] });
  assert.equal(p.status, 'disbursed');
  assert.equal(r.data.totalDisbursedAmount, 900);
  assert.equal(r.data.transactionVouchers[0].trxId, 'BKASH-ABC123');
  assert.equal(created.length, 1);
});

test('the same payout cannot be disbursed twice', async () => {
  const p = mk();
  setup([p]);
  const body = { payments: [{ payoutId: String(p._id), transactionRef: 'REF-0001' }] };
  await run(body);
  await assert.rejects(run(body), (e) => e.statusCode === 409);
});

test('unpaid and already-disbursed payouts are rejected, queued ones in the same batch still settle', async () => {
  const good = mk(), unpaid = mk('unpaid'), done = mk('disbursed');
  setup([good, unpaid, done]);
  const r = await run({ payments: [good, unpaid, done].map((p, i) => ({ payoutId: String(p._id), transactionRef: `REF-000${i}` })) });
  assert.equal(r.data.executedCount, 1);
  assert.equal(r.data.rejected.length, 2);
  assert.equal(unpaid.status, 'unpaid');
});

test('payouts return to the queue if the ledger write fails', async () => {
  const p = mk();
  setup([p], { failCreate: true });
  await assert.rejects(run({ payments: [{ payoutId: String(p._id), transactionRef: 'REF-0001' }] }), /db down/);
  assert.equal(p.status, 'queued');
});

test('request must carry real references: no missing, short or duplicate values', () => {
  const id = String(new Types.ObjectId());
  const bad = [
    { payments: [{ payoutId: id }] },
    { payments: [{ payoutId: id, transactionRef: 'ab' }] },
    { payments: [{ payoutId: 'not-an-id', transactionRef: 'REF-0001' }] },
    { payments: [{ payoutId: id, transactionRef: 'REF-0001' }, { payoutId: id, transactionRef: 'REF-0002' }] },
    { payments: [] },
  ];
  for (const b of bad) assert.equal(ExecuteDisbursementSchema.safeParse(b).success, false, JSON.stringify(b));
});
