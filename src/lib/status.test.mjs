// node --test src/lib/status.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { statusLabel } from './status.js';

test('plain tags show as set', () => { assert.equal(statusLabel({ status: 'new', stock: { M: 9 } }), 'New'); assert.equal(statusLabel({ status: '', stock: {} }), ''); });
test('"Last few" only with really low stock', () => {
  assert.equal(statusLabel({ status: 'last-few', stock: { S: 2, M: 1 } }), 'Last few');
  assert.equal(statusLabel({ status: 'last-few', stock: { S: 20 } }), '');
  assert.equal(statusLabel({ status: 'last-few', stock: { S: 0 } }), '');
});
test('"Back soon" only when sold out', () => {
  assert.equal(statusLabel({ status: 'back-soon', stock: { S: 0 } }), 'Back soon');
  assert.equal(statusLabel({ status: 'back-soon', stock: { S: 3 } }), '');
});
