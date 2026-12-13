import { Link } from 'react-router-dom';
import Media from './Media';

/** A look's photo with numbered pins on the products the admin placed. `here` = the product page being viewed (its pin is not a link). */
export default function LookFigure({ look, here }) {
  return (
    <div className="look__img">
      <Media src={look.img} tone="#d8d2c8" alt={look.title} />
      {look.items.map((i, n) => i.x != null && i.y != null && (
        i.product.slug === here
          ? <span key={i.product.id} className="pin is-here" style={{ left: `${i.x}%`, top: `${i.y}%` }} aria-hidden="true">{n + 1}</span>
          : <Link key={i.product.id} to={`/products/${i.product.slug}`} className="pin" data-name={i.product.name} style={{ left: `${i.x}%`, top: `${i.y}%` }} aria-label={i.product.name}>{n + 1}</Link>
      ))}
    </div>
  );
}
