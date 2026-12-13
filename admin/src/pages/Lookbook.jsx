import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Empty, Failed, Icon, PageHead, Status, Thumb, ok, useAsync, useToast } from '../lib/ui';
import { TextField, loadContent, saveContent } from '../lib/fields';

export default function Lookbook() {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(async () => {
    const [looks, cols, head] = await Promise.all([
      supabase.from('looks').select('id,title,image_url,collection_slug,size,is_active,show_on_product,sort,look_products(product_id)').order('sort').then(ok),
      supabase.from('collections').select('slug,title').order('sort').then(ok),
      loadContent('lookbook', {}),
    ]);
    return { looks, cols, head };
  });
  const [head, setHead] = useState({});
  useEffect(() => { if (data) setHead(data.head); }, [data]);
  if (error) return <Failed error={error} retry={reload} />;
  const saveHead = async () => { try { await saveContent('lookbook', head); toast('Lookbook heading saved'); } catch (e) { toast(e.message, 'err'); } };
  const colTitle = (s) => data.cols.find((c) => c.slug === s)?.title || 'No collection';

  return (
    <>
      <PageHead title="Lookbook" sub="Styled photos tagged with the products in them. They appear on /lookbook, grouped by collection, and on each tagged product's page.">
        <Link to="/lookbook/new" className="btn"><Icon.Plus size={14} />Add look</Link>
      </PageHead>
      {loading || !data ? null : (
        <>
          <section className="grp">
            <h2>Page heading</h2>
            <TextField label="Title" value={head.title} onChange={(v) => setHead({ ...head, title: v })} placeholder="Lookbook" max={80} />
            <TextField label="Intro" area value={head.intro} onChange={(v) => setHead({ ...head, intro: v })} max={400} hint="Shown under the title on /lookbook." />
            <button className="btn btn--line" onClick={saveHead}>Save heading</button>
          </section>
          {data.looks.length === 0 ? <Empty title="No looks yet">Add a photo, then tag the products worn in it.</Empty> : (
            <table className="tbl tbl--click">
              <thead><tr><th>Look</th><th>Collection</th><th className="num">Products</th><th>Shown</th><th /></tr></thead>
              <tbody>
                {data.looks.map((l) => (
                  <tr key={l.id}>
                    <td><Link to={`/lookbook/${l.id}`} className="cell-link"><Thumb src={l.image_url} /> {l.title}</Link></td>
                    <td>{colTitle(l.collection_slug)}</td>
                    <td className="num tnum">{l.look_products.length || <Status tone="warn">None</Status>}</td>
                    <td>{l.is_active ? <Status tone="ok">Live</Status> : <Status>Hidden</Status>}{l.is_active && !l.show_on_product && <small className="sub">Not on product pages</small>}</td>
                    <td className="num"><Link to={`/lookbook/${l.id}`} aria-label={`Edit ${l.title}`}><Icon.Right size={16} /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </>
  );
}
