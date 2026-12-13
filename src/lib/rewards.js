const KINDS = ['free_shipping', 'gift'];
const DEFAULT_MIN = 15000; // only until the shop settings have loaded, or before migration 0019

/** The admin's cart levels from shop_settings, cleaned and lowest first. An empty list means no progress bar. */
export function tiers(settings) {
  const list = Array.isArray(settings?.cart_rewards) ? settings.cart_rewards : [{ kind: 'free_shipping', min: settings?.free_shipping_min ?? DEFAULT_MIN }];
  return list.filter((t) => KINDS.includes(t.kind) && Number.isFinite(t.min) && t.min >= 0).sort((a, b) => a.min - b.min);
}

export const rewardName = (t) => (t.kind === 'free_shipping' ? 'free shipping' : `a free ${t.label}`);
export const rewardTitle = (t) => (t.kind === 'free_shipping' ? 'Free shipping' : `Free ${t.label}`);

/** Where a cart stands. Each level takes an equal share of the bar, so labels never crowd each other. */
export function progress(list, subtotal) {
  const done = list.filter((t) => subtotal >= t.min);
  const next = list[done.length] || null;
  const from = done.length ? done[done.length - 1].min : 0;
  const part = next ? Math.max(0, (subtotal - from) / (next.min - from)) : 0;
  return { done, next, away: next ? next.min - subtotal : 0, pct: list.length ? Math.min(100, ((done.length + part) / list.length) * 100) : 0 };
}
