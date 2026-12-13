-- First-visit "spin the wheel". The admin defines the slices; the draw happens here, never in the browser.
-- A visitor spins (wheel_spin), then must give an email to see the prize (wheel_claim). One prize per email.
-- Safe to re-run. Needs 0001 (coupons) and 0004 (is_admin). Page text/on-off switch live in site_content key 'wheel' (written by the admin).

create table if not exists public.wheel_segments (
  id       uuid primary key default gen_random_uuid(),
  position integer not null default 0,
  label    text not null check (length(label) between 1 and 40),
  kind     text not null default 'coupon' check (kind in ('coupon', 'gift')),   -- coupon: reveals a discount code; gift: shows a note, fulfilled by hand
  code     text references public.coupons(code) on update cascade on delete set null,
  note     text check (length(note) <= 200),
  weight   integer not null default 10 check (weight between 0 and 1000),        -- relative chance; 0 = shown but never won
  active   boolean not null default true
);
create table if not exists public.wheel_spins (
  id         uuid primary key default gen_random_uuid(),
  segment_id uuid references public.wheel_segments(id) on delete set null,
  label      text not null,                  -- what was won, kept even if the slice is later edited
  email      text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz
);
create unique index if not exists wheel_spins_email on public.wheel_spins (lower(email)) where email is not null;

alter table public.wheel_segments enable row level security;
alter table public.wheel_spins    enable row level security;
drop policy if exists "admin all"  on public.wheel_segments;
drop policy if exists "admin read" on public.wheel_spins;
create policy "admin all"  on public.wheel_segments for all using (public.is_admin()) with check (public.is_admin());
create policy "admin read" on public.wheel_spins for select using (public.is_admin());
-- visitors never read these tables: coupon codes stay hidden until a prize is claimed

create or replace function public.wheel_config() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label) order by position), '[]'::jsonb) from public.wheel_segments where active;
$$;

create or replace function public.wheel_spin() returns jsonb
language plpgsql security definer set search_path = public as $$
declare total integer; r numeric; acc integer := 0; s public.wheel_segments; sp uuid;
begin
  select coalesce(sum(weight), 0) into total from public.wheel_segments where active;
  if total <= 0 then raise exception 'wheel_empty'; end if;
  r := random() * total;
  for s in select * from public.wheel_segments where active and weight > 0 order by position loop
    acc := acc + s.weight;
    if r < acc then exit; end if;
  end loop;
  insert into public.wheel_spins (segment_id, label) values (s.id, s.label) returning id into sp;
  return jsonb_build_object('spin_id', sp, 'segment_id', s.id);
end $$;

create or replace function public.wheel_claim(p_spin uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(p_email, ''))); sp public.wheel_spins; s public.wheel_segments;
begin
  if e !~ '^\S+@\S+\.\S+$' or length(e) > 254 then raise exception 'invalid_email'; end if;
  select * into sp from public.wheel_spins where id = p_spin for update;
  if not found or sp.email is not null then raise exception 'invalid_spin'; end if;
  if exists (select 1 from public.wheel_spins where lower(email) = e) then raise exception 'already_claimed'; end if;
  update public.wheel_spins set email = e, claimed_at = now() where id = p_spin;
  select * into s from public.wheel_segments where id = sp.segment_id;
  return jsonb_build_object('label', sp.label, 'kind', coalesce(s.kind, 'gift'), 'code', s.code, 'note', s.note);
end $$;

grant execute on function public.wheel_config() to anon, authenticated;
grant execute on function public.wheel_spin() to anon, authenticated;
grant execute on function public.wheel_claim(uuid, text) to anon, authenticated;
