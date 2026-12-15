// ET-038: unit tests for request-input hardening helpers.
require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const { escapeRegex, searchRegex, hasOperatorKey, sanitizeInput } = require('../src/utils/queryParams');

test('escapeRegex neutralises every metacharacter', () => {
  const nasty = '.*+?^${}()|[]\\';
  assert.ok(new RegExp(`^${escapeRegex(nasty)}$`).test(nasty));
  assert.equal(escapeRegex('plain'), 'plain');
});

test('searchRegex is a case-insensitive literal "contains" and tolerates non-strings and long input', () => {
  assert.ok(searchRegex('dha').test('Dhaka'));
  assert.ok(!searchRegex('D.aka').test('Dhaka'));
  assert.ok(searchRegex(undefined).test('anything'));
  assert.ok(searchRegex({}).test('[object Object]'));
  assert.ok(searchRegex('x'.repeat(5000)).source.length <= 200);
});

test('hasOperatorKey finds $-keys at any depth', () => {
  assert.equal(hasOperatorKey({ a: { $ne: 1 } }), true);
  assert.equal(hasOperatorKey({ a: [{ b: { $gt: 1 } }] }), true);
  assert.equal(hasOperatorKey({ a: 'b', c: { d: 1 } }), false);
  assert.equal(hasOperatorKey(null), false);
  assert.equal(hasOperatorKey('$ne'), false); // values are fine, only keys matter
});

function run(query, body = {}, params = {}) {
  const req = { query, body, params };
  let err;
  sanitizeInput(req, {}, (e) => { err = e; });
  return { req, err };
}

test('sanitizeInput clamps, normalises and rejects', () => {
  assert.equal(run({ limit: '5000' }).req.query.limit, '100');
  assert.equal(run({ limit: '0' }).req.query.limit, '1');
  assert.equal(run({ page: '-9' }).req.query.page, '1');
  assert.equal('limit' in run({ limit: 'abc' }).req.query, false);
  assert.equal(run({ q: ['a', 'b'] }).req.query.q, 'b');
  assert.equal(run({ q: 'x'.repeat(999) }).req.query.q.length, 200);
  assert.equal(run({ a: { b: 'c' } }).err.statusCode, 400);
  assert.equal(run({ a: { $ne: 'c' } }).err.statusCode, 400);
  assert.equal(run({}, { x: { $gt: '' } }).err.statusCode, 400);
  assert.equal(run({ status: 'active' }).err, undefined);
});

test('NUL bytes are rejected everywhere (MongoDB refuses them in a regular expression, which was a 500)', () => {
  const { hasNulByte } = require('../src/utils/queryParams');
  assert.equal(hasNulByte('a\0b'), true);
  assert.equal(hasNulByte({ a: ['ok', { b: 'x\0' }] }), true);
  assert.equal(hasNulByte({ 'k\0ey': 'v' }), true);
  assert.equal(hasNulByte({ a: 'fine', b: 1, c: null }), false);
  assert.equal(run({ search: 'a\0b' }).err.statusCode, 400);
  assert.equal(run({}, { name: 'a\0b' }).err.statusCode, 400);
  assert.equal(searchRegex('a\0b').source, 'ab', 'the helper also drops NULs for callers that bypass the middleware');
});
