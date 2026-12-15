// Owner venue-status rules (ET-019): owners may pause/resume an approved venue, nothing else.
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
const { ownerAllowedStatusChange: change } = require('../src/controllers/owner/grounds.controller');

test('owner can pause and resume an approved venue', () => {
  assert.equal(change({ status: 'active', isApproved: true }, 'inactive'), 'inactive');
  assert.equal(change({ status: 'inactive', isApproved: true }, 'active'), 'active');
});

test('no-op when the requested status equals the current one', () => {
  assert.equal(change({ status: 'active', isApproved: true }, 'active'), undefined);
});

test('owner CANNOT reactivate an admin-suspended venue', () => {
  assert.equal(change({ status: 'suspended', isApproved: true }, 'active'), undefined);
});

test('owner CANNOT reactivate a rejected venue', () => {
  assert.equal(change({ status: 'rejected', isApproved: false }, 'active'), undefined);
});

test('owner CANNOT activate a pending (unapproved) venue', () => {
  assert.equal(change({ status: 'pending', isApproved: false }, 'active'), undefined);
});

test('owner cannot resume a venue that was never approved', () => {
  assert.equal(change({ status: 'inactive', isApproved: false }, 'active'), undefined);
});

test('owner cannot set admin-only values or garbage', () => {
  for (const v of ['suspended', 'rejected', 'pending', 'deleted', '', undefined, null, { $ne: 1 }]) {
    assert.equal(change({ status: 'active', isApproved: true }, v), undefined, String(v));
  }
});
