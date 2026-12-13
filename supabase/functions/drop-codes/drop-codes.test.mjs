// node --test supabase/functions/drop-codes/drop-codes.test.mjs   Resend and Supabase are faked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './index.ts';

const ENV = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', SUPABASE_ANON_KEY: 'anon', RESEND_API_KEY: 're', RESEND_FROM: 'a@b.co' };
const ID = '11111111-1111-1111-1111-111111111111';
const drop = { slug: 'puja', title: 'Puja <drop>', early_at: '2099-01-01T00:00:00Z', public_at: '2099-01-02T00:00:00Z', is_active: true };
function world({ fail = [], d = drop } = {}) {
  const w = { mails: [], marked: [] };
  w.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('/auth/v1/user')) return init.headers.Authorization === 'Bearer good' ? new Response('{"id":"u1"}') : new Response('{}', { status: 401 });
    if (u.includes('/rest/v1/admins')) return new Response('[{"user_id":"u1"}]');
    if (u.includes('/rest/v1/drops')) return new Response(JSON.stringify([d]));
    if (u.includes('drop_signups?drop_id')) return new Response(JSON.stringify([{ id: 'a', name: '<b>Asha</b> R', email: 'a@x.co', code: 'AAA' }, { id: 'b', name: null, email: 'b@x.co', code: 'BBB' }]));
    if (init.method === 'PATCH') { w.marked.push(u.split('id=eq.')[1]); return new Response(''); }
    const m = JSON.parse(init.body); w.mails.push(m);
    return new Response('{}', { status: fail.includes(m.to[0]) ? 500 : 200 });
  };
  return w;
}
const call = (w, token = 'good') => handle(new Request('https://f', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ drop_id: ID }) }), ENV, w.fetch, 0);

test('only an admin can send', async () => { const w = world(); assert.equal((await call(w, 'bad')).status, 403); assert.equal(w.mails.length, 0); });
test('each person gets their own code; only successful sends are marked', async () => {
  const w = world({ fail: ['b@x.co'] }); const j = await (await call(w)).json();
  assert.deepEqual(j, { ok: true, sent: 1, failed: 1, remaining: 1 });
  assert.deepEqual(w.marked, ['a']);
  assert.match(w.mails[0].text, /drops\/puja\?code=AAA/); assert.doesNotMatch(w.mails[0].text, /BBB/);
  assert.doesNotMatch(w.mails[0].html, /<b>|<drop>/);
});
test('a switched-off drop sends nothing', async () => { const w = world({ d: { ...drop, is_active: false } }); assert.equal((await call(w)).status, 400); assert.equal(w.mails.length, 0); });
