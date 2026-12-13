// node --test src/lib/accent.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { accentVars } from './accent.js';

test('dark colour keeps white text, hover is darker', () => {
  const v = accentVars('#7b1d1b');
  assert.equal(v['--btn'], '#7b1d1b'); assert.equal(v['--btn-fg'], '#ffffff'); assert.equal(v['--btn-hi'], '#621716');
});
test('light colour switches to dark text', () => assert.equal(accentVars('#f3e5c0')['--btn-fg'], '#111111'));
test('empty or invalid sets nothing', () => { assert.deepEqual(accentVars(''), {}); assert.deepEqual(accentVars('red'), {}); assert.deepEqual(accentVars(undefined), {}); });
