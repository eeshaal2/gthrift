-- =====================================================================
-- GThrift — Supabase database setup
-- Run this whole file once in Supabase: Dashboard → SQL Editor → New query → Run.
-- Safe to re-run (it drops and recreates policies, triggers and views).
-- =====================================================================

-- ---------- PROFILES (one per user) ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 80),
  whatsapp    text not null default '' check (char_length(whatsapp) <= 20),
  city        text not null default '' check (char_length(city) <= 60),
  role        text not null default 'seller' check (role in ('seller', 'admin')),
  created_at  timestamptz not null default now()
);

-- Admin check used by policies. SECURITY DEFINER avoids RLS recursion.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- GThrift team: these emails become admins automatically when they sign up.
create or replace function public.is_team_email(e text)
returns boolean language sql immutable as $$
  select lower(e) in ('i232500@isb.nu.edu.pk', 'i232586@isb.nu.edu.pk', 'i232588@isb.nu.edu.pk');
$$;

-- Create a profile automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, whatsapp, city, role)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', ''), 80),
    left(coalesce(new.raw_user_meta_data->>'whatsapp', ''), 20),
    left(coalesce(new.raw_user_meta_data->>'city', ''), 60),
    case when public.is_team_email(new.email) then 'admin' else 'seller' end
  )
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Sellers can't promote themselves to admin. (auth.uid() is null in the SQL Editor,
-- so the project owner can still set roles there.)
create or replace function public.protect_profile_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then new.role := old.role; end if;
  return new;
end $$;
drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before update on public.profiles
  for each row execute function public.protect_profile_role();

alter table public.profiles enable row level security;
drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles: update own or admin" on public.profiles;
create policy "profiles: update own or admin" on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- ---------- LISTINGS ----------
create table if not exists public.listings (
  id           bigint generated always as identity primary key,
  seller_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title        text not null check (char_length(title) between 3 and 100),
  game         text not null check (char_length(game) between 1 and 60),
  type         text not null check (type in ('In-game item', 'Game key', 'Top-up', 'Account', 'Other')),
  platform     text not null default '' check (char_length(platform) <= 40),
  price        integer not null check (price between 50 and 10000000),
  delivery     text not null default '' check (char_length(delivery) <= 120),
  description  text not null check (char_length(description) between 10 and 3000),
  features     text[] not null default '{}',
  image_url    text check (image_url is null or char_length(image_url) <= 500),
  screenshots  text not null default '' check (char_length(screenshots) <= 1000),
  status       text not null default 'pending'
               check (status in ('pending', 'approved', 'rejected', 'reserved', 'sold', 'removed')),
  review_note  text not null default '' check (char_length(review_note) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  approved_at  timestamptz
);
create index if not exists listings_seller_idx on public.listings (seller_id);
create index if not exists listings_status_idx on public.listings (status);

-- Business rules for sellers (admins bypass):
--  * new listings always start as 'pending'
--  * editing an approved/rejected listing sends it back to review
--  * sellers may withdraw a listing ('removed') but never approve it
--  * reserved/sold listings are locked
create or replace function public.enforce_listing_rules()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if public.is_admin() then
    if new.status = 'approved' and new.approved_at is null then new.approved_at := now(); end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.seller_id := auth.uid();
    new.status := 'pending';
    new.review_note := '';
    new.approved_at := null;
    return new;
  end if;

  -- UPDATE by seller
  if old.status in ('reserved', 'sold') then
    raise exception 'This listing has an active or completed order and can no longer be edited.';
  end if;
  new.seller_id := old.seller_id;
  new.review_note := old.review_note;
  new.created_at := old.created_at;
  if new.status = 'removed' then
    new.approved_at := old.approved_at;
  else
    new.status := 'pending';
    new.approved_at := null;
  end if;
  return new;
end $$;
drop trigger if exists enforce_listing_rules on public.listings;
create trigger enforce_listing_rules before insert or update on public.listings
  for each row execute function public.enforce_listing_rules();

alter table public.listings enable row level security;
drop policy if exists "listings: read own or admin" on public.listings;
create policy "listings: read own or admin" on public.listings
  for select using (seller_id = auth.uid() or public.is_admin());
drop policy if exists "listings: seller insert" on public.listings;
create policy "listings: seller insert" on public.listings
  for insert to authenticated with check (seller_id = auth.uid());
drop policy if exists "listings: seller or admin update" on public.listings;
create policy "listings: seller or admin update" on public.listings
  for update using (seller_id = auth.uid() or public.is_admin())
  with check (seller_id = auth.uid() or public.is_admin());
drop policy if exists "listings: admin delete" on public.listings;
create policy "listings: admin delete" on public.listings
  for delete using (public.is_admin());

-- ---------- ENQUIRIES (from buyers, no login needed) ----------
create table if not exists public.enquiries (
  id              bigint generated always as identity primary key,
  listing_id      bigint references public.listings(id) on delete set null,
  buyer_name      text not null check (char_length(buyer_name) between 1 and 80),
  buyer_whatsapp  text not null check (char_length(buyer_whatsapp) between 7 and 20),
  intent          text not null default '' check (char_length(intent) <= 80),
  message         text not null default '' check (char_length(message) <= 1500),
  status          text not null default 'new' check (status in ('new', 'contacted', 'ordered', 'closed')),
  created_at      timestamptz not null default now()
);
-- Buyers aren't logged in and can't read the listings table, so check through a definer function.
create or replace function public.listing_accepts_enquiries(lid bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.listings where id = lid and status in ('approved', 'reserved'));
$$;

alter table public.enquiries enable row level security;
drop policy if exists "enquiries: anyone can send" on public.enquiries;
create policy "enquiries: anyone can send" on public.enquiries
  for insert to anon, authenticated
  with check (
    status = 'new'
    and public.listing_accepts_enquiries(listing_id)
  );
drop policy if exists "enquiries: admin all" on public.enquiries;
create policy "enquiries: admin all" on public.enquiries
  for all using (public.is_admin()) with check (public.is_admin());

-- ---------- ORDERS (created by admin) ----------
create table if not exists public.orders (
  id               bigint generated always as identity primary key,
  listing_id       bigint not null references public.listings(id) on delete restrict,
  seller_id        uuid not null references public.profiles(id),
  enquiry_id       bigint references public.enquiries(id) on delete set null,
  buyer_name       text not null check (char_length(buyer_name) between 1 and 80),
  buyer_whatsapp   text not null default '' check (char_length(buyer_whatsapp) <= 20),
  price            integer not null check (price > 0),
  commission_rate  numeric(5, 4) not null default 0.08 check (commission_rate between 0 and 0.5),
  commission       integer generated always as (round(price * commission_rate)::integer) stored,
  seller_payout    integer generated always as (price - round(price * commission_rate)::integer) stored,
  status           text not null default 'awaiting_payment'
                   check (status in ('awaiting_payment', 'paid', 'delivered', 'completed', 'cancelled', 'refunded')),
  payment_ref      text not null default '' check (char_length(payment_ref) <= 120),
  notes            text not null default '' check (char_length(notes) <= 1000),
  created_at       timestamptz not null default now(),
  completed_at     timestamptz
);
create index if not exists orders_seller_idx on public.orders (seller_id);

alter table public.orders enable row level security;
drop policy if exists "orders: admin all" on public.orders;
create policy "orders: admin all" on public.orders
  for all using (public.is_admin()) with check (public.is_admin());

-- Keep listing status in sync with its order.
create or replace function public.sync_listing_with_order()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select seller_id into new.seller_id from public.listings where id = new.listing_id;
  end if;
  if new.status in ('awaiting_payment', 'paid', 'delivered') then
    update public.listings set status = 'reserved', updated_at = now() where id = new.listing_id;
  elsif new.status = 'completed' then
    update public.listings set status = 'sold', updated_at = now() where id = new.listing_id;
    if new.completed_at is null then new.completed_at := now(); end if;
  elsif new.status in ('cancelled', 'refunded') then
    update public.listings set status = 'approved', updated_at = now()
      where id = new.listing_id and status = 'reserved';
  end if;
  if new.enquiry_id is not null and tg_op = 'INSERT' then
    update public.enquiries set status = 'ordered' where id = new.enquiry_id;
  end if;
  return new;
end $$;
drop trigger if exists sync_listing_with_order on public.orders;
create trigger sync_listing_with_order before insert or update of status on public.orders
  for each row execute function public.sync_listing_with_order();

-- ---------- VIEWS ----------
-- Public catalogue: approved/reserved/sold listings with a privacy-safe seller name.
drop view if exists public.public_listings;
create view public.public_listings as
select
  l.id, l.title, l.game, l.type, l.platform, l.price, l.delivery, l.description,
  l.features, l.image_url, l.status, l.created_at, l.approved_at,
  trim(split_part(p.full_name, ' ', 1) || ' ' ||
       coalesce(nullif(left(split_part(p.full_name, ' ', 2), 1), '') || '.', '')) as seller_name,
  p.created_at as seller_since,
  (select count(*) from public.orders o where o.seller_id = l.seller_id and o.status = 'completed')::int
    as seller_completed_sales
from public.listings l
join public.profiles p on p.id = l.seller_id
where l.status in ('approved', 'reserved', 'sold');
revoke all on public.public_listings from anon, authenticated;
grant select on public.public_listings to anon, authenticated;

-- Seller's own enquiries: buyer phone hidden (contact goes through GThrift).
drop view if exists public.my_enquiries;
create view public.my_enquiries as
select e.id, e.listing_id, l.title as listing_title, e.buyer_name, e.intent, e.message, e.status, e.created_at
from public.enquiries e
join public.listings l on l.id = e.listing_id
where l.seller_id = auth.uid();
revoke all on public.my_enquiries from anon, authenticated;
grant select on public.my_enquiries to authenticated;

-- Seller's own orders: buyer phone hidden.
drop view if exists public.my_orders;
create view public.my_orders as
select o.id, o.listing_id, l.title as listing_title, o.buyer_name, o.price, o.commission,
       o.seller_payout, o.status, o.created_at, o.completed_at
from public.orders o
join public.listings l on l.id = o.listing_id
where o.seller_id = auth.uid();
revoke all on public.my_orders from anon, authenticated;
grant select on public.my_orders to authenticated;

-- ---------- STORAGE: listing images ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-images', 'listing-images', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "listing images: upload to own folder" on storage.objects;
create policy "listing images: upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'listing-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "listing images: manage own" on storage.objects;
create policy "listing images: manage own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'listing-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------- API ACCESS ----------
-- Table-level access for the website. Row Level Security (above) still decides
-- which rows each user can actually see or change.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.listings, public.enquiries, public.orders to authenticated;
grant insert on public.enquiries to anon;
grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on function public.is_admin(), public.listing_accepts_enquiries(bigint) to anon, authenticated;

-- Promote team accounts that already exist.
insert into public.profiles (id, full_name, role)
select id, coalesce(raw_user_meta_data->>'full_name', ''), 'admin'
from auth.users where public.is_team_email(email)
on conflict (id) do update set role = 'admin';

-- =====================================================================
-- To make some OTHER account an admin later
-- (also creates the profile row if it's missing):
--   insert into public.profiles (id, full_name, role)
--   select id, coalesce(raw_user_meta_data->>'full_name', ''), 'admin'
--   from auth.users where lower(email) = lower('YOUR-EMAIL-HERE')
--   on conflict (id) do update set role = 'admin';
-- =====================================================================
