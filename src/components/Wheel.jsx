import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Close } from './Icons';
import { useCart } from '../cart';
import { useAuth } from '../auth';
import { useCatalog } from '../store';
import { useSignup } from './NewsletterForm';
import { supabase } from '../lib/supabase';

const KEY = 'khyal-wheel'; // { done, spin, seg, label, code }: one visit-ever prompt; an unclaimed spin comes back until it is claimed
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...v })); } catch { /* private mode: it may show again */ } };
const SKIP = /^\/(order|account|track|holding-preview)/;
const FAIL = { already_claimed: 'That email has already claimed a gift.', invalid_email: 'Enter a valid email address.', invalid_spin: 'This spin was already used. Close this and carry on shopping.' };

const pt = (r, deg) => { const a = ((deg - 90) * Math.PI) / 180; return [200 + r * Math.cos(a), 200 + r * Math.sin(a)]; };
const slice = (a0, a1) => { const [x0, y0] = pt(192, a0), [x1, y1] = pt(192, a1); return `M200 200L${x0} ${y0}A192 192 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}Z`; };

function Face({ segs, rot, ms }) {
  const n = segs.length, w = 360 / n;
  const size = n > 9 ? 11 : n > 6 ? 12.5 : 14;
  return (
    <svg className="wl__svg" viewBox="0 0 400 400" role="img" aria-label={`Wheel with ${n} prizes`}>
      <g className="wl__rot" style={{ transform: `rotate(${rot}deg)`, transitionDuration: `${ms}ms` }}>
        {segs.map((s, i) => {
          const dark = i % 2 === 0 && !(n % 2 && i === n - 1), tint = n % 2 && i === n - 1;
          return (
            <g key={s.id}>
              <path d={slice(i * w, (i + 1) * w)} fill={dark ? '#111' : tint ? '#f3efe8' : '#fff'} stroke="#111" strokeWidth="1" />
              <text transform={`rotate(${(i + 0.5) * w - 90} 200 200)`} x="374" y="200" dy=".35em" textAnchor="end" fontSize={size} fill={dark ? '#fff' : '#111'} letterSpacing=".08em" style={{ textTransform: 'uppercase', fontWeight: 500 }}>
                {s.label.length > 18 ? `${s.label.slice(0, 17)}…` : s.label}
              </text>
            </g>
          );
        })}
        <circle cx="200" cy="200" r="192" fill="none" stroke="#111" strokeWidth="2" />
      </g>
      <circle cx="200" cy="200" r="26" fill="#fff" stroke="#111" strokeWidth="1.5" />
      <circle cx="200" cy="200" r="4" fill="#111" />
    </svg>
  );
}

/** First-visit prize wheel (admin: Wheel). The spin and the claim run in the database; this only animates and asks for the email. */
export default function Wheel({ blocked }) {
  const { wheel } = useCatalog();
  const { user, ready } = useAuth();
  const { setCoupon } = useCart();
  const { pathname } = useLocation();
  const { submit: join } = useSignup();
  const ref = useRef(null);
  const [segs, setSegs] = useState(null);
  const [show, setShow] = useState(false);
  const [step, setStep] = useState('idle'); // idle | spinning | won | claimed
  const [rot, setRot] = useState(0);
  const [ms, setMs] = useState(0);
  const [spin, setSpin] = useState(null);
  const [prize, setPrize] = useState(null);
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // a prize code that was claimed earlier rides along in the cart until it is used or replaced
  const saved = read();
  useEffect(() => { if (saved.code) setCoupon((c) => c || saved.code); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const eligible = Boolean(supabase) && ready && !user && wheel.on && !blocked && !read().done && !SKIP.test(pathname);
  useEffect(() => {
    if (!eligible || show) return;
    let off = false;
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('wheel_config');
      if (off || error || !data?.length) return;
      setSegs(data);
      const s = read();
      if (s.spin) { // came back without claiming: straight to the email step
        const i = data.findIndex((x) => x.id === s.seg);
        setSpin({ spin_id: s.spin, segment_id: s.seg }); setPrize({ label: s.label });
        if (i >= 0) setRot(-((i + 0.5) * 360) / data.length);
        setStep('won');
      }
      setShow(true);
    }, Math.max(0, Number(wheel.delay ?? 4)) * 1000);
    return () => { off = true; clearTimeout(t); };
  }, [eligible]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const d = ref.current; if (d && show && !d.open) d.showModal(); }, [show, segs]);

  const close = () => { ref.current?.open && ref.current.close(); setShow(false); if (step === 'idle' || step === 'claimed') write({ done: true }); };

  const doSpin = async () => {
    setErr(''); setStep('spinning');
    const { data, error } = await supabase.rpc('wheel_spin');
    if (error || !data) { setStep('idle'); return setErr('We couldn\'t spin just now. Please try again.'); }
    const i = Math.max(0, segs.findIndex((x) => x.id === data.segment_id)), w = 360 / segs.length;
    const jitter = (Math.random() - 0.5) * w * 0.6;
    setMs(still ? 0 : 5200);
    setRot((r) => r - (r % 360) + 360 * 6 + ((360 - (i + 0.5) * w + jitter) % 360 + 360) % 360);
    write({ spin: data.spin_id, seg: data.segment_id, label: segs[i].label });
    setSpin(data); setPrize({ label: segs[i].label });
    setTimeout(() => setStep('won'), still ? 0 : 5400);
  };

  const claim = async (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Enter a valid email address.');
    setErr(''); setBusy(true);
    const { data, error } = await supabase.rpc('wheel_claim', { p_spin: spin.spin_id, p_email: email });
    setBusy(false);
    if (error) return setErr(FAIL[Object.keys(FAIL).find((k) => error.message?.includes(k))] || 'Something went wrong. Please try again.');
    join({ email }); // best effort: the claim already succeeded, the welcome email and list sign-up must never undo it
    setPrize(data); setStep('claimed');
    write({ done: true, spin: null, seg: null, code: data.code || null });
    if (data.code) setCoupon(data.code);
  };
  const copy = () => navigator.clipboard?.writeText(prize.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); });

  if (!show || !segs) return null;
  const won = step === 'won', done = step === 'claimed';
  return (
    <dialog className="wl" ref={ref} onClose={close} aria-labelledby="wl-t">
      <button className="wl__x" onClick={close} aria-label="Close"><Close size={20} /></button>
      <div className="wl__stage">
        <div className="wl__wheel"><span className="wl__pin" aria-hidden="true" /><Face segs={segs} rot={rot} ms={ms} /></div>
      </div>
      <div className="wl__copy" aria-live="polite">
        {!won && !done && (
          <>
            <h2 id="wl-t">{wheel.title || 'Spin for a welcome gift'}</h2>
            <p>{wheel.text || 'One spin, one prize. Land it, then enter your email to claim.'}</p>
            <button className="btn-solid" onClick={doSpin} disabled={step === 'spinning'}>{step === 'spinning' ? 'Spinning…' : wheel.button || 'Spin the wheel'}</button>
            {err && <p className="wl__err" role="alert">{err}</p>}
            <button className="wl__skip" onClick={close}>No thanks</button>
          </>
        )}
        {won && (
          <form onSubmit={claim} noValidate>
            <h2 id="wl-t">You won<b>{prize.label}</b></h2>
            <p>Enter your email to claim it. We'll also add you to our list for new drops.</p>
            <label className="field"><span>Email</span><input type="email" autoComplete="email" inputMode="email" placeholder=" " maxLength="254" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(err)} /></label>
            {err && <p className="wl__err" role="alert">{err}</p>}
            <button className="btn-solid" type="submit" disabled={busy}>{busy ? 'Claiming…' : 'Claim my gift'}</button>
            <p className="wl__legal">By claiming you agree to our <Link to="/policies/privacy" onClick={() => ref.current.close()}>Privacy Policy</Link>. One gift per email.</p>
          </form>
        )}
        {done && (
          <>
            <h2 id="wl-t">It's yours<b>{prize.label}</b></h2>
            {prize.code && (
              <div className="wl__code"><code>{prize.code}</code><button className="btn-outline" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button></div>
            )}
            <p>{prize.code ? 'Added to your cart, so it applies at checkout.' : prize.note || "We'll be in touch by email."}{prize.code && prize.note ? ` ${prize.note}` : ''}</p>
            <button className="btn-solid" onClick={close}>Start shopping</button>
          </>
        )}
      </div>
    </dialog>
  );
}
