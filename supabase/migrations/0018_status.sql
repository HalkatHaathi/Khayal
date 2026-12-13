-- A status tag per product, shown on the product card and page. Empty = no tag. Safe to re-run.
alter table public.products add column if not exists status text not null default '' check (status in ('', 'new', 'selling-fast', 'last-few', 'restocked', 'limited', 'back-soon'));
