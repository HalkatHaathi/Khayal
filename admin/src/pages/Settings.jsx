import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Failed, PageHead, Switch, ok, useAsync, useToast } from '../lib/ui';

/** Asks the `pay` function whether Razorpay is configured, and in which mode. null = unknown (not deployed yet). */
function useRazorpay() {
  const [h, setH] = useState(undefined);
  useEffect(() => { supabase.functions.invoke('pay', { body: { action: 'health' } }).then(({ data, error }) => setH(error ? null : data)); }, []);
  return h;
}

export default function Settings() {
  const { data, error, loading, reload } = useAsync(() => supabase.from('shop_settings').select('*').limit(1).maybeSingle().then(ok));
  if (error) return <Failed error={error} retry={reload} />;
  if (loading) return <PageHead title="Settings" />;
  if (!data) return <Failed error={{ message: 'No settings row found. Run 0002_pricing.sql.' }} />;
  return <Form s={data} />;
}

const NUM = [
  ['shipping_fee', 'Shipping fee (Rs.)', 'Charged when the cart is under the free-shipping line.'],
  ['free_shipping_min', 'Free shipping from (Rs.)', 'Carts at or above this subtotal ship free.'],
  ['max_qty_per_line', 'Most units per item', 'Per product and size in one order.'],
  ['cod_fee', 'Cash on delivery fee (Rs.)', 'Added to cash-on-delivery orders.'],
  ['return_days', 'Return window (days)', 'Days after delivery that a customer can return or exchange. Affiliate commission is approved when this window ends. Write {{return_days}} in the Returns policy or any page to show it.'],
];

const MAX_LEVELS = 6;
const asRows = (list) => (list || []).map((t) => ({ kind: t.kind, min: String(t.min), label: t.kind === 'gift' ? t.label : '' }));

/** The cart progress bar: any mix of free shipping and free gifts, each unlocked at an amount. */
function Levels({ rows, onChange }) {
  const patch = (i, v) => onChange(rows.map((r, n) => (n === i ? { ...r, ...v } : r)));
  const hasShip = rows.some((r) => r.kind === 'free_shipping');
  return (
    <>
      <h3 className="sub-h">Cart progress levels</h3>
      <p className="hint">Shown as a bar in the cart, lowest amount first. Up to {MAX_LEVELS} levels, based on the cart subtotal. Gifts are listed on each order that earned them, for packing.</p>
      {rows.map((r, i) => (
        <div key={i} className="level">
          <label className="lbl">Unlocks<select value={r.kind} onChange={(e) => patch(i, { kind: e.target.value })}><option value="free_shipping" disabled={hasShip && r.kind !== 'free_shipping'}>Free shipping</option><option value="gift">Free gift</option></select></label>
          <label className="lbl">At cart amount (Rs.)<input inputMode="numeric" value={r.min} onChange={(e) => patch(i, { min: e.target.value })} /></label>
          {r.kind === 'gift' ? <label className="lbl">Gift name<input value={r.label} maxLength={40} placeholder="Cotton dupatta" onChange={(e) => patch(i, { label: e.target.value })} /></label> : <span />}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange(rows.filter((_, n) => n !== i))} aria-label={`Remove level ${i + 1}`}>Remove</button>
        </div>
      ))}
      {rows.length < MAX_LEVELS && <button type="button" className="btn btn--line btn--sm" onClick={() => onChange([...rows, { kind: 'gift', min: '', label: '' }])}>Add a level</button>}
      {!hasShip && <p className="hint">No free shipping level: every order pays the shipping fee.</p>}
    </>
  );
}

function Form({ s }) {
  const toast = useToast();
  const rz = useRazorpay();
  const [f, setF] = useState(() => ({ ...s, ...Object.fromEntries(NUM.map(([k]) => [k, String(s[k])])) }));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const hasLevels = Array.isArray(s.cart_rewards); // the column exists after migration 0019
  const [levels, setLevels] = useState(() => asRows(s.cart_rewards));
  const dirty = JSON.stringify(f) !== JSON.stringify({ ...s, ...Object.fromEntries(NUM.map(([k]) => [k, String(s[k])])) }) || JSON.stringify(levels) !== JSON.stringify(asRows(s.cart_rewards));

  const save = async () => {
    const bad = NUM.find(([k]) => !/^\d+$/.test(f[k]) || (k === 'max_qty_per_line' && Number(f[k]) < 1) || (k === 'return_days' && Number(f[k]) > 90));
    if (bad) return setErr(`${bad[1]} must be a whole number${bad[0] === 'max_qty_per_line' ? ', 1 or more' : bad[0] === 'return_days' ? ' from 0 to 90' : ', 0 or more'}.`);
    if (levels.some((r) => !/^\d+$/.test(r.min))) return setErr('Every cart level needs a whole amount, 0 or more.');
    if (levels.some((r) => r.kind === 'gift' && !r.label.trim())) return setErr('Name the gift on every gift level.');
    if (levels.filter((r) => r.kind === 'free_shipping').length > 1) return setErr('Use only one free shipping level.');
    const cart_rewards = levels.map((r) => ({ kind: r.kind, min: Number(r.min), label: r.kind === 'gift' ? r.label.trim() : 'Free shipping' })).sort((a, b) => a.min - b.min);
    const ship = cart_rewards.find((t) => t.kind === 'free_shipping');
    setErr(''); setBusy(true);
    const patch = { cod_enabled: f.cod_enabled, online_payments_enabled: f.online_payments_enabled, ...(f.shiprocket_pickup ? { shiprocket_pickup: f.shiprocket_pickup.trim() } : {}), ...Object.fromEntries(NUM.map(([k]) => [k, Number(f[k])])), ...(hasLevels ? { cart_rewards, ...(ship ? { free_shipping_min: ship.min } : {}) } : {}) };
    const { data: saved, error: e } = await supabase.from('shop_settings').update(patch).eq('id', true).select();
    setBusy(false);
    if (e || !saved?.length) return setErr(e?.message || 'Nothing was saved. Sign in again and check this account is in the admins table.');
    toast('Settings saved'); setTimeout(() => window.location.reload(), 600);
  };

  return (
    <>
      <PageHead title="Settings" sub="Changes apply to the storefront immediately. No deploy needed." />
      <div className="edit edit--one">
        <div className="edit__main">
          <section className="grp">
            <h2>Shipping</h2>
            <div className="two">
              {NUM.slice(0, hasLevels ? 1 : 2).map(([k, l, h]) => <label key={k} className="lbl">{l}<input inputMode="numeric" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /><small>{h}</small></label>)}
            </div>
            {hasLevels ? <Levels rows={levels} onChange={setLevels} /> : <p className="hint">To set several cart levels (free shipping and free gifts), run supabase/migrations/0019_cart_rewards.sql, then reload.</p>}
          </section>
          <section className="grp">
            <h2>Payment</h2>
            <div className="line line--gap"><span>Cash on delivery</span><Switch on={f.cod_enabled} onChange={(v) => setF({ ...f, cod_enabled: v })} label="Cash on delivery" /></div>
            <label className="lbl">{NUM[3][1]}<input inputMode="numeric" value={f.cod_fee} onChange={(e) => setF({ ...f, cod_fee: e.target.value })} /><small>{NUM[3][2]}</small></label>
            <div className="line line--gap"><span>Online payment (Razorpay)</span><Switch on={f.online_payments_enabled} onChange={(v) => setF({ ...f, online_payments_enabled: v })} label="Online payment" disabled={!f.online_payments_enabled && !rz?.configured} /></div>
            <p className="hint">{rz === undefined ? 'Checking Razorpay…' : rz === null ? 'The payment function is not deployed yet, so online payment cannot be turned on. See the README, Razorpay section.'
              : !rz.configured ? 'Razorpay keys are missing. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET in Supabase, then reload.'
              : rz.mode === 'test' ? 'Razorpay is connected in TEST mode: no real money moves. Switch the keys to live before taking real orders.' : 'Razorpay is connected in LIVE mode. Real money moves.'}</p>
          </section>
          <section className="grp">
            <h2>Returns</h2>
            <label className="lbl">{NUM[4][1]}<input inputMode="numeric" value={f.return_days} onChange={(e) => setF({ ...f, return_days: e.target.value })} /><small>{NUM[4][2]}</small></label>
          </section>
          <section className="grp">
            <h2>Shiprocket</h2>
            <label className="lbl">Pickup location name<input value={f.shiprocket_pickup || ''} maxLength={60} onChange={(e) => setF({ ...f, shiprocket_pickup: e.target.value })} /><small>Exactly as it appears in Shiprocket, Settings, Pickup Addresses. Parcels are collected from there.</small></label>
          </section>
          <section className="grp">
            <h2>Limits</h2>
            <label className="lbl">{NUM[2][1]}<input inputMode="numeric" value={f.max_qty_per_line} onChange={(e) => setF({ ...f, max_qty_per_line: e.target.value })} /><small>{NUM[2][2]}</small></label>
          </section>
        </div>
      </div>
      <div className={`savebar ${dirty ? 'is-dirty' : ''}`} role="region" aria-label="Save">
        <span className={err ? 'err' : ''} role={err ? 'alert' : undefined}>{err || (dirty ? 'You have unsaved changes' : 'All changes saved')}</span>
        <div><button className="btn" onClick={save} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save settings'}</button></div>
      </div>
    </>
  );
}
