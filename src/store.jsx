import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from './lib/supabase';
import { mergeContent } from './content';
import { storedAccess } from './lib/drops';
import { buildCollections, buildLooks, catalog as sampleCatalog, collections as sampleCollections, fromRows } from './catalog';

const demo = ['royal-heritage-kurta', 'charcoal-pant'].map((s) => sampleCatalog.find((p) => p.slug === s)).filter(Boolean);
const sampleLooks = [{ id: 'demo', title: 'The Heritage set', caption: '', img: '', size: 'half', onProduct: true, percent: 10, collection: null, items: demo.map((product) => ({ product, x: null, y: null })) }];

const later = (hours) => new Date(Date.now() + hours * 3600e3).toISOString();
const sampleDrops = [{ id: 'demo-drop', slug: 'puja-edit', title: 'The Puja Edit', teaser: 'Hand-picked in Kolkata, a few pieces of each. The early access list shops a full day before everyone else.', cover_url: '', early_at: later(52), public_at: later(76) }];

const Ctx = createContext(null);

async function load() {
  const [p, c, l, st, sc, pg, lk, dr] = await Promise.all([
    supabase.from('products').select('*, product_sizes(size, stock), product_images(url, position)'),
    supabase.from('collections').select('*').order('sort'),
    supabase.from('collection_products').select('collection_slug, product_id, position'),
    supabase.from('shop_settings').select('*').maybeSingle(),
    supabase.from('site_content').select('key, value'),
    supabase.from('pages').select('slug, title, body'),
    supabase.from('looks').select('*, look_products(product_id, position, x, y)'),
    supabase.from('drops').select('id, slug, title, teaser, cover_url, early_at, public_at'),
  ]);
  const err = p.error || c.error || l.error; // shop_settings may not exist before migration 0002: treat as defaults
  if (err) throw err;
  // a saved early-access code adds that drop's hidden products, so product pages and the cart work for its holder. The database decides if the code is good.
  const saved = storedAccess();
  let access = null;
  if (saved) {
    const { data } = await supabase.rpc('drop_unlock', { p_slug: saved.slug, p_code: saved.code }); // missing before migration 0020: no early access
    if (data) access = { slug: saved.slug, status: data.status };
    if (data?.status === 'ok') { const have = new Set(p.data.map((r) => r.id)); p.data.push(...data.products.filter((r) => !have.has(r.id))); }
  }
  const catalog = fromRows(p.data, l.data);
  const drops = dr.data || [];
  // site_content / pages may not exist before migration 0007: that is not an error, the built-in content is used
  const pages = Object.fromEntries((pg.data || []).map((x) => [x.slug, x]));
  // looks may not exist before migration 0015: no lookbook, not an error
  const looks = buildLooks(lk.data || [], catalog, c.data.map((x) => x.slug));
  const lookbook = (sc.data || []).find((x) => x.key === 'lookbook')?.value || {};
  const wheel = (sc.data || []).find((x) => x.key === 'wheel')?.value || {};
  return { catalog, drops, access, looks, lookbook, wheel, collections: buildCollections(catalog, c.data, l.data), settings: st.data ?? null, content: mergeContent(sc.data), pages };
}

/**
 * Catalogue from Supabase. With no Supabase env vars (local dev) it uses the bundled sample data.
 * With env vars set it never falls back to sample data: wrong prices are worse than an error screen.
 */
export function CatalogProvider({ children }) {
  const [state, setState] = useState(supabase ? { status: 'loading' } : { status: 'ready', catalog: sampleCatalog, collections: sampleCollections, looks: sampleLooks, drops: sampleDrops, access: null, lookbook: {}, wheel: {}, settings: { online_payments_enabled: false, cod_enabled: true, cod_fee: 150, cart_rewards: [{ kind: 'free_shipping', min: 15000 }, { kind: 'gift', min: 25000, label: 'Cotton dupatta' }] }, content: mergeContent([]), pages: {} });
  const run = useCallback(() => {
    if (!supabase) return;
    setState({ status: 'loading' });
    load().then((d) => setState({ status: 'ready', ...d })).catch((e) => { console.error('catalogue load failed', e); setState({ status: 'error' }); });
  }, []);
  useEffect(run, [run]);

  const value = useMemo(() => {
    if (state.status !== 'ready') return { ...state, retry: run, catalog: [], collections: {}, popular: [], looks: [], drops: [], access: null, lookbook: {}, wheel: {}, content: mergeContent([]), pages: {} };
    const best = state.collections['best-sellers']?.items ?? [];
    return { ...state, retry: run, popular: (best.length ? best : state.catalog).slice(0, 4) };
  }, [state, run]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCatalog = () => useContext(Ctx);
