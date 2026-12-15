// OTP security tests (ET-012). In-memory stand-in for the Otp model: no database required.
// The stand-in implements exactly the query/update shapes used by services/otp.service.ts;
// real-Mongo behaviour of those shapes (atomic $inc, $not/$gte) still needs an integration test (ET-029).
process.env.MONGODB_URI ??= 'mongodb://localhost:27017/test';
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
// dotenv never overrides variables that are already set, so empty strings guarantee that a real
// .env can never make tests contact an SMTP server.
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const { Otp } = require('../src/models/Otp.model');
const svc = require('../src/services/otp.service');

let store = [];
const matchTarget = (r, f) => (f.email ? r.email === f.email : r.phone === f.phone);
const matches = (r, f) => {
  if (!matchTarget(r, f)) return false;
  if (f.expiresAt?.$gt && !(r.expiresAt > f.expiresAt.$gt)) return false;
  if (f.attempts?.$not?.$gte !== undefined && (r.attempts ?? 0) >= f.attempts.$not.$gte) return false;
  return true;
};
Otp.findOne = (f) => ({ lean: async () => store.find((r) => matches(r, f)) ?? null });
Otp.findOneAndUpdate = async (f, u, o) => {
  let rec = store.find((r) => matches(r, f));
  if (!rec) {
    if (!o?.upsert) return null;
    rec = { _id: new Types.ObjectId(), createdAt: new Date(), attempts: 0, ...(f.email ? { email: f.email } : { phone: f.phone }) };
    store.push(rec);
  }
  if (u.$set) Object.assign(rec, u.$set);
  if (u.$inc) for (const [k, v] of Object.entries(u.$inc)) rec[k] = (rec[k] ?? 0) + v;
  return { ...rec };
};
Otp.deleteOne = async ({ _id }) => {
  const i = store.findIndex((r) => String(r._id) === String(_id));
  if (i < 0) return { deletedCount: 0 };
  store.splice(i, 1);
  return { deletedCount: 1 };
};

const status = async (p) => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e.statusCode ?? `ERR:${e.message}`;
  }
};
const A = { email: 'a@example.com' };
const B = { email: 'b@example.com' };
test.beforeEach(() => {
  store = [];
});

test('codes are 6 digits from crypto.randomInt', () => {
  for (let i = 0; i < 200; i++) assert.match(svc.generateOtpCode(), /^\d{6}$/);
});

test('the stored value is an HMAC, never the plaintext code', async () => {
  const code = await svc.issueOtp(A);
  assert.notEqual(store[0].otp, code);
  assert.match(store[0].otp, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(store).includes(code));
});

test('correct code succeeds once; replay fails (single use)', async () => {
  const code = await svc.issueOtp(A);
  assert.equal(await status(svc.verifyAndConsumeOtp(A, code)), 'OK');
  assert.equal(await status(svc.verifyAndConsumeOtp(A, code)), 400);
});

test('wrong code: generic 400 and attempts are counted', async () => {
  const code = await svc.issueOtp(A);
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal(await status(svc.verifyAndConsumeOtp(A, wrong)), 400);
  assert.equal(store[0].attempts, 1);
});

test('after 5 wrong guesses even the correct code is rejected (lockout)', async () => {
  const code = await svc.issueOtp(A);
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < svc.OTP_MAX_ATTEMPTS; i++) assert.equal(await status(svc.verifyAndConsumeOtp(A, wrong)), 400);
  assert.equal(await status(svc.verifyAndConsumeOtp(A, code)), 400);
});

test('parallel guessing cannot exceed the attempt limit', async () => {
  const code = await svc.issueOtp(A);
  const wrong = code === '000000' ? '111111' : '000000';
  const results = await Promise.all(Array.from({ length: 50 }, () => status(svc.verifyAndConsumeOtp(A, wrong))));
  assert.ok(results.every((r) => r === 400));
  assert.ok((store[0]?.attempts ?? svc.OTP_MAX_ATTEMPTS) <= svc.OTP_MAX_ATTEMPTS);
  assert.equal(await status(svc.verifyAndConsumeOtp(A, code)), 400, 'correct code must not work after the burst');
});

test('two concurrent submissions of the correct code: exactly one wins', async () => {
  const code = await svc.issueOtp(A);
  const r = await Promise.all([status(svc.verifyAndConsumeOtp(A, code)), status(svc.verifyAndConsumeOtp(A, code))]);
  assert.deepEqual(r.sort(), [400, 'OK'].sort());
});

test('resend cooldown is measured from the last SEND, not from record creation', async () => {
  await svc.issueOtp(A);
  store[0].createdAt = new Date(Date.now() - 3600_000); // old record, but just re-sent
  assert.equal(await status(svc.issueOtp(A)), 429);
  store[0].lastSentAt = new Date(Date.now() - 61_000);
  assert.equal(await status(svc.issueOtp(A)), 'OK');
});

test('re-issuing resets the attempt counter and invalidates the previous code', async () => {
  const first = await svc.issueOtp(A);
  store[0].lastSentAt = new Date(Date.now() - 61_000);
  store[0].attempts = 4;
  const second = await svc.issueOtp(A);
  assert.equal(store[0].attempts, 0);
  if (first !== second) assert.equal(await status(svc.verifyAndConsumeOtp(A, first)), 400);
});

test('a code for one identifier does not verify for another', async () => {
  const code = await svc.issueOtp(A);
  store.push({ ...store[0], _id: new Types.ObjectId(), email: B.email }); // B record copied from A's hash
  assert.equal(await status(svc.verifyAndConsumeOtp(B, code)), 400);
});

test('expired codes are rejected with the same generic error', async () => {
  const code = await svc.issueOtp(A);
  store[0].expiresAt = new Date(Date.now() - 1000);
  assert.equal(await status(svc.verifyAndConsumeOtp(A, code)), 400);
});

test('a legacy plaintext record can never be used', async () => {
  store.push({ _id: new Types.ObjectId(), email: A.email, otp: '123456', attempts: 0, expiresAt: new Date(Date.now() + 60_000), createdAt: new Date() });
  assert.equal(await status(svc.verifyAndConsumeOtp(A, '123456')), 400);
});

test('phone OTP delivery fails loudly outside development (no SMS provider)', async () => {
  assert.throws(() => svc.assertPhoneDeliveryAvailable(), (e) => e.statusCode === 503 && e.code === 'SMS_NOT_CONFIGURED');
});

test('OTP codes are never written to logs in test/production', async () => {
  const logged = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  console.log = console.error = console.warn = (...a) => logged.push(a.join(' '));
  try {
    const { emailService } = require('../src/services/email.service');
    svc.logPhoneOtpForDevelopment('+8801700000000', '654321');
    const sent = await emailService.sendVerificationOtp('a@example.com', '654321');
    assert.equal(sent, false); // SMTP not configured in tests
  } finally {
    Object.assign(console, orig);
  }
  assert.ok(!logged.join('\n').includes('654321'), 'OTP leaked to logs: ' + logged.join(' | '));
});
