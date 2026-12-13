-- Categories the admin creates once and picks from on every product. products.type keeps the category NAME, so nothing else changes. Safe to re-run. Needs 0001 and 0004 (is_admin).
create table if not exists public.categories (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null unique,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.categories enable row level security;
drop policy if exists "categories read" on public.categories;
drop policy if exists "categories write" on public.categories;
create policy "categories read"  on public.categories for select using (true);
create policy "categories write" on public.categories for all using (public.is_admin()) with check (public.is_admin());

-- every category already in use becomes a row
insert into public.categories (slug, name)
select distinct trim(both '-' from regexp_replace(lower(type), '[^a-z0-9]+', '-', 'g')), type from public.products where type <> ''
on conflict do nothing;
