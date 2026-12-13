-- Early access for drops. A drop's products stay hidden until public_at. From early_at, people on the early-access list can see and buy them
-- with their personal code (good for 2 orders). Replaces quote_cart (0019 version) and create_order (0014 version) to enforce this.
-- Safe to re-run. Needs 0019.

create table if not exists public.drops (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  title      text not null check (length(title) between 1 and 100),
  teaser     text check (length(teaser) <= 600),
  cover_url  text,
  early_at   timestamptz not null,
  public_at  timestamptz not null,
  is_active  boolean not null default false,
  created_at timestamptz not null default now(),
  check (public_at > early_at)
);
create table if not exists public.drop_signups (
  id               uuid primary key default gen_random_uuid(),
  drop_id          uuid not null references public.drops(id) on delete cascade,
  name             text check (length(name) <= 100),
  email            text not null check (length(email) <= 254),
  phone            text not null check (phone ~ '^[6-9][0-9]{9}$'),
  code             text not null unique,
  source           text check (length(source) <= 40),
  consent_text     text not null,
  consent_at       timestamptz not null default now(),
  emailed_at       timestamptz,
  whatsapp_sent_at timestamptz
);
create unique index if not exists drop_signups_phone on public.drop_signups (drop_id, phone);
create unique index if not exists drop_signups_email on public.drop_signups (drop_id, lower(email));

-- deleting a drop that still holds products is refused: it would publish them all at once
alter table public.products add column if not exists drop_id uuid references public.drops(id) on delete restrict;
alter table public.orders add column if not exists access_codes text[] not null default '{}';

alter table public.drops        enable row level security;
alter table public.drop_signups enable row level security;
drop policy if exists "drops read"  on public.drops;
drop policy if exists "drops write" on public.drops;
drop policy if exists "signups admin" on public.drop_signups;
create policy "drops read"  on public.drops for select using (is_active or public.is_admin());
create policy "drops write" on public.drops for all using (public.is_admin()) with check (public.is_admin());
create policy "signups admin" on public.drop_signups for all using (public.is_admin()) with check (public.is_admin()); -- visitors never read this list

-- not yet public. Runs as owner so a switched-off (draft) drop still hides its products.
create or replace function public.drop_locked(p_drop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.drops where id = p_drop and public_at > now());
$$;
grant execute on function public.drop_locked(uuid) to anon, authenticated;

-- 'ok' | 'locked' (no such code for this drop, or early access has not started) | 'used_up'
create or replace function public.drop_code_state(p_drop uuid, p_code text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := upper(trim(coalesce(p_code, '')));
begin
  if not exists (
    select 1 from public.drop_signups g join public.drops d on d.id = g.drop_id
    where d.id = p_drop and d.is_active and d.early_at <= now() and g.code = v
  ) then return 'locked'; end if;
  if (select count(*) from public.orders where v = any(access_codes) and status in ('pending', 'confirmed', 'paid', 'shipped', 'delivered')) >= 2 then
    return 'used_up';
  end if;
  return 'ok';
end $$;
revoke all on function public.drop_code_state(uuid, text) from public, anon, authenticated;

drop policy if exists "catalogue read" on public.products;
drop policy if exists "sizes read"     on public.product_sizes;
drop policy if exists "images read"    on public.product_images;
create policy "catalogue read" on public.products for select using (is_active and not public.drop_locked(drop_id));
create policy "sizes read"  on public.product_sizes  for select using (exists (select 1 from public.products p where p.id = product_id and p.is_active and not public.drop_locked(p.drop_id)));
create policy "images read" on public.product_images for select using (exists (select 1 from public.products p where p.id = product_id and p.is_active and not public.drop_locked(p.drop_id)));

-- joining the early-access list. It answers the same way for a new and a repeat sign-up, and never returns the code: codes only travel to the email or phone given.
create or replace function public.drop_signup(p_slug text, p_name text, p_email text, p_phone text, p_consent boolean, p_source text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  d       public.drops;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_phone text := regexp_replace(regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g'), '^(\+91|91(?=[0-9]{10}$)|0)', '');
begin
  select * into d from public.drops where slug = p_slug and is_active and public_at > now();
  if not found then raise exception 'drop_closed'; end if;
  if p_consent is not true then raise exception 'consent_required'; end if;
  if v_email !~ '^\S+@\S+\.\S+$' or length(v_email) > 254 then raise exception 'invalid_email'; end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'invalid_phone'; end if;
  -- crude flood guard; there is no per-visitor rate limit
  if (select count(*) from public.drop_signups where drop_id = d.id and consent_at > now() - interval '1 hour') >= 300 then raise exception 'busy'; end if;
  insert into public.drop_signups (drop_id, name, email, phone, code, source, consent_text)
  values (d.id, nullif(left(trim(coalesce(p_name, '')), 100), ''), v_email, v_phone,
          upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), nullif(left(trim(coalesce(p_source, '')), 40), ''),
          'Send me my early access code and updates about this drop on WhatsApp and email.')
  on conflict do nothing;
  return 'ok';
end $$;
grant execute on function public.drop_signup(text, text, text, text, boolean, text) to anon, authenticated;

-- a code holder's view of the hidden products, in the same shape the storefront reads the catalogue in
create or replace function public.drop_unlock(p_slug text, p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d public.drops; v text;
begin
  select * into d from public.drops where slug = p_slug and is_active;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if d.public_at <= now() then return jsonb_build_object('status', 'open'); end if;
  if d.early_at > now() then return jsonb_build_object('status', 'too_early'); end if;
  v := public.drop_code_state(d.id, p_code);
  if v <> 'ok' then return jsonb_build_object('status', case when v = 'locked' then 'invalid' else v end); end if;
  return jsonb_build_object('status', 'ok', 'products', coalesce((
    select jsonb_agg(to_jsonb(p) || jsonb_build_object(
      'product_sizes', coalesce((select jsonb_agg(jsonb_build_object('size', z.size, 'stock', z.stock)) from public.product_sizes z where z.product_id = p.id), '[]'::jsonb),
      'product_images', coalesce((select jsonb_agg(jsonb_build_object('url', i.url, 'position', i.position)) from public.product_images i where i.product_id = p.id), '[]'::jsonb)))
    from public.products p where p.drop_id = d.id and p.is_active), '[]'::jsonb));
end $$;
grant execute on function public.drop_unlock(text, text) to anon, authenticated;

-- ---------- checkout ----------
create or replace function public.quote_cart(p_items jsonb, p_coupon text default null, p_payment text default 'prepaid')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s          public.shop_settings;
  c          public.coupons;
  af         public.affiliates;
  prod       public.products;
  it         jsonb;
  items      jsonb := coalesce(p_items, '[]'::jsonb);
  lines      jsonb := '[]'::jsonb;
  issues     jsonb := '[]'::jsonb;
  coupon_out jsonb := null;
  v_code     text;
  qty        integer;
  stk        integer;
  unit       integer;
  sub        integer := 0;
  disc       integer := 0;
  ship       integer := 0;
  cod        integer := 0;
  v_ship_min integer;
  lk         record;
  used       text[] := '{}';
  looks_out  jsonb := '[]'::jsonb;
  look_disc  integer := 0;
  amount     integer;
  v_state    text;
begin
  select * into s from public.shop_settings limit 1;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 50 then
    raise exception 'invalid cart';
  end if;

  for it in select value from jsonb_array_elements(items) loop
    qty := greatest(1, least(coalesce((it->>'qty')::integer, 1), s.max_qty_per_line));

    select * into prod from public.products where slug = it->>'slug' and is_active;
    if not found then
      issues := issues || jsonb_build_object('slug', it->>'slug', 'size', it->>'size', 'code', 'unavailable');
      continue;
    end if;

    -- a piece in an unreleased drop sells only to someone holding a valid early-access code (this function bypasses row security, so it must check)
    if public.drop_locked(prod.drop_id) then
      v_state := public.drop_code_state(prod.drop_id, it->>'access');
      if v_state <> 'ok' then
        issues := issues || jsonb_build_object('slug', prod.slug, 'size', it->>'size', 'code', v_state);
        continue;
      end if;
    end if;

    select stock into stk from public.product_sizes where product_id = prod.id and size = it->>'size';
    stk := coalesce(stk, 0);

    unit := prod.price;
    if prod.type = 'Kurtas' and it->>'set' = 'With Pants' then
      unit := unit + coalesce(prod.pants_addon, 0);
    end if;

    if stk < qty then
      issues := issues || jsonb_build_object(
        'slug', prod.slug, 'size', it->>'size',
        'code', case when stk = 0 then 'sold_out' else 'low_stock' end, 'available', stk);
    end if;

    lines := lines || jsonb_build_object(
      'slug', prod.slug, 'name', prod.name, 'size', it->>'size', 'set', it->>'set', 'pants', it->>'pants',
      'qty', qty, 'unit_price', unit, 'line_total', unit * qty, 'available', stk);
    sub := sub + unit * qty;
  end loop;

  -- whole-look saving: every product tagged in a look is in the cart. One unit of each is discounted, and a product counts towards one look only (best saving first).
  for lk in
    select l.id, l.title, l.bundle_percent as pct, array_agg(p.slug) as slugs
    from public.looks l join public.look_products lp on lp.look_id = l.id join public.products p on p.id = lp.product_id
    where l.is_active and l.bundle_percent > 0
    group by l.id having count(*) >= 2
    order by l.bundle_percent * sum(p.price) desc, l.id
  loop
    continue when lk.slugs && used;
    continue when exists (select 1 from unnest(lk.slugs) w(slug) where not exists (select 1 from jsonb_array_elements(lines) x where x->>'slug' = w.slug));
    select coalesce(sum(u.price * lk.pct / 100), 0)::integer into amount from (
      select min((x->>'unit_price')::integer) as price from jsonb_array_elements(lines) x where x->>'slug' = any(lk.slugs) group by x->>'slug') u;
    used := used || lk.slugs;
    look_disc := look_disc + amount;
    looks_out := looks_out || jsonb_build_object('title', lk.title, 'percent', lk.pct, 'amount', amount);
  end loop;

  if p_coupon is not null and length(trim(p_coupon)) > 0 then
    v_code := upper(trim(p_coupon));
    select * into c from public.coupons where coupons.code = v_code;
    if found then
      if not c.active or (c.expires_at is not null and c.expires_at < now()) then
        coupon_out := jsonb_build_object('code', v_code, 'ok', false, 'message', 'This code is not valid.');
      elsif sub < c.min_subtotal then
        coupon_out := jsonb_build_object('code', v_code, 'ok', false, 'message', 'Spend Rs. ' || c.min_subtotal || ' or more to use this code.');
      elsif c.first_order_only and auth.uid() is not null and exists (
        select 1 from public.orders o where o.user_id = auth.uid() and o.status in ('paid','shipped','delivered')
      ) then
        coupon_out := jsonb_build_object('code', v_code, 'ok', false, 'message', 'This code is for first orders only.');
      else
        disc := (sub * c.percent) / 100;  -- integer division rounds down, in the customer's favour
        coupon_out := jsonb_build_object(
          'code', v_code, 'ok', true, 'percent', c.percent, 'message', v_code || ' applied',
          -- guests cannot be checked here; B4 re-checks by phone/email when the order is created
          'recheck', c.first_order_only and auth.uid() is null);
      end if;
    else
      select * into af from public.affiliates a
      where a.code = v_code and a.status = 'active' and a.buyer_percent > 0 and a.user_id is distinct from auth.uid();
      if found then
        disc := (sub * af.buyer_percent) / 100;
        coupon_out := jsonb_build_object('code', v_code, 'ok', true, 'percent', af.buyer_percent, 'message', v_code || ' applied', 'recheck', false, 'affiliate', true);
      else
        coupon_out := jsonb_build_object('code', v_code, 'ok', false, 'message', 'This code is not valid.');
      end if;
    end if;
  end if;

  -- a code and a look saving do not stack: the bigger one applies. The code stays "ok" so an affiliate still gets credit.
  if look_disc > disc then
    disc := look_disc;
    if coalesce((coupon_out->>'ok')::boolean, false) then
      coupon_out := coupon_out || jsonb_build_object('recheck', false, 'applied', false, 'message', 'Your look saving is bigger, so it was applied instead of ' || (coupon_out->>'code'));
    end if;
  else
    looks_out := '[]'::jsonb;
  end if;

  select min((t->>'min')::integer) into v_ship_min from jsonb_array_elements(s.cart_rewards) t where t->>'kind' = 'free_shipping';
  if sub > 0 and (v_ship_min is null or sub < v_ship_min) then ship := s.shipping_fee; end if;

  if p_payment = 'cod' then
    if s.cod_enabled then
      cod := s.cod_fee;
    else
      issues := issues || jsonb_build_object('code', 'cod_unavailable');
    end if;
  elsif p_payment is not null and p_payment <> 'prepaid' then
    raise exception 'invalid payment method';
  end if;

  return jsonb_build_object(
    'lines', lines, 'issues', issues, 'subtotal', sub, 'discount', disc, 'shipping', ship, 'cod_fee', cod,
    'total', sub - disc + ship + cod, 'coupon', coupon_out,
    'cod', jsonb_build_object('enabled', s.cod_enabled, 'fee', s.cod_fee),
    'free_shipping_min', v_ship_min, 'looks', looks_out);
end $$;
revoke all on function public.quote_cart(jsonb, text, text) from public;
grant execute on function public.quote_cart(jsonb, text, text) to anon, authenticated;

create or replace function public.create_order(
  p_items jsonb, p_coupon text, p_payment text, p_contact jsonb, p_address jsonb,
  p_gift boolean default false, p_gift_note text default null, p_ref text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s       public.shop_settings;
  q       jsonb;
  agg     record;
  ord     public.orders;
  af      public.affiliates;
  v_phone text := regexp_replace(coalesce(p_contact->>'phone', ''), '\s', '', 'g');
  v_name  text := trim(coalesce(p_contact->>'name', ''));
  v_email text := nullif(trim(coalesce(p_contact->>'email', '')), '');
  recent  integer;
  v_aff   uuid;
  v_comm  integer := 0;
  by_code boolean;
  v_codes text[];
begin
  perform public.release_expired_orders();
  select * into s from public.shop_settings limit 1;

  if v_name = '' or length(v_name) > 100 then raise exception 'invalid_contact'; end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'invalid_phone'; end if;
  if v_email is not null and (v_email !~ '^\S+@\S+\.\S+$' or length(v_email) > 254) then raise exception 'invalid_email'; end if;
  if coalesce(trim(p_address->>'line1'), '') = '' or coalesce(trim(p_address->>'city'), '') = ''
     or coalesce(trim(p_address->>'state'), '') = '' or coalesce(p_address->>'pincode', '') !~ '^[1-9][0-9]{5}$' then
    raise exception 'invalid_address';
  end if;
  if p_payment is null or p_payment not in ('prepaid', 'cod') then raise exception 'invalid_payment'; end if;
  if p_payment = 'prepaid' and not s.online_payments_enabled then raise exception 'online_payments_unavailable'; end if;
  if length(coalesce(p_gift_note, '')) > 200 then raise exception 'invalid_gift_note'; end if;

  -- crude abuse guard until phone verification exists: 3 orders per number per day
  select count(*) into recent from public.orders where phone = v_phone and created_at > now() - interval '24 hours';
  if recent >= 3 then raise exception 'too_many_orders'; end if;

  -- hold each early-access code's row so two orders placed at the same moment cannot both take its last use
  perform 1 from public.drop_signups where code in (
    select upper(trim(x->>'access')) from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) x)
  order by id for update;

  q := public.quote_cart(p_items, p_coupon, p_payment);
  if jsonb_array_length(q->'lines') = 0 or jsonb_array_length(q->'issues') > 0 then raise exception 'cart_issues'; end if;

  if nullif(trim(coalesce(p_coupon, '')), '') is not null then
    if not coalesce((q->'coupon'->>'ok')::boolean, false) then raise exception 'coupon_invalid'; end if;
    -- first-order codes for guests: the phone must have no earlier live order
    if coalesce((q->'coupon'->>'recheck')::boolean, false) and exists (
      select 1 from public.orders where phone = v_phone and status in ('pending', 'confirmed', 'paid', 'shipped', 'delivered')
    ) then raise exception 'coupon_not_eligible'; end if;
  end if;

  by_code := coalesce((q->'coupon'->>'affiliate')::boolean, false) and coalesce((q->'coupon'->>'ok')::boolean, false);
  -- the codes this order relies on, worked out before the order exists so it does not count against itself
  v_codes := array(
    select distinct upper(trim(x->>'access')) from jsonb_array_elements(p_items) x join public.products p on p.slug = x->>'slug'
    where public.drop_locked(p.drop_id));

  select * into af from public.affiliates
  where status = 'active' and code = case when by_code then q->'coupon'->>'code' else nullif(upper(trim(coalesce(p_ref, ''))), '') end;
  if af.id is not null then
    if af.user_id = auth.uid() or (v_email is not null and exists (select 1 from auth.users u where u.id = af.user_id and lower(u.email) = lower(v_email))) then
      if by_code then raise exception 'coupon_not_eligible'; end if;   -- cannot use your own code
    else
      v_aff := af.id;
      v_comm := floor(((q->>'subtotal')::integer - (q->>'discount')::integer) * af.rate / 100)::integer;
    end if;
  end if;

  -- reserve stock atomically: the conditional UPDATE locks each row and cannot go below zero
  for agg in
    select p.id as product_id, l->>'size' as size, sum((l->>'qty')::integer)::integer as qty
    from jsonb_array_elements(q->'lines') l join public.products p on p.slug = l->>'slug'
    group by p.id, l->>'size' order by p.id, l->>'size'
  loop
    update public.product_sizes set stock = stock - agg.qty
    where product_id = agg.product_id and size = agg.size and stock >= agg.qty;
    if not found then raise exception 'cart_issues'; end if;
  end loop;

  insert into public.orders (user_id, email, phone, customer_name, status, subtotal, discount, shipping, cod_fee, total,
                             coupon_code, is_gift, gift_note, shipping_address, payment_method, expires_at, affiliate_id, affiliate_commission)
  values (auth.uid(), v_email, v_phone, v_name,
          (case when p_payment = 'cod' then 'confirmed' else 'pending' end)::public.order_status,
          (q->>'subtotal')::integer, (q->>'discount')::integer, (q->>'shipping')::integer, (q->>'cod_fee')::integer, (q->>'total')::integer,
          case when coalesce((q->'coupon'->>'ok')::boolean, false) and not by_code then q->'coupon'->>'code' end,   -- coupon_code is a foreign key to coupons
          coalesce(p_gift, false), nullif(trim(coalesce(p_gift_note, '')), ''),
          jsonb_build_object('name', v_name, 'phone', v_phone, 'line1', trim(p_address->>'line1'), 'line2', nullif(trim(coalesce(p_address->>'line2', '')), ''),
                             'city', trim(p_address->>'city'), 'state', trim(p_address->>'state'), 'pincode', p_address->>'pincode'),
          p_payment, case when p_payment = 'prepaid' then now() + interval '30 minutes' end, v_aff, v_comm)
  returning * into ord;
  update public.orders set access_codes = v_codes where id = ord.id;

  insert into public.order_items (order_id, product_id, name, size, set_name, pants_size, unit_price, qty)
  select ord.id, p.id, l->>'name', l->>'size', nullif(l->>'set', ''), nullif(l->>'pants', ''), (l->>'unit_price')::integer, (l->>'qty')::integer
  from jsonb_array_elements(q->'lines') l join public.products p on p.slug = l->>'slug';

  return jsonb_build_object('id', ord.id, 'number', ord.number, 'status', ord.status, 'total', ord.total, 'payment_method', ord.payment_method);
end $$;
revoke all on function public.create_order(jsonb, text, text, jsonb, jsonb, boolean, text, text) from public;
grant execute on function public.create_order(jsonb, text, text, jsonb, jsonb, boolean, text, text) to anon, authenticated;
