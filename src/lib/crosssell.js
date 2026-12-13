/** What to offer next to the cart: the nearest unfinished look (its missing pieces), then other in-stock pieces of the same kinds. */
export function suggest(looks, catalog, cartSlugs, max = 4) {
  const has = new Set(cartSlugs);
  const open = looks
    .map((l) => ({ l, missing: l.items.map((i) => i.product).filter((p) => !has.has(p.slug)) }))
    // a look is only offered if the shopper already has part of it and every missing piece can be bought
    .filter(({ l, missing }) => missing.length && missing.length < l.items.length && missing.every((p) => p.inStock))
    .sort((a, b) => b.l.percent - a.l.percent || a.missing.length - b.missing.length)[0];
  const look = open ? { title: open.l.title, percent: open.l.items.length >= 2 ? open.l.percent : 0, items: open.missing } : null;
  const taken = new Set([...has, ...(look?.items.map((p) => p.slug) || [])]);
  const types = new Set(catalog.filter((p) => has.has(p.slug)).map((p) => p.type));
  const free = catalog.filter((p) => p.inStock && !taken.has(p.slug));
  const more = [...free.filter((p) => types.has(p.type)), ...free.filter((p) => !types.has(p.type))].slice(0, max);
  return { look, more };
}
