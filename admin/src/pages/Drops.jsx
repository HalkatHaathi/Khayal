import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Failed, Icon, PageHead, Status, Switch, Thumb, ok, slugify, useAsync, useToast, when } from '../lib/ui';
import { ImageField, TextField } from '../lib/fields';
import { csv, message, opensAt, personalLink, whatsappUrl } from '../lib/dropsend';

const STORE = import.meta.env.VITE_STORE_URL || 'https://khyal.store';
const HOURS = 24; // early access starts this long before the public launch
const LIVE = ['pending', 'confirmed', 'paid', 'shipped', 'delivered'];
const stage = (d) => (!d.is_active ? ['mute', 'Draft'] : Date.now() >= Date.parse(d.public_at) ? ['ok', 'Public'] : Date.now() >= Date.parse(d.early_at) ? ['warn', 'Early access open'] : ['warn', 'Teaser']);
const toLocal = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '');
const missing = (e) => (/drops|drop_id/.test(e?.message || '') ? { message: 'Drops need a database update: run supabase/migrations/0020_drops.sql, then reload.' } : e);

export default function Drops() {
  const { data, error, loading, reload } = useAsync(() => supabase.from('drops').select('*').order('early_at', { ascending: false }).then(ok));
  if (error) return <Failed error={missing(error)} retry={reload} />;
  return (
    <>
      <PageHead title="Drops" sub="Tease a launch, collect early-access sign-ups and send each person their code." />
      <p><Link to="/drops/new" className="btn"><Icon.Plus size={14} />New drop</Link></p>
      {loading ? null : data.length === 0 ? <p className="hint">No drops yet.</p> : (
        <ul className="rows">
          {data.map((d) => <li key={d.id}><Link to={`/drops/${d.id}`} className="row"><span className="row__main">{d.title}<small>Early access {opensAt(d.early_at)}</small></span><Status tone={stage(d)[0]}>{stage(d)[1]}</Status></Link></li>)}
        </ul>
      )}
    </>
  );
}

async function load(id) {
  const products = await supabase.from('products').select('id,name,type,kind,tone,is_active,drop_id,product_images(url,position)').order('sort', { ascending: false }).then(ok);
  if (id === 'new') return { products, drop: null, signups: [], uses: {} };
  const [drop, signups, orders] = await Promise.all([
    supabase.from('drops').select('*').eq('id', id).maybeSingle().then(ok),
    supabase.from('drop_signups').select('*').eq('drop_id', id).order('consent_at', { ascending: false }).limit(1000).then(ok),
    supabase.from('orders').select('access_codes,status').neq('access_codes', '{}').in('status', LIVE).limit(1000).then(ok),
  ]);
  if (!drop) throw new Error('That drop does not exist.');
  const uses = {};
  orders.forEach((o) => o.access_codes.forEach((c) => { uses[c] = (uses[c] || 0) + 1; }));
  return { products, drop, signups, uses };
}

export function DropEdit() {
  const { id } = useParams();
  const { data, error, loading, reload } = useAsync(() => load(id), [id]);
  if (error) return <Failed error={missing(error)} retry={reload} />;
  if (loading || !data) return <PageHead title="Drop" />;
  return <Editor key={id} data={data} reload={reload} />;
}

function Editor({ data, reload }) {
  const nav = useNavigate();
  const toast = useToast();
  const d = data.drop;
  const [f, setF] = useState({ title: d?.title || '', slug: d?.slug || '', teaser: d?.teaser || '', cover_url: d?.cover_url || '', early: toLocal(d?.early_at), is_active: d?.is_active ?? false });
  const set = (k, v) => setF((c) => ({ ...c, [k]: v }));
  const [picked, setPicked] = useState(() => new Set(data.products.filter((p) => d && p.drop_id === d.id).map((p) => p.id)));
  const [find, setFind] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const list = data.products.filter((p) => !find || `${p.name} ${p.type}`.toLowerCase().includes(find.toLowerCase()));
  const toggle = (id) => setPicked((c) => { const n = new Set(c); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const save = async () => {
    const slug = f.slug || slugify(f.title);
    if (!f.title.trim()) return setErr('Give the drop a title.');
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return setErr('The URL name can use small letters, numbers and dashes.');
    const start = Date.parse(f.early);
    if (Number.isNaN(start)) return setErr('Set when early access opens.');
    const publicAt = new Date(start + HOURS * 3600e3);
    const was = new Set(data.products.filter((p) => d && p.drop_id === d.id).map((p) => p.id));
    const added = [...picked].filter((id) => !was.has(id));
    const removed = [...was].filter((id) => !picked.has(id));
    if (publicAt > Date.now()) {
      if (added.length && !window.confirm(`${added.length} product(s) will disappear from the shop until ${opensAt(publicAt)}. Continue?`)) return;
      if (removed.length && !window.confirm(`${removed.length} product(s) you removed become visible to everyone right now. Continue?`)) return;
    }
    setErr(''); setBusy(true);
    try {
      const id = d?.id || crypto.randomUUID();
      ok(await supabase.from('drops').upsert({ id, slug, title: f.title.trim(), teaser: f.teaser.trim() || null, cover_url: f.cover_url || null, early_at: new Date(start).toISOString(), public_at: publicAt.toISOString(), is_active: f.is_active }));
      if (removed.length) ok(await supabase.from('products').update({ drop_id: null }).in('id', removed));
      if (added.length) ok(await supabase.from('products').update({ drop_id: id }).in('id', added));
      toast('Drop saved');
      if (d) reload(); else nav(`/drops/${id}`);
      setBusy(false);
    } catch (e) { setErr(e.code === '23505' ? 'Another drop already uses that URL name.' : e.message); setBusy(false); }
  };

  return (
    <>
      <Link to="/drops" className="back"><Icon.Back size={14} />Drops</Link>
      <PageHead title={d ? d.title : 'New drop'} />
      <div className="edit edit--one">
        <div className="edit__main">
          {d && <Signups drop={d} rows={data.signups} uses={data.uses} reload={reload} />}
          <section className="grp">
            <h2>Details</h2>
            <TextField label="Title" value={f.title} onChange={(v) => set('title', v)} max={100} />
            <TextField label="URL name" value={f.slug} onChange={(v) => set('slug', v)} max={60} hint={`Teaser page: ${STORE}/drops/${f.slug || slugify(f.title) || '…'}. Link it from the announcement bar, Instagram and WhatsApp. Add ?src=instagram to see where sign-ups come from.`} />
            <TextField label="Teaser" area value={f.teaser} onChange={(v) => set('teaser', v)} max={600} />
            <ImageField label="Cover photo" value={f.cover_url} onChange={(v) => set('cover_url', v)} folder="drops" ratio={4 / 5} hint="Do not show every piece. The products themselves stay hidden." />
            <label className="lbl">Early access opens<input type="datetime-local" value={f.early} onChange={(e) => set('early', e.target.value)} />
              <small>Your computer's time zone. {f.early ? `Everyone else gets in ${HOURS} hours later: ${opensAt(Date.parse(f.early) + HOURS * 3600e3)}.` : `Everyone else gets in ${HOURS} hours later.`}</small></label>
            <div className="line"><Switch on={f.is_active} onChange={(v) => set('is_active', v)} label="Drop page live" /> <span>Drop page is live (sign-ups and codes work)</span></div>
          </section>
          <section className="grp">
            <h2>Products in this drop <span className="tnum count">{picked.size}</span></h2>
            <p className="hint">Hidden from the shop until the public launch, even while the drop is a draft. They also need to be live on their own product page. Do not add them to the home page before launch: their photos would show.</p>
            <label className="search"><Icon.Search size={16} /><input type="search" placeholder="Search" aria-label="Search products" value={find} onChange={(e) => setFind(e.target.value)} /></label>
            <ul className="rows rows--scroll">
              {list.map((p) => { const other = p.drop_id && p.drop_id !== d?.id; return (
                <li key={p.id}><label className="row"><input type="checkbox" checked={picked.has(p.id)} disabled={other} onChange={() => toggle(p.id)} />
                  <Thumb src={[...p.product_images].sort((a, b) => a.position - b.position)[0]?.url} tone={p.tone} kind={p.kind} />
                  <span className="row__main">{p.name}<small>{p.type}{other ? ' · in another drop' : ''}{!p.is_active ? ' · hidden' : ''}</small></span></label></li>
              ); })}
            </ul>
          </section>
        </div>
      </div>
      <div className="savebar is-dirty" role="region" aria-label="Save">
        <span className={err ? 'err' : ''} role={err ? 'alert' : undefined}>{err || 'Save to apply changes to the drop and its products.'}</span>
        <div><Link to="/drops" className="btn btn--ghost">Back</Link><button className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save drop'}</button></div>
      </div>
    </>
  );
}

function Signups({ drop, rows, uses, reload }) {
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(() => new Set());
  const waWaiting = rows.filter((r) => !r.whatsapp_sent_at && !sent.has(r.id)).length;
  const mailWaiting = rows.filter((r) => !r.emailed_at).length;

  const mark = async (r, on) => {
    const { error } = await supabase.from('drop_signups').update({ whatsapp_sent_at: on ? new Date().toISOString() : null }).eq('id', r.id);
    if (error) return toast(error.message, 'err');
    setSent((c) => { const n = new Set(c); on ? n.add(r.id) : n.delete(r.id); return n; });
    if (!on) reload();
  };
  const email = async () => {
    if (!window.confirm(`Email codes to up to 40 of the ${mailWaiting} people not yet emailed?`)) return;
    setSending(true);
    const { data, error } = await supabase.functions.invoke('drop-codes', { body: { drop_id: drop.id } });
    setSending(false);
    if (error) { const why = await error.context?.json?.().catch(() => null); return toast(why?.error || 'Could not send. Is the drop-codes function deployed?', 'err'); }
    toast(`Emailed ${data.sent}${data.failed ? `, ${data.failed} failed` : ''}${data.remaining ? `. ${data.remaining} still waiting: press again.` : '.'}`, data.failed ? 'err' : undefined);
    reload();
  };
  const remove = async (r) => {
    if (!window.confirm(`Remove ${r.name || r.email} from this list? Their code stops working.`)) return;
    const { error } = await supabase.from('drop_signups').delete().eq('id', r.id);
    if (error) toast(error.message, 'err'); else reload();
  };
  const download = () => {
    const body = csv([['Name', 'Email', 'WhatsApp', 'Code', 'Link', 'Source', 'Signed up', 'Emailed', 'WhatsApp sent', 'Orders'],
      ...rows.map((r) => [r.name, r.email, `91${r.phone}`, r.code, personalLink(STORE, drop.slug, r.code), r.source, r.consent_at, r.emailed_at, r.whatsapp_sent_at, uses[r.code] || 0])]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/csv' })); a.download = `${drop.slug}-early-access.csv`; a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="grp">
      <h2>Early access list <span className="tnum count">{rows.length}</span></h2>
      <p className="hint">{rows.filter((r) => uses[r.code]).length} have ordered. {waWaiting} waiting for WhatsApp, {mailWaiting} for email. “WhatsApp” opens a ready-written chat; press send there, then the row is ticked here.</p>
      <div className="line line--gap">
        <button type="button" className="btn btn--sm" onClick={email} disabled={sending || !mailWaiting || !drop.is_active}>{sending ? 'Sending…' : 'Email codes'}</button>
        <button type="button" className="btn btn--line btn--sm" onClick={download} disabled={!rows.length}>Download CSV</button>
      </div>
      {!drop.is_active && <p className="hint">Switch the drop on and save before sending codes.</p>}
      <ul className="rows rows--scroll">
        {rows.map((r) => { const done = r.whatsapp_sent_at || sent.has(r.id); return (
          <li key={r.id} className="row">
            <span className="row__main">{r.name || r.email}<small>+91 {r.phone} · {r.email} · {r.code} · {r.source || 'drop page'} · {when(r.consent_at)}{r.emailed_at ? ' · emailed' : ''}{uses[r.code] ? ` · ordered ${uses[r.code]} of 2` : ''}</small></span>
            <span className="imgs__act">
              <a className={`btn btn--sm ${done ? 'btn--ghost' : 'btn--line'}`} href={whatsappUrl(r.phone, message(drop, r, STORE))} target="_blank" rel="noreferrer" onClick={() => mark(r, true)} aria-disabled={!drop.is_active}>{done ? 'Sent ✓ (resend)' : 'WhatsApp'}</a>
              {done && <button type="button" className="btn btn--ghost btn--sm" onClick={() => mark(r, false)}>Not sent</button>}
              <button type="button" className="icon-btn" onClick={() => remove(r)} aria-label={`Remove ${r.name || r.email}`}><Icon.Trash size={14} /></button>
            </span>
          </li>
        ); })}
      </ul>
    </section>
  );
}
