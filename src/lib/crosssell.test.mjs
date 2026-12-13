// node --test src/lib/crosssell.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { suggest } from './crosssell.js';

const p = (slug, type = 'Kurtas', inStock = true) => ({ slug, type, inStock });
const [a, b, c, d] = [p('a'), p('b', 'Dupattas'), p('c'), p('d', 'Kurtas', false)];
const look = (items, percent = 10) => ({ title: 'L', percent, items: items.map((product) => ({ product })) });

test('offers only the missing pieces of a started look', () => {
  const r = suggest([look([a, b])], [a, b, c], ['a']);
  assert.deepEqual(r.look.items.map((x) => x.slug), ['b']);
  assert.deepEqual(r.more.map((x) => x.slug), ['c']);
});
test('no look when untouched, finished, or a piece is sold out', () => {
  assert.equal(suggest([look([b, c])], [a, b, c], ['a']).look, null);
  assert.equal(suggest([look([a, b])], [a, b], ['a', 'b']).look, null);
  assert.equal(suggest([look([a, d])], [a, d], ['a']).look, null);
});
