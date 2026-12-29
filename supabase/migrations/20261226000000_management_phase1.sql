-- =====================================================================
-- Vitality management system: Phase 1
-- Roles & access, vehicles, drivers & mates, trips with return check,
-- the five points of sale, customers & debts, damaged bags, production
-- entries, daily close (cash + stock), settings, audit log, error log.
--
-- SAFE TO RUN ON THE LIVE DATABASE AND SAFE TO RUN TWICE:
-- it only adds tables and columns; it never deletes or changes data.
-- =====================================================================

-- ---------- helpers ----------
create or replace function public.ghana_today() returns date
language sql stable as $$ select (now() at time zone 'Africa/Accra')::date $$;

-- ---------- 1) roles & per-part access ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('super_admin', 'admin', 'staff', 'production', 'editor', 'sales'));
-- Parts a "staff" member may use, e.g. {trips:edit, sales:edit, close:view}. Chosen by the admin.
alter table public.profiles add column if not exists permissions text[] not null default '{}';

-- ---------- 2) settings ----------
create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.settings (key, value) values
  ('commission_split', '{"driver": 60, "mate": 40}'),
  ('unsold_bags', '"store"'),
  ('summary_time', '"21:00"'),
  ('roll_unit', '"roll"')
on conflict (key) do nothing;

-- ---------- 3) products: prices & commission used by the business side ----------
alter table public.products add column if not exists price_3p numeric(10, 2);
alter table public.products add column if not exists commission_per_unit numeric(10, 2) not null default 0;
alter table public.products add column if not exists unit text not null default 'bag';
alter table public.products drop constraint if exists products_mgmt_prices_check;
alter table public.products add constraint products_mgmt_prices_check
  check ((price_3p is null or price_3p >= 0) and commission_per_unit >= 0);

-- ---------- 4) vehicles and workers (drivers, mates, operators: no login) ----------
create table if not exists public.vehicles (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,
  kind        text not null default 'truck' check (kind in ('truck', 'motorbike', 'tricycle', 'other')),
  description text not null default '',
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create unique index if not exists vehicles_code_unique on public.vehicles (lower(code)) where deleted_at is null;

create table if not exists public.workers (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null check (length(trim(full_name)) >= 2),
  phone      text not null default '',
  job        text not null default 'driver' check (job in ('driver', 'mate', 'operator', 'other')),
  active     boolean not null default true,
  notes      text not null default '',
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- 5) customers: type, default price, credit ----------
alter table public.customers add column if not exists kind text not null default 'normal';
alter table public.customers add column if not exists price_type text not null default 'normal';
alter table public.customers add column if not exists credit_limit numeric(12, 2);
alter table public.customers add column if not exists notes text not null default '';
alter table public.customers add column if not exists deleted_at timestamptz;
alter table public.customers drop constraint if exists customers_kind_check;
alter table public.customers add constraint customers_kind_check
  check (kind in ('normal', 'own_truck', '3p') and price_type in ('normal', 'bulk', '3p')
         and (credit_limit is null or credit_limit >= 0));

-- ---------- 6) trips (load out → sell → return check) ----------
create table if not exists public.trips (
  id               uuid primary key default gen_random_uuid(),
  trip_date        date not null default public.ghana_today(),
  vehicle_id       uuid not null references public.vehicles (id),
  driver_id        uuid not null references public.workers (id),
  mate_id          uuid references public.workers (id),
  status           text not null default 'out' check (status in ('out', 'returned')),
  fuel_amount      numeric(10, 2) not null default 0 check (fuel_amount >= 0),
  fuel_source      text not null default 'none' check (fuel_source in ('none', 'office', 'station')),
  cash_handed      numeric(12, 2) check (cash_handed >= 0),
  momo_handed      numeric(12, 2) check (momo_handed >= 0),
  expected_handed  numeric(12, 2),
  received_by      text not null default '',
  difference_note  text not null default '',
  commission_total numeric(12, 2),
  driver_share     numeric(12, 2),
  mate_share       numeric(12, 2),
  split_driver_pct integer check (split_driver_pct between 0 and 100),
  notes            text not null default '',
  returned_at      timestamptz,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  check (mate_id is null or mate_id <> driver_id),
  check (status = 'out' or (cash_handed is not null and momo_handed is not null))
);
-- A vehicle, and a driver, can only be out on one trip at a time.
create unique index if not exists trips_one_open_per_vehicle on public.trips (vehicle_id) where status = 'out' and deleted_at is null;
create unique index if not exists trips_one_open_per_driver on public.trips (driver_id) where status = 'out' and deleted_at is null;
create index if not exists trips_date_idx on public.trips (trip_date);

create table if not exists public.trip_loads (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips (id) on delete cascade,
  product_id   text not null references public.products (id),
  qty_loaded   integer not null check (qty_loaded > 0),
  qty_returned integer not null default 0 check (qty_returned >= 0),
  qty_damaged  integer not null default 0 check (qty_damaged >= 0),
  unique (trip_id, product_id),
  check (qty_returned + qty_damaged <= qty_loaded)
);

-- ---------- 7) sales: all five points of sale ----------
create table if not exists public.sales (
  id            uuid primary key default gen_random_uuid(),
  sale_date     date not null default public.ghana_today(),
  channel       text not null check (channel in ('trip', 'own_truck', '3p', 'office', 'phone', 'website')),
  trip_id       uuid references public.trips (id),
  customer_id   uuid references public.customers (id),
  customer_name text not null default '',
  phone         text not null default '',
  product_id    text not null references public.products (id),
  qty           integer not null check (qty > 0),
  price_type    text not null check (price_type in ('normal', 'bulk', '3p')),
  unit_price    numeric(10, 2) not null check (unit_price >= 0),
  total         numeric(12, 2) not null check (total >= 0),
  paid_cash     numeric(12, 2) not null default 0 check (paid_cash >= 0),
  paid_momo     numeric(12, 2) not null default 0 check (paid_momo >= 0),
  momo_ref      text not null default '',
  credit        numeric(12, 2) generated always as (total - paid_cash - paid_momo) stored,
  delivery      text not null default '',
  order_id      uuid references public.orders (id),
  note          text not null default '',
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  check (paid_cash + paid_momo <= total),
  check (total = round(qty * unit_price, 2)),
  check ((channel = 'trip') = (trip_id is not null)),
  check (credit = 0 or customer_id is not null)          -- only a known customer can owe us
);
create index if not exists sales_date_idx on public.sales (sale_date);
create index if not exists sales_trip_idx on public.sales (trip_id);
create index if not exists sales_customer_idx on public.sales (customer_id);

create table if not exists public.customer_payments (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  pay_date    date not null default public.ghana_today(),
  amount      numeric(12, 2) not null check (amount > 0),
  method      text not null check (method in ('cash', 'momo')),
  momo_ref    text not null default '',
  note        text not null default '',
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists customer_payments_customer_idx on public.customer_payments (customer_id);

-- What each customer owes: credit given minus payments received.
create or replace view public.customer_balances as
select c.id as customer_id,
       coalesce((select sum(s.credit) from public.sales s where s.customer_id = c.id and s.deleted_at is null), 0)
     - coalesce((select sum(p.amount) from public.customer_payments p where p.customer_id = c.id and p.deleted_at is null), 0)
       as balance
from public.customers c;

-- ---------- 8) production, damaged bags ----------
create table if not exists public.production_entries (
  id          uuid primary key default gen_random_uuid(),
  prod_date   date not null default public.ghana_today(),
  product_id  text not null references public.products (id),
  qty         integer not null check (qty > 0),
  operator_id uuid references public.workers (id),
  rolls_used  integer not null default 0 check (rolls_used >= 0),
  note        text not null default '',
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists production_date_idx on public.production_entries (prod_date);

-- Bags damaged in the store, in production or anywhere outside a trip
-- (bags damaged on a trip are recorded on the trip's return).
create table if not exists public.damages (
  id          uuid primary key default gen_random_uuid(),
  damage_date date not null default public.ghana_today(),
  product_id  text not null references public.products (id),
  qty         integer not null check (qty > 0),
  stage       text not null default 'storage' check (stage in ('production', 'loading', 'storage', 'delivery', 'other')),
  note        text not null default '',
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists damages_date_idx on public.damages (damage_date);

-- ---------- 9) daily close at the office ----------
create table if not exists public.daily_closes (
  close_date    date primary key,
  cash_expected numeric(12, 2) not null,
  cash_counted  numeric(12, 2) not null check (cash_counted >= 0),
  momo_expected numeric(12, 2) not null default 0,
  note          text not null default '',
  closed_by     uuid references public.profiles (id) on delete set null,
  closed_at     timestamptz not null default now()
);
create table if not exists public.daily_stock (
  close_date date not null references public.daily_closes (close_date) on delete cascade,
  product_id text not null references public.products (id),
  expected   integer not null,
  counted    integer not null check (counted >= 0),
  primary key (close_date, product_id)
);

-- ---------- 10) audit log & error log ----------
create table if not exists public.audit_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_email text not null default '',
  action      text not null,
  entity      text not null,
  entity_id   text not null default '',
  summary     text not null default '',
  before      jsonb,
  after       jsonb
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);

create table if not exists public.error_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  route       text not null default '',
  message     text not null default '',
  detail      text not null default '',
  actor_email text not null default ''
);
create index if not exists error_log_at_idx on public.error_log (at desc);

-- ---------- 11) security: only the website's server may read or write ----------
do $$
declare t text;
begin
  foreach t in array array['settings','vehicles','workers','trips','trip_loads','sales','customer_payments',
                           'production_entries','damages','daily_closes','daily_stock','audit_log','error_log']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
revoke all on public.customer_balances from anon, authenticated;
grant select on public.customer_balances to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.ghana_today() to service_role;
