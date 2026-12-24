-- =====================================================================
-- Vitality update (24 Dec 2026): order confirmation, blocked numbers,
-- two contact emails, phone placeholder in the order help text.
--
-- SAFE TO RUN ON THE LIVE DATABASE: it only adds things and never deletes
-- orders, customers, messages or content. Running it twice is harmless.
-- Run it in Supabase > SQL Editor BEFORE pushing the new code to GitHub.
-- =====================================================================

-- 1) New order status "unreachable" (customer could not be reached / wrong number).
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders
  add constraint orders_status_check
  check (status in ('new', 'confirmed', 'unreachable', 'delivered', 'cancelled'));

-- When an order was last moved to "unreachable" (used to close it after 24 hours).
alter table public.orders add column if not exists unreachable_since timestamptz;

-- 2) Phone numbers blocked from ordering (repeat fake orders).
create table if not exists public.blocked_phones (
  phone       text primary key,
  reason      text not null default '',
  blocked_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.blocked_phones enable row level security;
revoke all on public.blocked_phones from anon, authenticated;
grant all on public.blocked_phones to service_role;

-- 3) Website content: show both emails, and let the order help text use {phone}.
update public.site_content
set data = jsonb_set(
      data #- '{site,email}',
      '{site,emails}',
      case
        when data -> 'site' ? 'emails' then data -> 'site' -> 'emails'
        else '["info@vitalitywatergh.com", "vitalitypurifiedmineralwater@gmail.com"]'::jsonb
      end
    )
where id = 'main';

update public.site_content
set data = jsonb_set(data, '{order,helpText}', '"Need help? Call us on {phone}"'::jsonb)
where id = 'main'
  and data -> 'order' ->> 'helpText' ~ '^Need help\? Call us on [0-9 +]+$';

-- Footer copyright: "© 2025 ..." becomes "© 2019–{year} ...". The website fills in the current year.
update public.site_content
set data = jsonb_set(
      data, '{site,copyright}',
      to_jsonb(regexp_replace(data -> 'site' ->> 'copyright', '^©\s*\d{4}(\s*[-–]\s*\d{4})?', '© 2019–{year}'))
    )
where id = 'main'
  and data -> 'site' ->> 'copyright' ~ '^©\s*\d{4}'
  and data -> 'site' ->> 'copyright' not like '%{year}%';
