-- Lookbook: styled photos ("looks"), each tagged with the products worn in it. Grouped by collection on /lookbook,
-- and shown on each tagged product's page as "Complete the look". Safe to re-run. Needs 0001 and 0004 (is_admin).

create table if not exists public.looks (
  id              uuid primary key default gen_random_uuid(),
  collection_slug text references public.collections(slug) on delete set null,  -- null = listed under "More looks"
  title           text not null check (length(title) between 1 and 100),
  caption         text check (length(caption) <= 300),
  image_url       text not null,
  size            text not null default 'half' check (size in ('half', 'full')),  -- 'full' spans the whole row on /lookbook
  show_on_product boolean not null default true,                                   -- also appear on the tagged products' pages
  is_active       boolean not null default true,
  sort            integer not null default 0,
  created_at      timestamptz not null default now()
);
create table if not exists public.look_products (
  look_id    uuid not null references public.looks(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  position   integer not null default 0,
  x          numeric(5,2) check (x between 0 and 100),   -- optional pin on the photo, % from the left
  y          numeric(5,2) check (y between 0 and 100),   -- % from the top
  primary key (look_id, product_id)
);

alter table public.looks         enable row level security;
alter table public.look_products enable row level security;
drop policy if exists "looks read"      on public.looks;
drop policy if exists "looks write"     on public.looks;
drop policy if exists "look items read" on public.look_products;
drop policy if exists "look items write" on public.look_products;
create policy "looks read"       on public.looks for select using (is_active or public.is_admin());
create policy "looks write"      on public.looks for all using (public.is_admin()) with check (public.is_admin());
create policy "look items read"  on public.look_products for select using (exists (select 1 from public.looks l where l.id = look_id and (l.is_active or public.is_admin())));
create policy "look items write" on public.look_products for all using (public.is_admin()) with check (public.is_admin());
