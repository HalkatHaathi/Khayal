import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Failed, Icon, PageHead, Switch, Thumb, ok, useAsync, useToast } from '../lib/ui';
import { ImageField, TextField } from '../lib/fields';

async function load(id) {
  const [products, cols] = await Promise.all([
    supabase.from('products').select('id,name,type,kind,tone,is_active,product_images(url,position)').order('sort', { ascending: false }).then(ok),
    supabase.from('collections').select('slug,title').order('sort').then(ok),
  ]);
  if (id === 'new') return { products, cols, look: null, items: [] };
  const [look, items] = await Promise.all([
    supabase.from('looks').select('*').eq('id', id).maybeSingle().then(ok),
    supabase.from('look_products').select('product_id,position,x,y').eq('look_id', id).order('position').then(ok),
  ]);
  if (!look) throw new Error('That look does not exist.');
  return { products, cols, look, items };
}

export default function LookEdit() {
  const { id } = useParams();
  const { data, error, loading, reload } = useAsync(() => load(id), [id]);
  if (error) return <Failed error={error} retry={reload} />;
  if (loading || !data) return <PageHead title="Look" />;
  return <Editor key={id} data={data} isNew={id === 'new'} />;
}

function Editor({ data, isNew }) {
  const nav = useNavigate();
  const toast = useToast();
  const l = data.look;
  const [f, setF] = useState({ title: l?.title || '', caption: l?.caption || '', image_url: l?.image_url || '', collection_slug: l?.collection_slug || '', size: l?.size || 'half', sort: String(l?.sort ?? 0), is_active: l?.is_active ?? true, show_on_product: l?.show_on_product ?? true, bundle_percent: String(l?.bundle_percent ?? 0) });
  const set = (k, v) => setF((c) => ({ ...c, [k]: v }));
  const [items, setItems] = useState(data.items.map((i) => ({ id: i.product_id, x: i.x, y: i.y })));
  const [placing, setPlacing] = useState(null); // product id waiting for a click on the photo
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [err, setErr] = useState('');

  const byId = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data]);
  const addable = data.products.filter((p) => !items.some((i) => i.id === p.id) && (!find || `${p.name} ${p.type}`.toLowerCase().includes(find.toLowerCase())));
  const imgOf = (p) => [...p.product_images].sort((a, b) => a.position - b.position)[0]?.url;
  const patch = (id, v) => setItems((c) => c.map((i) => (i.id === id ? { ...i, ...v } : i)));
  const move = (i, d) => setItems((c) => { const a = [...c]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a; });
  const drop = (e) => {
    if (!placing) return;
    const r = e.currentTarget.getBoundingClientRect();
    patch(placing, { x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 10, y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 10 });
    setPlacing(null);
  };

  const save = async () => {
    if (!f.title.trim()) return setErr('Give the look a title.');
    if (!f.image_url) return setErr('Upload the look photo.');
    if (!/^-?\d+$/.test(f.sort)) return setErr('Order must be a whole number.');
    if (!/^\d+$/.test(f.bundle_percent) || Number(f.bundle_percent) > 50) return setErr('Whole-look discount: a whole number from 0 to 50.');
    if (Number(f.bundle_percent) > 0 && items.length < 2) return setErr('A whole-look discount needs at least two tagged products.');
    setErr(''); setBusy(true);
    try {
      const id = l?.id || crypto.randomUUID();
      ok(await supabase.from('looks').upsert({ id, title: f.title.trim(), caption: f.caption.trim() || null, image_url: f.image_url, collection_slug: f.collection_slug || null, size: f.size, sort: Number(f.sort), is_active: f.is_active, show_on_product: f.show_on_product, ...(Number(f.bundle_percent) > 0 || (l && 'bundle_percent' in l) ? { bundle_percent: Number(f.bundle_percent) } : {}) })); // the column exists after migration 0019
      ok(await supabase.from('look_products').delete().eq('look_id', id));
      if (items.length) ok(await supabase.from('look_products').insert(items.map((i, n) => ({ look_id: id, product_id: i.id, position: n, x: i.x ?? null, y: i.y ?? null }))));
      toast('Look saved');
      nav('/lookbook');
    } catch (e) { setErr(/bundle_percent/.test(e.message) ? 'The look discount needs a database update: run supabase/migrations/0019_cart_rewards.sql, then save again.' : e.message); setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { ok(await supabase.from('looks').delete().eq('id', l.id)); toast('Look deleted'); nav('/lookbook'); } catch (e) { toast(e.message, 'err'); setBusy(false); }
  };

  return (
    <>
      <Link to="/lookbook" className="back"><Icon.Back size={14} />Lookbook</Link>
      <PageHead title={isNew ? 'New look' : l.title} />
      <div className="edit edit--one">
        <div className="edit__main">
          <section className="grp">
            <h2>Details</h2>
            <TextField label="Title" value={f.title} onChange={(v) => set('title', v)} max={100} />
            <TextField label="Caption" area value={f.caption} onChange={(v) => set('caption', v)} max={300} hint="Optional line under the photo." />
            <label className="lbl">Collection
              <select value={f.collection_slug} onChange={(e) => set('collection_slug', e.target.value)}><option value="">None (listed under "More looks")</option>{data.cols.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}</select>
              <small>Looks are grouped by collection on /lookbook, and the collection page links to its looks.</small>
            </label>
            <label className="lbl">Size on /lookbook
              <select value={f.size} onChange={(e) => set('size', e.target.value)}><option value="half">Half width (4:5)</option><option value="full">Full width (16:9 on desktop)</option></select>
            </label>
            <label className="lbl">Whole-look discount (%)<input inputMode="numeric" value={f.bundle_percent} onChange={(e) => set('bundle_percent', e.target.value)} /><small>0 means none. Applies when every tagged product is in the cart, to one of each. It does not stack with a discount code: the bigger saving applies.</small></label>
            <label className="lbl">Order<input inputMode="numeric" value={f.sort} onChange={(e) => set('sort', e.target.value)} /><small>Lower numbers come first within the collection.</small></label>
            <div className="line"><Switch on={f.is_active} onChange={(v) => set('is_active', v)} label="Show this look" /> <span>Show this look on the store</span></div>
            <div className="line"><Switch on={f.show_on_product} onChange={(v) => set('show_on_product', v)} label="Show on product pages" /> <span>Show it as "Complete the look" on the tagged products' pages</span></div>
          </section>

          <section className="grp">
            <h2>Photo</h2>
            <ImageField label="Look photo" value={f.image_url} onChange={(v) => set('image_url', v)} folder="looks" ratio={f.size === 'full' ? 16 / 9 : 4 / 5} hint="Upload a photo, then tag the products below. Pins are optional." />
            {f.image_url && (
              <div className={`lookpin ${placing ? 'is-placing' : ''}`} onClick={drop} role={placing ? 'button' : undefined} aria-label={placing ? 'Click to place the pin' : undefined}>
                <img src={f.image_url} alt="" />
                {items.map((i, n) => i.x != null && <span key={i.id} className="lookpin__pin" style={{ left: `${i.x}%`, top: `${i.y}%` }}>{n + 1}</span>)}
              </div>
            )}
            {placing && <p className="hint">Click the photo where {byId.get(placing)?.name} appears.</p>}
          </section>

          <section className="grp">
            <h2>Products in this look</h2>
            <div className="pick">
              <div>
                <h3>Tagged <span className="tnum count">{items.length}</span></h3>
                {items.length === 0 ? <p className="hint">Nothing yet. Add the products worn in the photo.</p> : (
                  <ol className="rows">
                    {items.map((it, i) => { const p = byId.get(it.id); return p && (
                      <li key={it.id} className="row">
                        <Thumb src={imgOf(p)} tone={p.tone} kind={p.kind} />
                        <span className="row__main">{i + 1}. {p.name}<small>{it.x != null ? `Pin at ${it.x}%, ${it.y}%` : 'No pin'}{!p.is_active && ' · hidden'}</small></span>
                        <span className="imgs__act">
                          <button type="button" className="btn btn--line btn--sm" disabled={!f.image_url} onClick={() => setPlacing(placing === it.id ? null : it.id)}>{placing === it.id ? 'Cancel' : it.x != null ? 'Move pin' : 'Place pin'}</button>
                          {it.x != null && <button type="button" className="btn btn--ghost btn--sm" onClick={() => patch(it.id, { x: null, y: null })}>Clear</button>}
                          <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${p.name} up`}><Icon.Up size={16} /></button>
                          <button type="button" className="icon-btn" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${p.name} down`}><Icon.Down size={16} /></button>
                          <button type="button" className="icon-btn" onClick={() => setItems(items.filter((x) => x.id !== it.id))} aria-label={`Remove ${p.name}`}><Icon.Close size={16} /></button>
                        </span>
                      </li>
                    ); })}
                  </ol>
                )}
              </div>
              <div>
                <h3>Add products</h3>
                <label className="search"><Icon.Search size={16} /><input type="search" placeholder="Search" aria-label="Search products to add" value={find} onChange={(e) => setFind(e.target.value)} /></label>
                <ul className="rows rows--scroll">
                  {addable.map((p) => (
                    <li key={p.id}><button type="button" className="row" onClick={() => setItems([...items, { id: p.id, x: null, y: null }])}>
                      <Thumb src={imgOf(p)} tone={p.tone} kind={p.kind} /><span className="row__main">{p.name}<small>{p.type}</small></span><Icon.Plus size={16} />
                    </button></li>
                  ))}
                  {addable.length === 0 && <li className="hint">No more products to add.</li>}
                </ul>
              </div>
            </div>
          </section>

          {!isNew && (
            <section className="grp danger">
              <h2>Delete</h2>
              <p className="hint">Removes the look from /lookbook and the product pages. Products are not deleted.</p>
              {confirmDel
                ? <div className="line"><button className="btn btn--danger" onClick={remove} disabled={busy}>Delete for good</button><button className="btn btn--ghost" onClick={() => setConfirmDel(false)}>Keep it</button></div>
                : <button className="btn btn--line" onClick={() => setConfirmDel(true)}><Icon.Trash size={14} />Delete look</button>}
            </section>
          )}
        </div>
      </div>

      <div className="savebar is-dirty" role="region" aria-label="Save">
        <span className={err ? 'err' : ''} role={err ? 'alert' : undefined}>{err || 'Saving replaces this look and its tagged products.'}</span>
        <div><Link to="/lookbook" className="btn btn--ghost">Cancel</Link><button className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save look'}</button></div>
      </div>
    </>
  );
}
