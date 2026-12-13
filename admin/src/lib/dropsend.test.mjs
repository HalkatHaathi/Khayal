// node --test admin/src/lib/dropsend.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { csv, message, whatsappUrl } from './dropsend.js';

test('WhatsApp message carries only this person\'s link', () => {
  const m = message({ title: 'Puja', slug: 'puja', early_at: '2026-12-01T04:30:00Z' }, { name: 'Asha Rao', code: 'AB12' }, 'https://khyal.store/');
  assert.match(m, /^Hi Asha,/); assert.match(m, /https:\/\/khyal\.store\/drops\/puja\?code=AB12/); assert.match(m, /10:00/);
  assert.ok(whatsappUrl('9876543210', m).startsWith('https://wa.me/919876543210?text=Hi%20Asha'));
});
test('CSV defuses formulas and escapes quotes', () => assert.equal(csv([['=HYPERLINK("x")', 'a"b']]), '"\'=HYPERLINK(""x"")","a""b"'));
