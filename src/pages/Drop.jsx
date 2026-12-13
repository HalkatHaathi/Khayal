import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Media from '../components/Media';
import ProductCard from '../components/ProductCard';
import { useSignup } from '../components/NewsletterForm';
import { remaining } from '../holding';
import { phase, saveAccess, storedAccess } from '../lib/drops';
import { supabase } from '../lib/supabase';
import { useCatalog } from '../store';

const when = (v) => new Date(v).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) + ' IST';
const FAIL = { consent_required: 'Tick the box so we can send you the code.', invalid_email: 'Enter a valid email address.', invalid_phone: 'Enter a 10-digit mobile number.', drop_closed: 'Sign-ups for this drop have closed.' };

function Countdown({ to, label, onDone }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = remaining(to, now);
  const passed = now >= Date.parse(to);
  useEffect(() => { if (passed) onDone(); }, [passed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!left) return null;
  return (
    <div className="drop__count" role="timer" aria-label={`${label} ${left.d} days ${left.h} hours ${left.m} minutes`}>
      <p>{label}</p>
      <ol aria-hidden="true">{[['Days', left.d], ['Hours', left.h], ['Mins', left.m], ['Secs', left.s]].map(([l, n]) => <li key={l}><b className="tnum">{String(n).padStart(2, '0')}</b><span>{l}</span></li>)}</ol>
    </div>
  );
}

/** The early-access list: email and WhatsApp number, with consent the person ticks themselves. */
function EarlyForm({ drop, source }) {
  const [v, setV] = useState({ name: '', email: '', phone: '', consent: false });
  const [err, setErr] = useState('');
  const [state, setState] = useState('idle');
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(v.email)) return setErr(FAIL.invalid_email);
    if (!/^(\+?91|0)?[6-9]\d{9}$/.test(v.phone.replace(/[\s-]/g, ''))) return setErr(FAIL.invalid_phone);
    if (!v.consent) return setErr(FAIL.consent_required);
    setErr(''); setState('busy');
    if (supabase) {
      const { error } = await supabase.rpc('drop_signup', { p_slug: drop.slug, p_name: v.name, p_email: v.email, p_phone: v.phone, p_consent: v.consent, p_source: source });
      if (error) { setState('idle'); return setErr(FAIL[error.message] || 'We could not add you just now. Please try again.'); }
    }
    setState('done');
  };
  if (state === 'done') return <div className="drop__card" role="status"><h2>You are on the early access list</h2><p>Your personal code will reach you on WhatsApp or email before early access opens.</p></div>;
  return (
    <form className="drop__card" onSubmit={submit} noValidate>
      <h2>Get early access</h2>
      <p>Shop 24 hours before everyone else. We send you a personal code on WhatsApp and email.</p>
      <label className="drop__lbl">Name (optional)<input value={v.name} onChange={set('name')} autoComplete="name" maxLength="100" /></label>
      <label className="drop__lbl">Email<input type="email" value={v.email} onChange={set('email')} autoComplete="email" maxLength="254" /></label>
      <label className="drop__lbl">WhatsApp number<span className="drop__tel"><i aria-hidden="true">+91</i><input type="tel" inputMode="numeric" value={v.phone} onChange={set('phone')} autoComplete="tel-national" maxLength="16" /></span></label>
      <label className="drop__chk"><input type="checkbox" checked={v.consent} onChange={set('consent')} /><span>Send me my early access code and updates about this drop on WhatsApp and email. I can opt out any time. <Link to="/policies/privacy">Privacy Policy</Link></span></label>
      {err && <p className="drop__err" role="alert">{err}</p>}
      <button className="btn-block" disabled={state === 'busy'}>{state === 'busy' ? 'Please wait…' : 'Join the early access list'}</button>
    </form>
  );
}

/** Email only: told when the drop opens to everyone. */
function Waitlist() {
  const [email, setEmail] = useState('');
  const { err, state, submit } = useSignup();
  if (state === 'done') return <p className="drop__wait" role="status">Done. We will email you when it opens to everyone.</p>;
  return (
    <form className="drop__wait" onSubmit={(e) => { e.preventDefault(); submit({ email }); }} noValidate>
      <p>Rather not share your number? Get an email when it opens to everyone.</p>
      <div><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email for the waitlist" autoComplete="email" /><button disabled={state === 'busy'}>Join waitlist</button></div>
      {(err || state === 'fail') && <p className="drop__err" role="alert">{err || 'That did not work. Please try again.'}</p>}
    </form>
  );
}

function CodeBox({ onCode, status }) {
  const [code, setCode] = useState('');
  const msg = status === 'invalid' ? 'That code did not work for this drop. Check it and try again.' : status === 'used_up' ? 'That code has already been used for 2 orders.' : '';
  return (
    <form className="drop__code" onSubmit={(e) => { e.preventDefault(); if (code.trim()) onCode(code); }}>
      <label htmlFor="drop-code">Have your code?</label>
      <div><input id="drop-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" maxLength="20" /><button>Unlock</button></div>
      {msg && <p className="drop__err" role="alert">{msg}</p>}
    </form>
  );
}

export default function Drop() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const { drops, catalog, access, retry } = useCatalog();
  const drop = drops.find((d) => d.slug === slug);
  const link = params.get('code');
  const mine = access?.slug === slug ? access.status : null;
  const unlock = (code) => { saveAccess(slug, code); retry(); }; // reload the catalogue with the code
  // a personal link: remember its code, then take it out of the address bar so a shared screenshot or copied address does not carry it
  useEffect(() => {
    if (!link) return;
    const same = storedAccess()?.code === link.trim().toUpperCase() && mine;
    saveAccess(slug, link);
    setParams((p) => { p.delete('code'); return p; }, { replace: true });
    if (!same) retry();
  }, [link]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (drop) document.title = `${drop.title} – KHYAL`; }, [drop]);

  if (!drop) return <main className="empty"><p>This drop is not available.</p><Link to="/" className="btn-line">Go to the shop</Link></main>;
  const at = phase(drop);
  const items = catalog.filter((p) => p.dropId === drop.id);
  const unlocked = at === 'early' && mine === 'ok';
  return (
    <main className="drop">
      <header className={`drop__head ${drop.cover_url ? 'has-cover' : ''}`}>
        {drop.cover_url && <div className="drop__cover"><Media src={drop.cover_url} alt="" tone="#d8d2c8" /></div>}
        <div className="drop__intro">
          <h1>{drop.title}</h1>
          {drop.teaser && <p>{drop.teaser}</p>}
          {at === 'teaser' && <><Countdown to={drop.early_at} label="Early access opens in" onDone={retry} /><p className="drop__dates">Early access: {when(drop.early_at)}<br />Everyone else: {when(drop.public_at)}</p></>}
          {at === 'early' && <Countdown to={drop.public_at} label={unlocked ? 'You are in early. Opens to everyone in' : 'Early access is open. Everyone else in'} onDone={retry} />}
        </div>
      </header>
      {(at === 'open' || unlocked) ? (
        items.length ? <section className="drop__grid" aria-label={`${drop.title} pieces`}>{items.map((p) => <ProductCard key={p.slug} product={p} />)}</section>
          : <p className="drop__none">No pieces to show yet.</p>
      ) : (
        <div className="drop__join">
          {at === 'early' && <CodeBox onCode={unlock} status={mine} />}
          <EarlyForm drop={drop} source={params.get('src') || 'drop-page'} />
          <Waitlist />
        </div>
      )}
    </main>
  );
}
