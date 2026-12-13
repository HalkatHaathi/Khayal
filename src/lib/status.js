export const STATUSES = [['', 'No tag'], ['new', 'New'], ['selling-fast', 'Selling fast'], ['last-few', 'Last few'], ['restocked', 'Back in stock'], ['limited', 'Limited batch'], ['back-soon', 'Back soon']];
const LAST_FEW = 5; // "Last few" only shows while this few pieces (all sizes together) really remain

/** The tag text for a product, or '' when none applies. A tag that would be untrue right now is not shown: "Last few" needs real low stock, "Back soon" needs a sold-out piece. */
export function statusLabel(p) {
  const total = Object.values(p.stock || {}).reduce((a, n) => a + n, 0);
  if (p.status === 'last-few' && !(total > 0 && total <= LAST_FEW)) return '';
  if (p.status === 'back-soon' && total > 0) return '';
  return STATUSES.find(([k]) => k === p.status && k)?.[1] || '';
}
