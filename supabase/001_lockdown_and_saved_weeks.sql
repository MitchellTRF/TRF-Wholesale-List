-- ============================================================
-- TRF Wholesale List — migration 001
-- Lock the item list behind a login, and save each week's list.
--
-- BEFORE RUNNING:
--   1. Supabase dashboard > Authentication > Users > "Add user" >
--      "Create new user". Use your email + a password, tick
--      "Auto Confirm User".
--   2. Authentication > Sign In / Providers > turn OFF
--      "Allow new users to sign up".
--   3. Replace YOUR_EMAIL_HERE below (one place) with that email.
--   4. Paste this whole file into SQL Editor > New query > Run.
--
-- Safe to run more than once.
-- NOTE: once this runs, the CURRENT live app (no login) will show an
-- empty list until the new version is deployed. Fine in the off-season.
-- ============================================================

-- ---------- Who counts as an admin ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

insert into public.admins (user_id)
select id from auth.users where email = 'YOUR_EMAIL_HERE'
on conflict do nothing;

-- Helper the policies use. security definer so it can read admins
-- even though admins itself is locked down.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

alter table public.admins enable row level security;
drop policy if exists "admins read self" on public.admins;
create policy "admins read self" on public.admins
  for select using (user_id = auth.uid());

-- ---------- Item list: archive instead of delete ----------
alter table public.wholesale_items
  add column if not exists active boolean not null default true;

alter table public.wholesale_items enable row level security;

-- Remove any old wide-open policies, whatever they were named.
do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'wholesale_items'
  loop
    execute format('drop policy %I on public.wholesale_items', p.policyname);
  end loop;
end $$;

create policy "admin all items" on public.wholesale_items
  for all using (public.is_admin()) with check (public.is_admin());

-- ---------- Saved weekly lists ----------
create table if not exists public.wholesale_weeks (
  id uuid primary key default gen_random_uuid(),
  week_of date not null unique,          -- delivery week (the Monday shown in the app)
  cutoff text not null default 'Thursday noon',
  status text not null default 'draft' check (status in ('draft','sent')),
  copied_from uuid references public.wholesale_weeks(id) on delete set null,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wholesale_week_items (
  week_id uuid not null references public.wholesale_weeks(id) on delete cascade,
  item_id text not null references public.wholesale_items(id) on delete cascade,
  checked boolean not null default false,
  price_override text,                   -- blank = use the master price
  note text,
  updated_at timestamptz not null default now(),
  primary key (week_id, item_id)
);

create index if not exists wholesale_week_items_item_idx
  on public.wholesale_week_items (item_id);

alter table public.wholesale_weeks enable row level security;
alter table public.wholesale_week_items enable row level security;

drop policy if exists "admin all weeks" on public.wholesale_weeks;
create policy "admin all weeks" on public.wholesale_weeks
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin all week items" on public.wholesale_week_items;
create policy "admin all week items" on public.wholesale_week_items
  for all using (public.is_admin()) with check (public.is_admin());

-- ---------- Start a week as a copy of the most recent earlier week ----------
-- Returns the new (or existing) week's id. Does nothing destructive if
-- the week already exists.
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

  insert into public.wholesale_weeks (week_of, cutoff, copied_from)
  values (p_week_of,
          coalesce(p_cutoff, v_prev.cutoff, 'Thursday noon'),
          v_prev.id)
  returning id into v_id;

  if v_prev.id is not null then
    -- Carry over checks and notes; only for items still active.
    -- Price overrides are carried too, so a sale price doesn't vanish silently;
    -- the app shows them so you can clear them.
    insert into public.wholesale_week_items (week_id, item_id, checked, price_override, note)
    select v_id, wi.item_id, wi.checked, wi.price_override, wi.note
      from public.wholesale_week_items wi
      join public.wholesale_items i on i.id = wi.item_id and i.active
     where wi.week_id = v_prev.id;
  end if;

  return v_id;
end $$;

grant execute on function public.start_week(date, text) to authenticated;
revoke execute on function public.start_week(date, text) from anon;

-- ---------- Check ----------
-- Should return one row with your email. If it returns nothing,
-- the email above didn't match a user: fix it and run again.
select u.email from public.admins a join auth.users u on u.id = a.user_id;
