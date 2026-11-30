const { test } = require('node:test');
const assert = require('node:assert');
const { createHmac } = require('node:crypto');
const { verifyFlowFormSignature } = require('../dist/nodes/shared/signature');

const secret = 'whsec_test_secret';
const body = '{"event":"submission.created","submission":{"id":"abc"}}';
const now = 1_800_000_000;
const sign = (t, payload = body, key = secret) =>
	`t=${t},v1=${createHmac('sha256', key).update(`${t}.${payload}`).digest('hex')}`;

test('accepts a valid FlowForm v2 signature', () => {
	assert.strictEqual(verifyFlowFormSignature(sign(now), body, secret, now), true);
});

test('rejects a tampered body', () => {
	assert.strictEqual(verifyFlowFormSignature(sign(now), body.replace('abc', 'xyz'), secret, now), false);
});

test('rejects the wrong secret', () => {
	assert.strictEqual(verifyFlowFormSignature(sign(now, body, 'other'), body, secret, now), false);
});

test('rejects a timestamp outside the 5 minute tolerance', () => {
	assert.strictEqual(verifyFlowFormSignature(sign(now - 301), body, secret, now), false);
	assert.strictEqual(verifyFlowFormSignature(sign(now - 299), body, secret, now), true);
});

test('rejects missing or malformed headers and empty secrets', () => {
	assert.strictEqual(verifyFlowFormSignature(undefined, body, secret, now), false);
	assert.strictEqual(verifyFlowFormSignature('garbage', body, secret, now), false);
	assert.strictEqual(verifyFlowFormSignature(`t=${now},v1=nothex`, body, secret, now), false);
	assert.strictEqual(verifyFlowFormSignature(sign(now), body, '', now), false);
});
