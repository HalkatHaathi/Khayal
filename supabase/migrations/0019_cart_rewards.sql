-- Cart progress levels (set by the admin: free shipping and/or free gifts at chosen amounts) and an optional "buy the whole look" discount.
-- Replaces quote_cart (the 0014 version plus these two rules). Safe to re-run. Needs 0014 and 0015.

-- levels: [{"kind": "free_shipping" | "gift", "min": 1500, "label": "Cotton dupatta"}]
alter table public.shop_settings add column if not exists cart_rewards jsonb check (jsonb_typeof(cart_rewards) = 'array' and jsonb_array_length(cart_rewards) <= 6);
update public.shop_settings set cart_rewards = jsonb_build_array(jsonb_build_object('kind', 'free_shipping', 'min', free_shipping_min, 'label', 'Free shipping')) where cart_rewards is null;
alter table public.shop_settings alter column cart_rewards set default '[]'::jsonb, alter column cart_rewards set not null;

alter table public.looks add column if not exists bundle_percent integer not null default 0 check (bundle_percent between 0 and 50);

-- the gifts an order earned, frozen when it is placed, so editing the levels later never changes what has to be packed
alter table public.orders add column if not exists gifts text[] not null default '{}';
create or replace function public.stamp_order_gifts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.gifts := coalesce((
    select array_agg(t->>'label' order by (t->>'min')::integer)
    from public.shop_settings s, jsonb_array_elements(s.cart_rewards) t
    where t->>'kind' = 'gift' and (t->>'min')::integer <= new.subtotal), '{}');
  return new;
end $$;
drop trigger if exists orders_gifts on public.orders;
create trigger orders_gifts before insert on public.orders for each row execute function public.stamp_order_gifts();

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
