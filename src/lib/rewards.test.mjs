// node --test src/lib/rewards.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { progress, tiers } from './rewards.js';

const list = tiers({ cart_rewards: [{ kind: 'gift', min: 3500, label: 'Dupatta' }, { kind: 'free_shipping', min: 1500 }, { kind: 'bogus', min: 1 }] });
test('levels are cleaned and sorted', () => assert.deepEqual(list.map((t) => t.min), [1500, 3500]));
test('before, between and past the levels', () => {
  assert.deepEqual([progress(list, 750).pct, progress(list, 750).away], [25, 750]);
  assert.deepEqual([progress(list, 2500).pct, progress(list, 2500).away, progress(list, 2500).done.length], [75, 1000, 1]);
  assert.deepEqual([progress(list, 5000).pct, progress(list, 5000).next], [100, null]);
});
test('no setting yet falls back to the old threshold; an empty list means no bar', () => {
  assert.equal(tiers({ free_shipping_min: 999 })[0].min, 999);
  assert.deepEqual(tiers({ cart_rewards: [] }), []);
});
