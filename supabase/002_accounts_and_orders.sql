-- ============================================================
-- TRF Wholesale List — migration 002
-- Buyer accounts, online orders, prices as numbers, real cutoff time.
-- Safe to run more than once. Requires 001.
-- ============================================================

-- ---------- Prices as numbers ----------
alter table public.wholesale_items
  add column if not exists price_num numeric(10,2);

-- First number found in the old text price: "$22.50/box" -> 22.50, "10.00/bag" -> 10.00
update public.wholesale_items
   set price_num = substring(price from '[0-9]+(?:\.[0-9]+)?')::numeric
 where price_num is null and price ~ '[0-9]';

-- Units: "ea" -> "each", trim blanks
update public.wholesale_items set unit = 'each' where lower(trim(unit)) in ('ea', 'ea.');
update public.wholesale_items set unit = nullif(trim(unit), '') where unit is not null;

alter table public.wholesale_week_items
  add column if not exists price_override_num numeric(10,2);

update public.wholesale_week_items
   set price_override_num = substring(price_override from '[0-9]+(?:\.[0-9]+)?')::numeric
 where price_override_num is null and price_override ~ '[0-9]';

-- ---------- Real cutoff time per week ----------
-- week_of is the Monday of delivery week; delivery Tuesday;
-- default cutoff = the Sunday before, 12:00 noon Central.
alter table public.wholesale_weeks
  add column if not exists cutoff_at timestamptz;

update public.wholesale_weeks
   set cutoff_at = ((week_of - 1)::timestamp + time '12:00') at time zone 'America/Chicago'
 where cutoff_at is null;

alter table public.wholesale_weeks alter column cutoff set default 'Sunday noon';

-- start_week: same as 001, plus cutoff_at and numeric overrides
create or replace function public.start_week(p_week_of date, p_cutoff text default null)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
  v_prev public.wholesale_weeks%rowtype;
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;

  select id into v_id from public.wholesale_weeks where week_of = p_week_of;
  if v_id is not null then
    return v_id;
  end if;

  select * into v_prev from public.wholesale_weeks
   where week_of < p_week_of
   order by week_of desc limit 1;

  insert into public.wholesale_weeks (week_of, cutoff, cutoff_at, copied_from)
  values (p_week_of,
          'Sunday noon',
          ((p_week_of - 1)::timestamp + time '12:00') at time zone 'America/Chicago',
          v_prev.id)
  returning id into v_id;

  if v_prev.id is not null then
    insert into public.wholesale_week_items (week_id, item_id, checked, price_override, price_override_num, note)
    select v_id, wi.item_id, wi.checked, wi.price_override, wi.price_override_num, wi.note
      from public.wholesale_week_items wi
      join public.wholesale_items i on i.id = wi.item_id and i.active
     where wi.week_id = v_prev.id;
  end if;

  return v_id;
end $$;

-- ---------- Buyer accounts ----------
create table if not exists public.wholesale_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text,
  email text,
  phone text,
  delivery_day text not null default 'Tuesday',
  -- private code in each buyer's order link; long and random so it can't be guessed
  order_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);

-- ---------- Orders ----------
create table if not exists public.wholesale_orders (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.wholesale_weeks(id) on delete cascade,
  account_id uuid not null references public.wholesale_accounts(id) on delete restrict,
  note text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (week_id, account_id)
);

create table if not exists public.wholesale_order_lines (
  order_id uuid not null references public.wholesale_orders(id) on delete cascade,
  item_id text not null references public.wholesale_items(id) on delete restrict,
  qty numeric(10,2) not null check (qty > 0),
  price_each numeric(10,2),            -- price at the time of ordering
  primary key (order_id, item_id)
);

-- ---------- Locked to admin; buyers go only through the two functions below ----------
alter table public.wholesale_accounts enable row level security;
alter table public.wholesale_orders enable row level security;
alter table public.wholesale_order_lines enable row level security;

drop policy if exists "admin all accounts" on public.wholesale_accounts;
create policy "admin all accounts" on public.wholesale_accounts
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin all orders" on public.wholesale_orders;
create policy "admin all orders" on public.wholesale_orders
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin all order lines" on public.wholesale_order_lines;
create policy "admin all order lines" on public.wholesale_order_lines
  for all using (public.is_admin()) with check (public.is_admin());

-- ---------- Buyer: load the order form for an order code ----------
-- Returns the open week (sent, cutoff not passed), its available items and
-- this account's current order. If nothing is open, returns the latest sent
-- week read-only so the buyer can still see what they ordered.
create or replace function public.get_order_form(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_acct public.wholesale_accounts%rowtype;
  v_week public.wholesale_weeks%rowtype;
  v_open boolean := false;
  v_order public.wholesale_orders%rowtype;
begin
  select * into v_acct from public.wholesale_accounts
   where order_code = p_code and active;
  if v_acct.id is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  select * into v_week from public.wholesale_weeks
   where status = 'sent' and cutoff_at > now()
   order by week_of asc limit 1;
  if v_week.id is not null then
    v_open := true;
  else
    select * into v_week from public.wholesale_weeks
     where status = 'sent' order by week_of desc limit 1;
  end if;

  if v_week.id is null then
    return jsonb_build_object('account', jsonb_build_object('name', v_acct.name), 'week', null);
  end if;

  select * into v_order from public.wholesale_orders
   where week_id = v_week.id and account_id = v_acct.id;

  return jsonb_build_object(
    'account', jsonb_build_object('name', v_acct.name, 'delivery_day', v_acct.delivery_day),
    'week', jsonb_build_object('week_of', v_week.week_of, 'cutoff_at', v_week.cutoff_at, 'open', v_open),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'cat', i.cat, 'name', i.name, 'unit', i.unit,
               'price', coalesce(wi.price_override_num, i.price_num),
               'note', wi.note)
             order by i.cat, i.name)
        from public.wholesale_week_items wi
        join public.wholesale_items i on i.id = wi.item_id
       where wi.week_id = v_week.id and wi.checked and i.active
    ), '[]'::jsonb),
    'order', case when v_order.id is null then null else jsonb_build_object(
      'note', v_order.note,
      'submitted_at', v_order.submitted_at,
      'updated_at', v_order.updated_at,
      'lines', coalesce((
        select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'qty', l.qty, 'price_each', l.price_each))
          from public.wholesale_order_lines l where l.order_id = v_order.id
      ), '[]'::jsonb)
    ) end
  );
end $$;

-- ---------- Buyer: submit or change an order (until the cutoff) ----------
-- p_lines: [{"item_id": "...", "qty": 2}, ...]. Empty list = cancel the order.
create or replace function public.submit_order(p_code text, p_lines jsonb, p_note text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_acct public.wholesale_accounts%rowtype;
  v_week public.wholesale_weeks%rowtype;
  v_order_id uuid;
  v_line jsonb;
  v_qty numeric;
  v_price numeric;
  v_count int := 0;
begin
  select * into v_acct from public.wholesale_accounts
   where order_code = p_code and active;
  if v_acct.id is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  select * into v_week from public.wholesale_weeks
   where status = 'sent' and cutoff_at > now()
   order by week_of asc limit 1;
  if v_week.id is null then
    return jsonb_build_object('error', 'closed');
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 200 then
    return jsonb_build_object('error', 'bad_input');
  end if;

  insert into public.wholesale_orders (week_id, account_id, note)
  values (v_week.id, v_acct.id, left(p_note, 1000))
  on conflict (week_id, account_id)
  do update set note = excluded.note, updated_at = now()
  returning id into v_order_id;

  delete from public.wholesale_order_lines where order_id = v_order_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    begin
      v_qty := (v_line->>'qty')::numeric;
    exception when others then
      continue;
    end;
    if v_qty is null or v_qty <= 0 or v_qty > 999 then continue; end if;

    -- only items on this week's list, at this week's price
    select coalesce(wi.price_override_num, i.price_num) into v_price
      from public.wholesale_week_items wi
      join public.wholesale_items i on i.id = wi.item_id
     where wi.week_id = v_week.id and wi.checked and i.active
       and wi.item_id = v_line->>'item_id';
    if not found then continue; end if;

    insert into public.wholesale_order_lines (order_id, item_id, qty, price_each)
    values (v_order_id, v_line->>'item_id', v_qty, v_price)
    on conflict (order_id, item_id) do update set qty = excluded.qty, price_each = excluded.price_each;
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    delete from public.wholesale_orders where id = v_order_id;
    return jsonb_build_object('ok', true, 'cancelled', true);
  end if;

  return jsonb_build_object('ok', true, 'lines', v_count, 'cutoff_at', v_week.cutoff_at);
end $$;

revoke all on function public.get_order_form(text) from public;
revoke all on function public.submit_order(text, jsonb, text) from public;
grant execute on function public.get_order_form(text) to anon, authenticated;
grant execute on function public.submit_order(text, jsonb, text) to anon, authenticated;

-- ---------- Check: prices that need a look ----------
select name, price as old_text, unit, price_num
  from public.wholesale_items
 where active and (price_num is null or unit is null or price !~ '^\$'
       or (unit is not null and price ~ '/' and price !~* ('/' || unit || '$')))
 order by cat, name;
