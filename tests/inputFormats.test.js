// ET-058: identity and payout fields are validated on the server, whatever the client sent.
require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const f = require('../src/utils/inputFormats');

const accepts = (schema, ...values) => { for (const v of values) assert.equal(schema.safeParse(v).success, true, `should accept ${JSON.stringify(v)}`); };
const rejects = (schema, ...values) => { for (const v of values) assert.equal(schema.safeParse(v).success, false, `should reject ${JSON.stringify(v)}`); };

test('person name: letters in any script; no digits, markup or oversize', () => {
  accepts(f.personNameSchema, 'Tanvir Ahmed', "Mary-Jane O'Neil Jr.", 'তানভীর আহমেদ');
  rejects(f.personNameSchema, '', 'A', '1234', 'Bob<script>', '$(whoami)', '{"$ne":null}', 'x'.repeat(81), 12, null);
});

test('bank account: digits only, 6-20 long, no separators', () => {
  accepts(f.bankAccountNumberSchema, '123456', '1071200034928', '1'.repeat(20));
  rejects(f.bankAccountNumberSchema, '12345', '1'.repeat(21), '1071 2000', '1071-2000-34', '12AB3456', '１２３４５６７', '12.5e3456', 123456, { $gt: '' });
});

test('routing number: exactly 9 digits', () => {
  accepts(f.routingNumberSchema, '125271829');
  rejects(f.routingNumberSchema, '12527182', '1252718290', '12527182a', '');
});

test('MFS wallet number: local 01[3-9]XXXXXXXX only', () => {
  accepts(f.mfsPhoneSchema, '01712345678', '01311111111', '01911111111');
  rejects(f.mfsPhoneSchema, '1712345678', '+8801712345678', '01212345678', '0171234567', '017123456789', '', 'abcdefghijk');
});

test('NID: 10, 13 or 17 digits', () => {
  accepts(f.nidNumberSchema, '1234567890', '1234567890123', '19922695847392011');
  rejects(f.nidNumberSchema, '123456789', '12345678901', '1992269584739201', '1234-5678-90', 'ABCDEFGHIJ', '');
});

test('contact phone: local or +880 form, optional elsewhere', () => {
  accepts(f.contactPhoneSchema, '01712345678', '+8801712345678', '8801712345678');
  rejects(f.contactPhoneSchema, '1712345678', '017', '+8801212345678', '01712345678 ', 'call me');
});
