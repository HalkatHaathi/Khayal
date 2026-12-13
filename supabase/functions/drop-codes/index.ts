// Emails early-access codes through Resend. Admin-only. POST { drop_id } -> { ok, sent, failed, remaining }
// Only people not yet emailed are picked, so pressing the button again never mails anyone twice; it retries the failures.
// ONE self-contained file (the dashboard editor uploads a single file). Deploy with "Verify JWT" OFF: the admin check is below.
// Secrets: RESEND_API_KEY, RESEND_FROM, optional RESEND_REPLY_TO, SITE_URL.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const BATCH = 40; // shortcut: one batch per click keeps inside the function time limit and Resend's rate limit; queue it if lists reach thousands
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const ist = (v: string) => new Date(v).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true }) + ' IST';

export async function handle(req: Request, env: Record<string, string>, f = fetch, pause = 600) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only.' }, 405);
  const svc = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const rest = (path: string, init: RequestInit = {}) => f(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...svc, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  try {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const u = await f(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` } });
    const user = u.ok ? await u.json() : null;
    if (!user?.id || !(await (await rest(`admins?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`)).json()).length) return json({ error: 'Admins only.' }, 403);
    if (!env.RESEND_API_KEY || !env.RESEND_FROM) return json({ error: 'Resend is not set up: add RESEND_API_KEY and RESEND_FROM in Supabase secrets.' }, 503);

    const { drop_id } = await req.json().catch(() => ({}));
    if (!/^[0-9a-f-]{36}$/i.test(drop_id || '')) return json({ error: 'Which drop?' }, 400);
    const [drop] = await (await rest(`drops?id=eq.${drop_id}&select=slug,title,early_at,public_at,is_active`)).json();
    if (!drop) return json({ error: 'That drop does not exist.' }, 404);
    if (!drop.is_active) return json({ error: 'Switch the drop on first, or the codes will not work.' }, 400);
    if (Date.parse(drop.public_at) <= Date.now()) return json({ error: 'This drop is already public.' }, 400);

    const pending = await (await rest(`drop_signups?drop_id=eq.${drop_id}&emailed_at=is.null&select=id,name,email,code&order=consent_at&limit=1000`)).json();
    const shop = (env.SITE_URL || 'https://khyal.store').replace(/\/$/, '');
    let sent = 0, failed = 0;
    for (const p of pending.slice(0, BATCH)) {
      const link = `${shop}/drops/${drop.slug}?code=${p.code}`;
      const hello = `Hi ${(p.name || '').trim().split(/\s+/)[0] || 'there'},`;
      const when = `Your early access to ${drop.title} opens ${ist(drop.early_at)}, before everyone else.`;
      const note = `Your code is ${p.code}. It works for 2 orders. To stop these messages, reply to this email.`;
      const r = await f('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'User-Agent': 'khyal-drop-codes/1' },
        body: JSON.stringify({
          from: env.RESEND_FROM, to: [p.email], ...(env.RESEND_REPLY_TO ? { reply_to: env.RESEND_REPLY_TO } : {}), subject: `Your early access code for ${drop.title}`,
          text: `${hello}\n\n${when}\n\nOpen your link: ${link}\n\n${note}`,
          html: `<div style="font-family:Helvetica,Arial,sans-serif;color:#111;max-width:520px;margin:0 auto;padding:32px 24px;line-height:1.6"><p style="font-size:22px;font-weight:600;letter-spacing:.3em">KHYAL</p><p>${esc(hello)}</p><p>${esc(when)}</p><p><a href="${esc(link)}" style="background:#111;color:#fff;text-decoration:none;padding:14px 26px;display:inline-block">Open early access</a></p><p>${esc(note)}</p></div>`,
        }),
      });
      if (r.ok) {
        sent++;
        const m = await rest(`drop_signups?id=eq.${p.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ emailed_at: new Date().toISOString() }) });
        if (!m.ok) console.error('mark emailed', p.id, m.status);
      } else { failed++; console.error('resend', r.status, await r.text()); }
      if (pause) await new Promise((ok) => setTimeout(ok, pause));
    }
    return json({ ok: true, sent, failed, remaining: pending.length - sent });
  } catch (e) {
    console.error('drop-codes', e);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
}

// @ts-ignore Deno exists only on Supabase
if (typeof Deno !== 'undefined') Deno.serve((req: Request) => handle(req, Deno.env.toObject()));
