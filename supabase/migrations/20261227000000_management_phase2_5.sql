-- =====================================================================
-- Vitality management system, phases 2–5
--   Staff pay (pay types, attendance, chop money, advances, month end)
--   Expenses & maintenance, bank deposits, film-roll orders (profit per cycle)
--   Monthly targets & bonuses, daily summary bookkeeping, analysis helpers
-- Safe to run more than once (everything uses "if not exists" / "or replace").
-- Run after 20261226000000_management_phase1.sql.
-- =====================================================================

-- ---------- workers: how each person is paid ----------
alter table public.workers add column if not exists pay_type text not null default 'none';
alter table public.workers add column if not exists daily_rate numeric(10, 2) not null default 0;
alter table public.workers add column if not exists monthly_salary numeric(12, 2) not null default 0;
alter table public.workers add column if not exists rate_per_100_bags numeric(10, 2) not null default 0;
alter table public.workers add column if not exists payout text not null default 'month_end';
alter table public.workers add column if not exists id_number text not null default '';
alter table public.workers add column if not exists guarantor text not null default '';
alter table public.workers drop constraint if exists workers_pay_check;
alter table public.workers add constraint workers_pay_check check (
  pay_type in ('none', 'trip_commission', 'per_bags_produced', 'daily', 'monthly', 'mixed')
  and payout in ('month_end', 'daily', 'part')
  and daily_rate >= 0 and monthly_salary >= 0 and rate_per_100_bags >= 0
);

-- ---------- attendance (trips and production mark people present automatically) ----------
create table if not exists public.attendance (
  work_date  date not null,
  worker_id  uuid not null references public.workers (id),
  status     text not null check (status in ('present', 'absent', 'off')),
  note       text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (work_date, worker_id)
);

-- ---------- money paid to workers ----------
create table if not exists public.worker_payments (
  id         uuid primary key default gen_random_uuid(),
  pay_date   date not null default public.ghana_today(),
  pay_month  date not null,                 -- first day of the month the money counts against
  worker_id  uuid not null references public.workers (id),
  kind       text not null check (kind in ('chop', 'advance', 'month_end')),
  amount     numeric(12, 2) not null check (amount > 0),
  method     text not null default 'cash' check (method in ('cash', 'momo')),
  purpose    text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (pay_month = date_trunc('month', pay_month)::date)
);
create index if not exists worker_payments_worker_idx on public.worker_payments (worker_id, pay_month);
create index if not exists worker_payments_date_idx on public.worker_payments (pay_date);

-- ---------- month end: once paid out, the month is frozen ----------
create table if not exists public.pay_months (
  pay_month  date primary key check (pay_month = date_trunc('month', pay_month)::date),
  closed_at  timestamptz not null default now(),
  closed_by  uuid references public.profiles (id) on delete set null,
  summary    jsonb not null default '{}'
);

-- ---------- film-roll orders (each order is a profit cycle) ----------
create table if not exists public.roll_orders (
  id          uuid primary key default gen_random_uuid(),
  order_date  date not null default public.ghana_today(),
  supplier    text not null default '',
  quantity    numeric(10, 2) not null check (quantity > 0),     -- rolls or kg (see settings)
  cost        numeric(12, 2) not null check (cost >= 0),
  status      text not null default 'ordered' check (status in ('ordered', 'in_use', 'finished')),
  started_on  date,
  ended_on    date,
  note        text not null default '',
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  check (status = 'ordered' or started_on is not null),
  check (status <> 'finished' or ended_on is not null),
  check (ended_on is null or ended_on >= started_on)
);
create unique index if not exists roll_orders_one_in_use on public.roll_orders ((true)) where status = 'in_use' and deleted_at is null;
alter table public.production_entries add column if not exists roll_order_id uuid references public.roll_orders (id);

-- ---------- expenses & maintenance ----------
create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  exp_date    date not null default public.ghana_today(),
  category    text not null check (category in ('fuel', 'vehicle', 'machine', 'electricity', 'water', 'facility', 'materials', 'rent', 'tax', 'other')),
  amount      numeric(12, 2) not null check (amount > 0),
  paid_from   text not null default 'office_cash' check (paid_from in ('office_cash', 'momo', 'bank')),
  vehicle_id  uuid references public.vehicles (id),
  description text not null check (length(trim(description)) >= 3),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists expenses_date_idx on public.expenses (exp_date);

-- ---------- bank deposits ----------
create table if not exists public.bank_deposits (
  id         uuid primary key default gen_random_uuid(),
  dep_date   date not null default public.ghana_today(),
  amount     numeric(12, 2) not null check (amount > 0),
  source     text not null default 'office_cash' check (source in ('office_cash', 'momo')),
  bank       text not null default '',
  reference  text not null default '',
  note       text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists bank_deposits_date_idx on public.bank_deposits (dep_date);

-- ---------- monthly targets & bonuses ----------
create table if not exists public.targets (
  id          uuid primary key default gen_random_uuid(),
  month       date not null check (month = date_trunc('month', month)::date),
  worker_id   uuid references public.workers (id),
  vehicle_id  uuid references public.vehicles (id),
  measure     text not null default 'bags' check (measure in ('bags', 'money')),
  target      numeric(12, 2) not null check (target > 0),
  -- levels: [{"pct": 100, "bonus": 50}, {"pct": 110, "bonus": 80}]
  levels      jsonb not null default '[]',
  note        text not null default '',
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  check ((worker_id is null) <> (vehicle_id is null)),
  check (jsonb_typeof(levels) = 'array')
);
create unique index if not exists targets_worker_month on public.targets (month, worker_id) where worker_id is not null;
create unique index if not exists targets_vehicle_month on public.targets (month, vehicle_id) where vehicle_id is not null;

-- ---------- trips: remember the price used on return (for exact analysis later) ----------
alter table public.trip_loads add column if not exists price_at_return numeric(10, 2);

-- ---------- customers: town, for "sales per town" ----------
alter table public.customers add column if not exists town text not null default '';

-- ---------- settings for the daily summary ----------
insert into public.settings (key, value) values
  ('summary_last_sent', '""'),
  ('summary_enabled', 'true'),
  ('yield_warning_pct', '80')
on conflict (key) do nothing;

-- =====================================================================
-- Analysis: one row per "thing sold" (trip loads + every other sale)
-- =====================================================================
create or replace view public.sales_facts as
  -- bags sold from company vehicles (only returned trips are final)
  select t.trip_date as day,
         'trip'::text as channel,
         l.product_id,
         'normal'::text as price_type,
         t.vehicle_id,
         t.driver_id,
         null::uuid as customer_id,
         (l.qty_loaded - l.qty_returned - l.qty_damaged) as bags,
         coalesce(rec.total, 0)
           + greatest(0, (l.qty_loaded - l.qty_returned - l.qty_damaged) - coalesce(rec.qty, 0))
             * coalesce(l.price_at_return, p.price_single, 0) as revenue,
         l.qty_returned as returned,
         l.qty_damaged as damaged
  from public.trips t
  join public.trip_loads l on l.trip_id = t.id
  join public.products p on p.id = l.product_id
  left join lateral (
    select sum(s.qty) as qty, sum(s.total) as total
    from public.sales s
    where s.trip_id = t.id and s.product_id = l.product_id and s.deleted_at is null
  ) rec on true
  where t.status = 'returned' and t.deleted_at is null
union all
  select s.sale_date, s.channel, s.product_id, s.price_type, null, null, s.customer_id, s.qty, s.total, 0, 0
  from public.sales s
  where s.channel <> 'trip' and s.deleted_at is null;

-- Daily totals for a period (for charts and comparisons).
create or replace function public.mgmt_series(p_from date, p_to date)
returns table (day date, bags bigint, revenue numeric, returned bigint, damaged bigint)
language sql stable as $$
  select f.day, sum(f.bags)::bigint, sum(f.revenue), sum(f.returned)::bigint, sum(f.damaged)::bigint
  from public.sales_facts f
  where f.day between p_from and p_to
  group by f.day order by f.day
$$;

-- Totals grouped by one dimension for a period.
create or replace function public.mgmt_breakdown(p_from date, p_to date, p_dim text)
returns table (key text, label text, bags bigint, revenue numeric)
language sql stable as $$
  with f as (
    select * from public.sales_facts where day between p_from and p_to
  ), k as (
    select case p_dim
             when 'channel' then f.channel
             when 'product' then f.product_id
             when 'price_type' then f.price_type
             when 'vehicle' then f.vehicle_id::text
             when 'driver' then f.driver_id::text
             when 'customer' then f.customer_id::text
             when 'town' then coalesce(nullif(c.town, ''), 'Not set')
           end as key,
           f.bags, f.revenue
    from f left join public.customers c on c.id = f.customer_id
  )
  select k.key,
         coalesce(
           case p_dim
             when 'product' then (select coalesce(nullif(short_name, ''), name) from public.products where id = k.key)
             when 'vehicle' then (select code from public.vehicles where id::text = k.key)
             when 'driver' then (select full_name from public.workers where id::text = k.key)
             when 'customer' then (select name from public.customers where id::text = k.key)
           end, k.key) as label,
         sum(k.bags)::bigint, sum(k.revenue)
  from k where k.key is not null
  group by k.key order by sum(k.revenue) desc nulls last
  limit 50
$$;

-- What each customer has bought (all time), for insights.
create or replace function public.customer_insights()
returns table (customer_id uuid, name text, phone text, kind text, bags bigint, spent numeric, visits bigint, first_visit date, last_visit date)
language sql stable as $$
  select c.id, c.name, c.phone, c.kind,
         coalesce(sum(s.qty), 0)::bigint, coalesce(sum(s.total), 0),
         count(distinct s.sale_date)::bigint, min(s.sale_date), max(s.sale_date)
  from public.customers c
  join public.sales s on s.customer_id = c.id and s.deleted_at is null
  where c.deleted_at is null
  group by c.id
  order by coalesce(sum(s.total), 0) desc
  limit 500
$$;

-- ---------- lock everything down (only the website's server may read/write) ----------
do $$
declare t text;
begin
  foreach t in array array['attendance','worker_payments','pay_months','roll_orders','expenses','bank_deposits','targets']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
revoke all on public.sales_facts from anon, authenticated;
grant select on public.sales_facts to service_role;
revoke all on function public.mgmt_series(date, date) from public, anon, authenticated;
revoke all on function public.mgmt_breakdown(date, date, text) from public, anon, authenticated;
revoke all on function public.customer_insights() from public, anon, authenticated;
grant execute on function public.mgmt_series(date, date) to service_role;
grant execute on function public.mgmt_breakdown(date, date, text) to service_role;
grant execute on function public.customer_insights() to service_role;
