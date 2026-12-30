-- Idempotent Manning Tool hosted schema.
-- Apply in the dedicated manning-tool Supabase project only.
-- Public anon access is limited to active zone geometry. Orders and customer
-- rows are not readable or writable by anon; Edge Functions use the service role.

create table if not exists public.dealers (
  id text primary key,
  name text not null,
  active boolean not null default true,
  show_contact boolean not null default true,
  contact_name text not null default '',
  contact_phone text not null default '',
  contact_email text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.dealer_zones (
  id text primary key,
  dealer_id text not null references public.dealers(id) on delete cascade,
  name text not null,
  active boolean not null default true,
  geojson jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists dealer_zones_dealer_id_idx on public.dealer_zones (dealer_id);

create table if not exists public.order_requests (
  id text primary key,
  dealer_id text not null references public.dealers(id),
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  shop_name text not null,
  contact_name text not null default '',
  phone text not null default '',
  email text not null default '',
  address text not null,
  matched_address text not null default '',
  lat double precision,
  lng double precision,
  notes text not null default '',
  items jsonb not null default '[]'::jsonb,
  invoice_number text not null default ''
);

create index if not exists order_requests_dealer_id_idx on public.order_requests (dealer_id, created_at desc);

alter table public.dealers enable row level security;
alter table public.dealer_zones enable row level security;
alter table public.order_requests enable row level security;

revoke all on table public.dealers from anon, authenticated, public;
revoke all on table public.dealer_zones from anon, authenticated, public;
revoke all on table public.order_requests from anon, authenticated, public;

drop policy if exists "anon read active dealers" on public.dealers;
drop policy if exists "anon read active zones" on public.dealer_zones;
drop policy if exists "anon insert orders" on public.order_requests;
drop policy if exists "public read dealers" on public.dealers;
drop policy if exists "public insert orders" on public.order_requests;

-- No anon/authenticated table policies. Hosted reads and writes go through
-- Edge Functions with the service role, or through the public view below.

create or replace view public.public_ordering_zones
with (security_invoker = false) as
select
  d.id as dealer_id,
  d.name as dealer_name,
  z.id as zone_id,
  z.name as zone_name,
  z.geojson
from public.dealer_zones z
join public.dealers d on d.id = z.dealer_id
where d.active = true
  and z.active = true;

revoke all on table public.public_ordering_zones from public;
grant select on table public.public_ordering_zones to anon, authenticated;

insert into public.dealers (id, name, active, show_contact, contact_name, contact_phone, contact_email)
values ('manning', 'Manning Tool Company', true, true, 'Route desk', '(541) 555-0140', 'orders@example.com')
on conflict (id) do nothing;

insert into public.dealer_zones (id, dealer_id, name, active, geojson)
values (
  'zone-klamath-basin',
  'manning',
  'Klamath Basin',
  true,
  '{
    "type": "Feature",
    "properties": { "name": "Klamath Basin" },
    "geometry": {
      "type": "Polygon",
      "coordinates": [[
        [-122.05, 42.05],
        [-121.50, 42.05],
        [-121.50, 42.42],
        [-122.05, 42.42],
        [-122.05, 42.05]
      ]]
    }
  }'::jsonb
)
on conflict (id) do nothing;
