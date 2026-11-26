-- AuraKart Studio — Supabase Database Setup (Zero-Investment Print-on-Demand)
-- Run this once in your Supabase Dashboard -> SQL Editor

-- 1. Profiles (tracks Customer vs Owner role)
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  full_name text not null,
  email text not null,
  location text default 'Hyderabad',
  role text not null default 'customer' check (role in ('customer', 'owner')),
  created_at timestamptz default now()
);

-- 2. Merch Categories
create table if not exists public.categories (
  id bigint generated always as identity primary key,
  name text unique not null,
  created_at timestamptz default now()
);

-- 3. Products
create table if not exists public.products (
  id text primary key,
  name text not null,
  category text not null,
  price integer not null,
  image_url text not null,
  created_at timestamptz default now()
);

-- 4. Auto-incrementing AKS-A001 Order ID sequence
create sequence if not exists public.order_serial_seq start 1;

create or replace function public.generate_aks_order_id()
returns text as $$
declare
  next_num bigint;
begin
  next_num := nextval('public.order_serial_seq');
  return 'AKS-A' || lpad(next_num::text, 3, '0');
end;
$$ language plpgsql;

-- 5. Orders
create table if not exists public.orders (
  id text primary key default public.generate_aks_order_id(),
  customer_id uuid references auth.users on delete set null,
  customer_name text not null,
  customer_email text not null,
  location text not null,
  product_name text not null,
  size text default 'M',
  color text default 'Jet Black',
  side text default 'FRONT',
  price integer not null,
  design_type text not null,
  custom_text text default '',
  design_prompt text default '',
  uploaded_design_url text default '',
  proof_image_url text default '',
  proof_note text default '',
  revision_note text default '',
  status text not null default 'Proof Pending',
  created_at timestamptz default now()
);

-- Seed initial categories
insert into public.categories (name) values
  ('Oversized Tees'),
  ('Hoodies'),
  ('Tote Bags')
on conflict (name) do nothing;

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;

-- Public read for categories & products
create policy "Anyone can view categories" on public.categories for select using (true);
create policy "Anyone can view products" on public.products for select using (true);

-- Owner full access to categories, products, and all orders
create policy "Owner manages categories" on public.categories for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'owner'));
create policy "Owner manages products" on public.products for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'owner'));
create policy "Owner manages all orders" on public.orders for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'owner'));

-- Customers can read/insert/update proof approval on their own orders
create policy "Customers view own orders" on public.orders for select
  using (auth.uid() = customer_id);
create policy "Customers create orders" on public.orders for insert
  with check (auth.uid() = customer_id);
create policy "Customers approve own proofs" on public.orders for update
  using (auth.uid() = customer_id);

-- Profiles policies
create policy "Users manage own profile" on public.profiles for all
  using (auth.uid() = id);
