-- Optional durable backend for dealer zones and order requests.
-- Apply this in a dedicated Manning Tool Supabase project. Do not reuse another app's project.
-- The local demo server stores the same records in server/data/*.json.

create table if not exists dealers (
  id text primary key,
  name text not null,
  show_contact boolean not null default true,
  contact_name text default '',
  contact_phone text default '',
  contact_email text default '',
  zones jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists order_requests (
  id text primary key,
  dealer_id text not null references dealers(id),
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  shop_name text not null,
  contact_name text default '',
  phone text default '',
  email text default '',
  address text not null,
  matched_address text default '',
  lat double precision,
  lng double precision,
  notes text default '',
  items jsonb not null default '[]'::jsonb,
  invoice_number text default ''
);

alter table dealers enable row level security;
alter table order_requests enable row level security;

-- Public ordering pages may read dealer zone polygons and submit requests.
create policy "public read dealers" on dealers for select using (true);
create policy "public insert orders" on order_requests for insert with check (true);

-- Dealer app access should use a signed-in role or a server key, not a public update policy.
