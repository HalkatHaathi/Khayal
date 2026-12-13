import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import LookFigure from '../components/LookFigure';
import { useCatalog } from '../store';
import { inr } from '../data';

function Look({ look }) {
  return (
    <article className={`look look--${look.size}`}>
      <LookFigure look={look} />
      <div className="look__meta">
        <h3>{look.title}</h3>
        {look.caption && <p>{look.caption}</p>}
        <ol className="look__items">
          {look.items.map((i, n) => (
            <li key={i.product.id}><Link to={`/products/${i.product.slug}`}><span>{n + 1}</span>{i.product.name}<em>{inr(i.product.price)}</em></Link></li>
          ))}
        </ol>
      </div>
    </article>
  );
}

export default function Lookbook() {
  const { handle } = useParams();
  const { looks, lookbook, collections } = useCatalog();
  const slugs = Object.keys(collections); // already in the admin's collection order
  const groups = [...slugs, null].map((s) => ({ slug: s, title: s ? collections[s].title : 'More looks', items: looks.filter((l) => l.collection === s) }))
    .filter((g) => g.items.length && (!handle || g.slug === handle));
  const title = handle && groups[0] ? groups[0].title : lookbook.title || 'Lookbook';
  useEffect(() => { document.title = `${title} – KHYAL`; }, [title]);

  if (!groups.length) return <main className="empty"><p>No looks yet</p><Link to="/collections/new-arrivals" className="btn-line">Continue shopping</Link></main>;
  return (
    <main className="lookbook">
      <header className="lookbook__head">
        <h1>{title}</h1>
        {!handle && lookbook.intro && <p>{lookbook.intro}</p>}
        {handle && <Link to="/lookbook" className="link">All looks</Link>}
      </header>
      {groups.map((g) => (
        <section key={g.slug || 'more'} className="lookbook__group">
          {!handle && (g.slug ? <h2><Link to={`/lookbook/${g.slug}`}>{g.title}</Link></h2> : <h2>{g.title}</h2>)}
          <div className="looks">{g.items.map((l) => <Look key={l.id} look={l} />)}</div>
        </section>
      ))}
    </main>
  );
}
