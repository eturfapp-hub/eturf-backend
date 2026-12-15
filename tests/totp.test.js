// ET-013: TOTP implementation correctness (RFC 6238 test vectors) and secret encryption.
process.env.MONGODB_URI ??= 'mongodb://localhost:27017/test';
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.TOTP_ENCRYPTION_KEY = require('crypto').randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const t = require('../src/services/totp.service');

// RFC 6238 Appendix B: secret "12345678901234567890" (ASCII), SHA-1. The RFC lists 8-digit codes;
// our 6-digit codes are the last 6 digits of the same value.
const RFC_SECRET = t.base32Encode(Buffer.from('12345678901234567890'));
const vectors = [
  [59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'],
  [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130'],
];

test('base32 matches the RFC test secret', () => {
  assert.equal(RFC_SECRET, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.deepEqual(t.base32Decode(RFC_SECRET), Buffer.from('12345678901234567890'));
});

test('RFC 6238 vectors produce the expected codes', () => {
  for (const [secs, eight] of vectors) {
    assert.equal(t.totpCode(RFC_SECRET, t.totpStep(secs * 1000)), eight.slice(-6), `T=${secs}`);
  }
});

test('verifyTotp accepts the current step and one step of drift, returns the matched step', () => {
  const at = 1234567890 * 1000;
  const step = t.totpStep(at);
  assert.equal(t.verifyTotp(RFC_SECRET, t.totpCode(RFC_SECRET, step), at), step);
  assert.equal(t.verifyTotp(RFC_SECRET, t.totpCode(RFC_SECRET, step - 1), at), step - 1);
  assert.equal(t.verifyTotp(RFC_SECRET, t.totpCode(RFC_SECRET, step + 1), at), step + 1);
});

test('verifyTotp rejects old, future and malformed codes', () => {
  const at = 1234567890 * 1000;
  const step = t.totpStep(at);
  assert.equal(t.verifyTotp(RFC_SECRET, t.totpCode(RFC_SECRET, step - 3), at), null);
  assert.equal(t.verifyTotp(RFC_SECRET, t.totpCode(RFC_SECRET, step + 3), at), null);
  for (const bad of ['', '12345', '1234567', 'abcdef', '12 456', '１２３４５６']) assert.equal(t.verifyTotp(RFC_SECRET, bad, at), null, bad);
});

test('generated secrets are 160-bit base32 and unique', () => {
  const a = t.generateTotpSecret(), b = t.generateTotpSecret();
  assert.match(a, /^[A-Z2-7]{32}$/);
  assert.notEqual(a, b);
});

test('secret encryption round-trips, is randomised, and detects tampering', () => {
  const s = t.generateTotpSecret();
  const e1 = t.encryptTotpSecret(s), e2 = t.encryptTotpSecret(s);
  assert.notEqual(e1, e2);
  assert.ok(!e1.includes(s));
  assert.equal(t.decryptTotpSecret(e1), s);
  const parts = e1.split(':'); parts[3] = Buffer.from('tampered-ciphertext').toString('base64');
  assert.throws(() => t.decryptTotpSecret(parts.join(':')));
  assert.throws(() => t.decryptTotpSecret('v2:a:b:c'));
});

test('otpauth URI carries the secret, issuer and parameters', () => {
  const uri = t.otpauthUri('admin@example.com', 'ABCDEFGH');
  assert.match(uri, /^otpauth:\/\/totp\/eTurf%3Aadmin%40example\.com\?secret=ABCDEFGH&issuer=eTurf&algorithm=SHA1&digits=6&period=30$/);
});
