-- =====================================================================
-- Vitality Purified Mineral Water: database schema
-- Run this once in Supabase: Dashboard > SQL Editor > New query > Run
-- Then run supabase/seed.sql to load the website content.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Helper: keep updated_at current
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Staff (one row per login). Linked to Supabase Auth users.
--   admin  : everything, including the team
--   editor : website content, blog, products & prices, newsletter
--   sales  : orders and messages
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '',
  role        text not null default 'sales' check (role in ('admin', 'editor', 'sales')),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create or replace trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Creates a profile for every new login.
-- The very first person becomes an active admin. Anyone else starts INACTIVE with no access
-- until an admin adds/activates them from the dashboard's Team page.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role, active)
  select
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case when first_admin then 'admin' else 'sales' end,
    first_admin
  from (select not exists (select 1 from public.profiles where role = 'admin') as first_admin) f
  on conflict (id) do nothing;
  return new;
end;
$$;


create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Website content (texts, banners, blog, contact info...) as one JSON
-- document, plus a history of every save so edits can be undone.
-- ---------------------------------------------------------------------
create table if not exists public.site_content (
  id          text primary key default 'main',
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);
create or replace trigger site_content_updated_at before update on public.site_content
  for each row execute function public.set_updated_at();

create table if not exists public.content_history (
  id          bigint generated always as identity primary key,
  content_id  text not null default 'main',
  data        jsonb not null,
  saved_at    timestamptz not null default now(),
  saved_by    uuid references public.profiles (id) on delete set null
);
create index if not exists content_history_saved_at_idx on public.content_history (saved_at desc);

-- ---------------------------------------------------------------------
-- Products: a real table, so stock, production and sales can link to it later.
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id                    text primary key check (id ~ '^[a-z0-9-]+$'),
  name                  text not null,
  short_name            text not null default '',
  tagline               text not null default '',
  image                 text not null default '',
  status                text not null default 'coming_soon' check (status in ('available', 'coming_soon')),
  points                text[] not null default '{}',
  price_single          numeric(10, 2) check (price_single >= 0),
  price_bulk            numeric(10, 2) check (price_bulk >= 0),
  bulk_from             integer not null default 10 check (bulk_from >= 2),
  price_truck_delivery  numeric(10, 2) check (price_truck_delivery >= 0),
  sort_order            integer not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create or replace trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Customers: one per phone number, filled automatically from orders.
-- ---------------------------------------------------------------------
create table if not exists public.customers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  phone       text not null unique,
  email       text not null default '',
  address     text not null default '',
  type        text not null default 'household' check (type in ('household', 'reseller', 'business')),
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create or replace trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Orders and their items.
-- ---------------------------------------------------------------------
create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  ref            text not null unique,
  status         text not null default 'new' check (status in ('new', 'confirmed', 'delivered', 'cancelled')),
  source         text not null default 'website' check (source in ('website', 'phone', 'walk_in', 'whatsapp')),
  customer_id    uuid references public.customers (id) on delete set null,
  customer_name  text not null,
  phone          text not null,
  email          text not null default '',
  address        text not null,
  delivery_date  date,
  notes          text not null default '',
  subtotal       numeric(12, 2),
  handled_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);
create or replace trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

create table if not exists public.order_items (
  id            bigint generated always as identity primary key,
  order_id      uuid not null references public.orders (id) on delete cascade,
  product_id    text references public.products (id) on delete set null on update cascade,
  product_name  text not null,
  quantity      integer not null check (quantity > 0),
  unit_price    numeric(10, 2),
  line_total    numeric(12, 2)
);
create index if not exists order_items_order_idx on public.order_items (order_id);

-- ---------------------------------------------------------------------
-- Contact form messages and newsletter subscribers.
-- ---------------------------------------------------------------------
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       text not null,
  phone       text not null default '',
  subject     text not null default '',
  message     text not null,
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists messages_created_at_idx on public.messages (created_at desc);

create table if not exists public.subscribers (
  email       text primary key,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Security: the website's server talks to the database with the secret
-- (service role) key. Browsers get no direct access to any table.
-- RLS is on and there are deliberately no policies for anon/authenticated.
-- ---------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.site_content    enable row level security;
alter table public.content_history enable row level security;
alter table public.products        enable row level security;
alter table public.customers       enable row level security;
alter table public.orders          enable row level security;
alter table public.order_items     enable row level security;
alter table public.messages        enable row level security;
alter table public.subscribers     enable row level security;

revoke all on
  public.profiles, public.site_content, public.content_history, public.products,
  public.customers, public.orders, public.order_items, public.messages, public.subscribers
from anon, authenticated;

-- ---------------------------------------------------------------------
-- Image storage: public bucket for pictures uploaded in the dashboard.
-- Anyone can view; only the server can create upload links.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', true, 10485760,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------
-- Let the website's server (secret / service_role key) use these tables.
-- Newer Supabase projects don't grant this automatically.
-- Browsers stay blocked: RLS is on and anon/authenticated have no access.
-- ---------------------------------------------------------------------
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
