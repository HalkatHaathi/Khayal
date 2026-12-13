import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Empty, Failed, Icon, PageHead, Switch, ok, useAsync, useToast, when } from '../lib/ui';
import { RowTools, TextField, loadContent, moveIn, saveContent } from '../lib/fields';

const BLANK = () => ({ id: crypto.randomUUID(), label: '', kind: 'coupon', code: '', note: '', weight: 10, active: true });

export default function Wheel() {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(async () => {
    const [conf, segs, coupons, spins] = await Promise.all([
      loadContent('wheel', {}),
      supabase.from('wheel_segments').select('*').order('position').then(ok),
      supabase.from('coupons').select('code,percent,active').order('code').then(ok),
      supabase.from('wheel_spins').select('id,label,email,created_at,claimed_at').order('created_at', { ascending: false }).limit(200).then(ok),
    ]);
    return { conf, segs, coupons, spins };
  });
  const [conf, setConf] = useState({});
  const [segs, setSegs] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) { setConf(data.conf); setSegs(data.segs.map((s) => ({ ...s, code: s.code || '', note: s.note || '' }))); } }, [data]);
  if (error) return <Failed error={error} retry={reload} />;
  if (loading || !data) return <PageHead title="Spin the wheel" />;

  const set = (k, v) => setConf((c) => ({ ...c, [k]: v }));
  const edit = (id, v) => setSegs((c) => c.map((s) => (s.id === id ? { ...s, ...v } : s)));
  const live = segs.filter((s) => s.active);
  const total = live.reduce((a, s) => a + Number(s.weight || 0), 0);
  const chance = (s) => (s.active && total ? `${Math.round((Number(s.weight) / total) * 100)}%` : '0%');
  const claimed = data.spins.filter((s) => s.email);

  const save = async () => {
    const bad = segs.find((s) => !s.label.trim() || (s.kind === 'coupon' && !s.code) || !(Number(s.weight) >= 0 && Number(s.weight) <= 1000));
    if (bad) return toast(bad.label.trim() ? `"${bad.label}" needs a coupon code (or switch it to Gift) and a chance from 0 to 1000.` : 'Every slice needs a label.', 'err');
    if (conf.on && (live.length < 2 || total <= 0)) return toast('Turn on at least two slices, with a chance above 0 on one of them, before switching the wheel on.', 'err');
    setBusy(true);
    try {
      await saveContent('wheel', conf);
      const keep = new Set(segs.map((s) => s.id));
      const gone = data.segs.map((s) => s.id).filter((id) => !keep.has(id));
      if (gone.length) ok(await supabase.from('wheel_segments').delete().in('id', gone));
      if (segs.length) ok(await supabase.from('wheel_segments').upsert(segs.map((s, i) => ({ id: s.id, position: i, label: s.label.trim(), kind: s.kind, code: s.kind === 'coupon' ? s.code : null, note: s.note.trim() || null, weight: Number(s.weight), active: s.active }))));
      toast('Wheel saved'); reload();
    } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  };

  return (
    <>
      <PageHead title="Spin the wheel" sub="Shown once to visitors who are not signed in. They spin, then enter an email to claim the prize, and join your email list.">
        <button className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save wheel'}</button>
      </PageHead>
      <div className="edit edit--one"><div className="edit__main">
        <section className="grp">
          <h2>Wording and timing</h2>
          <div className="line"><Switch on={!!conf.on} onChange={(v) => set('on', v)} label="Show the wheel" /> <span>{conf.on ? 'On: new visitors see it' : 'Off: nobody sees it'}</span></div>
          <TextField label="Heading" value={conf.title} onChange={(v) => set('title', v)} placeholder="Spin for a welcome gift" max={60} />
          <TextField label="Text" area value={conf.text} onChange={(v) => set('text', v)} placeholder="One spin, one prize. Land it, then enter your email to claim." max={200} />
          <TextField label="Spin button" value={conf.button} onChange={(v) => set('button', v)} placeholder="Spin the wheel" max={24} />
          <label className="lbl">Appears after (seconds)<input inputMode="numeric" value={conf.delay ?? 4} onChange={(e) => set('delay', e.target.value.replace(/\D/g, '').slice(0, 3))} /><small>How long a visitor browses before it opens. A visitor sees it once; closing it without spinning ends it for good.</small></label>
        </section>

        <section className="grp">
          <h2>Slices</h2>
          <p className="hint">The wheel shows every live slice at the same size. The chance is how often the slice is won, and visitors never see it. Win a <b>Coupon</b> slice and the code is revealed after the email, and added to their cart. A <b>Gift</b> slice shows your note and is sent by you: the claims list below has the email.</p>
          {segs.length === 0 ? <Empty title="No slices yet">Add at least two, such as a discount code and a mystery gift.</Empty> : (
            <ol className="rows">
              {segs.map((s, i) => (
                <li key={s.id} className="row wrow">
                  <div className="wrow__f">
                    <label className="lbl">Label on the wheel<input value={s.label} maxLength={40} onChange={(e) => edit(s.id, { label: e.target.value })} placeholder="10% off" /></label>
                    <label className="lbl">Prize
                      <select value={s.kind} onChange={(e) => edit(s.id, { kind: e.target.value })}><option value="coupon">Coupon code</option><option value="gift">Gift or other (sent by you)</option></select>
                    </label>
                    {s.kind === 'coupon'
                      ? <label className="lbl">Code
                          <select value={s.code} onChange={(e) => edit(s.id, { code: e.target.value })}><option value="">Choose a code…</option>{data.coupons.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.percent}% off{c.active ? '' : ' (paused)'}</option>)}</select>
                          <small>Create codes under Discounts, then pick one here.</small></label>
                      : <label className="lbl">Note to the winner<input value={s.note} maxLength={200} onChange={(e) => edit(s.id, { note: e.target.value })} placeholder="A mystery gift will be sent with your first order." /></label>}
                    <label className="lbl">Chance (weight)<input inputMode="numeric" value={s.weight} onChange={(e) => edit(s.id, { weight: e.target.value.replace(/\D/g, '').slice(0, 4) })} /><small>{chance(s)} of spins. Higher = more often; 0 = shown, never won.</small></label>
                  </div>
                  <div className="wrow__t">
                    <Switch on={s.active} onChange={(v) => edit(s.id, { active: v })} label={`Show ${s.label || 'this slice'} on the wheel`} />
                    <RowTools i={i} n={segs.length} label={s.label || 'slice'} move={(k, d) => setSegs(moveIn(segs, k, d))} remove={() => setSegs(segs.filter((x) => x.id !== s.id))} />
                  </div>
                </li>
              ))}
            </ol>
          )}
          <button type="button" className="btn btn--line" onClick={() => setSegs([...segs, BLANK()])} disabled={segs.length >= 12}><Icon.Plus size={14} />Add slice{segs.length >= 12 ? ' (12 is the most)' : ''}</button>
        </section>

        <section className="grp">
          <h2>Claims <span className="tnum count">{claimed.length}</span></h2>
          {claimed.length === 0 ? <p className="hint">Nobody has claimed a prize yet.</p> : (
            <table className="tbl">
              <thead><tr><th>Email</th><th>Won</th><th>When</th></tr></thead>
              <tbody>{claimed.map((s) => <tr key={s.id}><td>{s.email}</td><td>{s.label}</td><td>{when(s.claimed_at)}</td></tr>)}</tbody>
            </table>
          )}
          {data.spins.length > claimed.length && <p className="hint">{data.spins.length - claimed.length} spin{data.spins.length - claimed.length === 1 ? '' : 's'} not claimed (they left before giving an email).</p>}
        </section>
      </div></div>
    </>
  );
}
