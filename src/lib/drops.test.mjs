// node --test src/lib/drops.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { phase } from './drops.js';

const d = { early_at: '2026-12-01T10:00:00Z', public_at: '2026-12-02T10:00:00Z' };
test('phase boundaries', () => {
  assert.equal(phase(d, Date.parse('2026-12-01T09:59:59Z')), 'teaser');
  assert.equal(phase(d, Date.parse('2026-12-01T10:00:00Z')), 'early');
  assert.equal(phase(d, Date.parse('2026-12-02T10:00:00Z')), 'open');
});
