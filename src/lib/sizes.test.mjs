// node --test src/lib/sizes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { bySize } from './sizes.js';

test('letters in order, then numbers ascending', () => {
  assert.deepEqual(['54', 'XL', '36', '6XL', 'S', '3XL', '40'].sort(bySize), ['S', 'XL', '3XL', '6XL', '36', '40', '54']);
});
test('unknown sizes go last', () => assert.deepEqual(['Free', 'M', '38'].sort(bySize), ['M', '38', 'Free']));
