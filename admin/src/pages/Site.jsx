import { useState } from 'react';
import { DEFAULTS } from '../content';
import { Failed, PageHead, Switch, useAsync, useToast } from '../lib/ui';
import { LinkField, TextField, loadContent, okLink, saveContent } from '../lib/fields';
import { Bar } from './HomeEditor';
import { accentVars } from '../lib/accent';
import HoldingSettings from './HoldingSettings';

const STORE = import.meta.env.VITE_STORE_URL || 'https://khyal.store';
const merge = (s) => ({ ...DEFAULTS.site, ...s, announcement: { ...DEFAULTS.site.announcement, ...s?.announcement }, social: { ...DEFAULTS.site.social, ...s?.social }, tracking: { ...DEFAULTS.site.tracking, ...s?.tracking }, holding: { ...DEFAULTS.site.holding, ...s?.holding } });

export default function Site() {
  const { data, error, loading, reload } = useAsync(async () => merge(await loadContent('site', DEFAULTS.site)));
  if (error) return <Failed error={error} retry={reload} />;
  if (loading || !data) return <PageHead title="Site" />;
  return <Form s={data} />;
}

function Form({ s }) {
  const toast = useToast();
  const init = JSON.stringify(s);
  const [f, setF] = useState(s);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(f) !== init;
  const ann = (k, v) => setF((x) => ({ ...x, announcement: { ...x.announcement, [k]: v } })); // functional update: several quick changes never overwrite each other
  const hold = (k, v) => setF((x) => ({ ...x, holding: { ...x.holding, [k]: v } })); // functional update: several quick changes never overwrite each other
  const trk = (k, v) => setF((x) => ({ ...x, tracking: { ...x.tracking, [k]: v } })); // functional update: several quick changes never overwrite each other
  const soc = (k, v) => setF((x) => ({ ...x, social: { ...x.social, [k]: v } })); // functional update: several quick changes never overwrite each other

  const save = async () => {
    const hd = f.holding;
    if (hd.on && !hd.title.trim()) return toast('The holding page needs a title, or switch it off.', 'err');
    if (hd.autoLift && !hd.date) return toast('Set a launch time, or untick "open the store automatically".', 'err');
    if (hd.on && !JSON.parse(init).holding.on && !window.confirm('Turn on the holding page? Visitors will no longer be able to see or buy from the shop until you switch it off.')) return;
    if (!f.tracking.title.trim()) return toast('The tracking page needs a heading.', 'err');
    if (f.announcement.on && !f.announcement.text.trim()) return toast('Write the announcement text, or switch it off.', 'err');
    if (![f.announcement.link, ...Object.values(f.social)].every(okLink)) return toast('One of the links is not valid. Look for the red field.', 'err');
    if (f.whatsapp && !/^\d{8,15}$/.test(f.whatsapp.replace(/\D/g, ''))) return toast('WhatsApp number: country code then number, digits only.', 'err');
    if (f.accent && !/^#[0-9a-f]{6}$/i.test(f.accent)) return toast('Pick the colour again.', 'err');
    if (f.email &&!/^\S+@\S+\.\S+$/.test(f.email)) return toast('That email address does not look right.', 'err');
    setBusy(true);
    try { await saveContent('site', { ...f, whatsapp: f.whatsapp.replace(/\D/g, '') }); toast('Site settings saved'); setTimeout(() => window.location.reload(), 500); } catch (e) { toast(e.message, 'err'); setBusy(false); }
  };

  return (
    <>
      <PageHead title="Site" sub="Holding page, announcement bar, contact details, social links and footer text." />
      <div className="edit edit--one"><div className="edit__main">
        <HoldingSettings h={f.holding} set={hold} store={STORE} />
        <section className="grp">
          <h2>Announcement bar</h2>
          <p className="hint">A slim bar above the header on every page. Good for sale dates and shipping notices.</p>
          <div className="line line--gap"><span>{f.announcement.on ? 'Showing on the store' : 'Hidden'}</span><Switch on={f.announcement.on} onChange={(v) => ann('on', v)} label="Show the announcement bar" /></div>
          <TextField label="Message" value={f.announcement.text} onChange={(v) => ann('text', v)} max={140} placeholder="Free shipping on orders above Rs. 15,000" />
          <LinkField label="Links to (optional)" value={f.announcement.link} onChange={(v) => ann('link', v)} links={['/collections/sale', '/collections/new-arrivals']} />
        </section>
        <section className="grp">
          <h2>Colours</h2>
          <p className="hint">The secondary colour replaces the black of buttons, the announcement bar and the back-to-top button. Text stays dark. Light colours get dark button text automatically.</p>
          <div className="two">
            <label className="lbl">Secondary colour<input type="color" value={/^#[0-9a-f]{6}$/i.test(f.accent) ? f.accent : '#1a1a1a'} onChange={(e) => setF((x) => ({ ...x, accent: e.target.value }))} /></label>
            <div className="lbl"><span>Preview</span><span style={{ display: 'block', marginTop: 7, padding: '12px 14px', background: /^#[0-9a-f]{6}$/i.test(f.accent) ? f.accent : '#1a1a1a', color: accentVars(f.accent)['--btn-fg'] || '#fff', fontSize: 11, fontWeight: 600, letterSpacing: '.04em', textTransform: 'uppercase', textAlign: 'center' }}>Add to cart</span></div>
          </div>
          {f.accent && <button type="button" className="btn btn--line btn--sm" onClick={() => setF((x) => ({ ...x, accent: '' }))}>Back to the original black</button>}
        </section>
        <section className="grp">
          <h2>Contact</h2>
          <div className="two">
            <TextField label="WhatsApp number" value={f.whatsapp} onChange={(v) => setF({ ...f, whatsapp: v })} max={20} placeholder="919876543210" hint="Country code first, no + or spaces. Empty hides the chat button." />
            <TextField label="Contact email" value={f.email} onChange={(v) => setF({ ...f, email: v })} max={120} hint="Used by the contact page when the form cannot send." />
          </div>
        </section>
        <section className="grp">
          <h2>Social links</h2>
          <p className="hint">Leave one empty to hide its icon in the footer.</p>
          <LinkField label="Instagram" value={f.social.instagram} onChange={(v) => soc('instagram', v)} />
          <LinkField label="Facebook" value={f.social.facebook} onChange={(v) => soc('facebook', v)} />
          <LinkField label="X" value={f.social.x} onChange={(v) => soc('x', v)} />
        </section>
        <section className="grp">
          <h2>Tracking page</h2>
          <p className="hint">The page customers open at /track to follow a parcel. Courier updates fill the rest by themselves.</p>
          <TextField label="Heading" value={f.tracking.title} onChange={(v) => trk('title', v)} max={60} />
          <TextField label="Intro under the heading" value={f.tracking.intro} onChange={(v) => trk('intro', v)} area max={200} />
          <TextField label="Help text" value={f.tracking.help} onChange={(v) => trk('help', v)} area max={200} hint="Shown beside the form and next to the order summary, above the WhatsApp button." />
        </section>
        <section className="grp">
          <h2>Footer</h2>
          <TextField label="Copyright line" value={f.copyright} onChange={(v) => setF({ ...f, copyright: v })} max={80} />
        </section>
      </div></div>
      <Bar dirty={dirty} busy={busy} save={save} />
    </>
  );
}
