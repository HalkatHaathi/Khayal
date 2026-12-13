import { Minus, Plus } from './Icons';
import { inr } from '../data';
import { useCart } from '../cart';
import { useCatalog } from '../store';
import { progress, rewardName, rewardTitle, tiers } from '../lib/rewards';

const rupees = (n) => inr(n).replace('.00', '');

/** The admin's cart levels (free shipping, free gifts) as one bar with a marker per level. */
export function ShipBar() {
  const { subtotal } = useCart();
  const list = tiers(useCatalog().settings);
  if (!list.length) return null;
  const { done, next, away, pct } = progress(list, subtotal);
  const last = done[done.length - 1];
  const text = !next ? (list.length > 1 ? 'You have unlocked every reward.' : `You have unlocked ${rewardName(list[0])}.`)
    : `${last ? `${rewardTitle(last)} unlocked. ` : ''}You are ${rupees(away)} away from ${rewardName(next)}.`;
  return (
    <div className="ship">
      <p aria-live="polite">{text}</p>
      <div className="ship__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-valuetext={text} aria-label="Cart rewards">
        <i style={{ width: `${pct}%` }} />
        {list.map((t, i) => <span key={`${t.kind}-${t.min}-${i}`} className={`ship__dot ${subtotal >= t.min ? 'is-done' : ''}`} style={{ left: `${((i + 1) / list.length) * 100}%` }} />)}
      </div>
      <ol className="ship__steps" style={{ gridTemplateColumns: `repeat(${list.length}, 1fr)` }}>
        {list.map((t, i) => <li key={`${t.kind}-${t.min}-${i}`}>{rewardTitle(t)} <b>{rupees(t.min)}</b></li>)}
      </ol>
    </div>
  );
}

/** One line per whole-look saving the server applied. */
export function LookSavings() {
  const { lookSavings } = useCart();
  return lookSavings.map((l) => <p key={l.title} className="looksave"><span>{l.title}: whole look, {l.percent}% off</span><b>− {rupees(l.amount)}</b></p>);
}

export function GiftRow() {
  const { gift, setGift } = useCart();
  return (
    <div className="gift">
      <button onClick={() => setGift({ ...gift, on: !gift.on })} aria-expanded={gift.on}>
        <span>Is this a gift?</span>{gift.on ? <Minus size={14} /> : <Plus size={14} />}
      </button>
      {gift.on && (
        <label>
          <span className="sr-only">Gift message</span>
          <textarea rows="3" maxLength="200" placeholder="Add a gift message (optional)" value={gift.note}
            onChange={(e) => setGift({ ...gift, note: e.target.value })} />
        </label>
      )}
    </div>
  );
}

