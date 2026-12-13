import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Media from './Media';
import { useCart } from '../cart';
import { useCatalog } from '../store';
import { suggest } from '../lib/crosssell';
import { inr } from '../data';

/** One suggested piece: pick a size and add it without leaving the cart. */
function Pick({ p, onNavigate }) {
  const { add } = useCart();
  const [size, setSize] = useState(p.sizes.length === 1 ? p.sizes[0] : '');
  const [ask, setAsk] = useState(false);
  const select = useRef(null);
  const kurta = p.type === 'Kurtas';
  const put = () => {
    if (!size) { setAsk(true); select.current.focus(); return; }
    add({
      key: [p.slug, 'Without Pants', size, false].join('|'), // same shape as the product page, so the lines merge
      slug: p.slug, name: p.name, price: p.price, tone: p.tone, kind: p.kind, img: p.img, qty: 1, max: p.stock[size],
      opts: [...(kurta ? [['Set', 'Without Pants']] : []), [kurta ? 'Kurta Size' : p.type === 'Pants' ? 'Waist' : 'Size', size]],
    });
  };
  return (
    <li className="sugg__item">
      <Link to={`/products/${p.slug}`} onClick={onNavigate} className="sugg__img" tabIndex={-1} aria-hidden="true"><Media src={p.img} tone={p.tone} kind={p.kind} alt="" /></Link>
      <div className="sugg__info">
        <Link to={`/products/${p.slug}`} onClick={onNavigate} className="sugg__name">{p.name}</Link>
        <p className="sugg__price">{inr(p.price)}</p>
        <div className="sugg__add">
          <select ref={select} value={size} onChange={(e) => { setSize(e.target.value); setAsk(false); }} aria-label={`Size for ${p.name}`} aria-invalid={ask || undefined}>
            <option value="" disabled>Size</option>
            {p.sizes.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="button" onClick={put} aria-label={`Add ${p.name} to cart`}>Add</button>
        </div>
        {ask && <p className="sugg__ask" role="alert">Choose a size first.</p>}
      </div>
    </li>
  );
}

/** "Complete the look" first, then "You may also like". Renders nothing when there is nothing to offer. */
export default function CartSuggestions({ onNavigate, className = '' }) {
  const { items } = useCart();
  const { looks, catalog } = useCatalog();
  const { look, more } = suggest(looks, catalog, items.map((i) => i.slug));
  if (!items.length || (!look && !more.length)) return null;
  return (
    <div className={`sugg ${className}`}>
      {look && (
        <section aria-label="Complete the look">
          <h3 className="sugg__title">Complete the look</h3>
          <p className="sugg__note">{look.title}{look.percent > 0 && `. Add ${look.items.length === 1 ? 'this piece' : 'these pieces'} and save ${look.percent}% on the whole look.`}</p>
          <ul>{look.items.map((p) => <Pick key={p.slug} p={p} onNavigate={onNavigate} />)}</ul>
        </section>
      )}
      {more.length > 0 && (
        <section aria-label="You may also like">
          <h3 className="sugg__title">You may also like</h3>
          <ul>{more.map((p) => <Pick key={p.slug} p={p} onNavigate={onNavigate} />)}</ul>
        </section>
      )}
    </div>
  );
}
