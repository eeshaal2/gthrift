-- =====================================================================
-- GThrift — Supabase database setup (v2)
-- Run this whole file in Supabase: Dashboard → SQL Editor → New query → Run.
-- Safe to re-run. Upgrading from v1 keeps accounts and listings, and replaces
-- the old (test-only) enquiries and orders tables with the new message system.
--
-- v2: one account type for buying AND selling, multiple listing images,
--     admin-moderated buyer↔seller messages, two-way reviews after orders.
-- =====================================================================

-- ---------- 0. Upgrade from v1 ----------
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'enquiries' and column_name = 'buyer_name') then
    drop table if exists public.orders cascade;
    drop table if exists public.enquiries cascade;
  end if;
end $$;
drop view if exists public.my_enquiries;
drop function if exists public.listing_accepts_enquiries(bigint);

-- ---------- 1. PROFILES (one per account; every account can buy and sell) ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 80),
  whatsapp    text not null default '' check (char_length(whatsapp) <= 20),
  city        text not null default '' check (char_length(city) <= 60),
  role        text not null default 'user',
  created_at  timestamptz not null default now()
);

-- Admin check used by policies. SECURITY DEFINER avoids RLS recursion.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- True in the SQL Editor / with the service key (no logged-in user) or for admins.
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is null or public.is_admin();
$$;

-- GThrift team: these emails become admins automatically when they sign up.
create or replace function public.is_team_email(e text)
returns boolean language sql immutable as $$
  select lower(e) in ('i232500@isb.nu.edu.pk', 'i232586@isb.nu.edu.pk', 'i232588@isb.nu.edu.pk');
$$;

-- Privacy-safe public name: "Ali Raza Khan" → "Ali R."
create or replace function public.short_name(n text)
returns text language sql immutable as $$
  select nullif(trim(split_part(coalesce(n, ''), ' ', 1) || ' ' ||
         coalesce(nullif(left(split_part(coalesce(n, ''), ' ', 2), 1), '') || '.', '')), '');
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, whatsapp, city, role)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', ''), 80),
    left(coalesce(new.raw_user_meta_data->>'whatsapp', ''), 20),
    left(coalesce(new.raw_user_meta_data->>'city', ''), 60),
    case when public.is_team_email(new.email) then 'admin' else 'user' end
  )
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users can't promote themselves to admin.
create or replace function public.protect_profile_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then new.role := old.role; end if;
  return new;
end $$;
drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before update on public.profiles
  for each row execute function public.protect_profile_role();

-- v1 used 'seller'; now every account is a 'user' that can both buy and sell.
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set role = 'user' where role not in ('user', 'admin');
alter table public.profiles alter column role set default 'user';
alter table public.profiles add constraint profiles_role_check check (role in ('user', 'admin'));

alter table public.profiles enable row level security;
drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles: update own or admin" on public.profiles;
create policy "profiles: update own or admin" on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- ---------- 2. LISTINGS ----------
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
  images       text[] not null default '{}',
  screenshots  text not null default '' check (char_length(screenshots) <= 1000),
  status       text not null default 'pending'
               check (status in ('pending', 'approved', 'rejected', 'reserved', 'sold', 'removed')),
  review_note  text not null default '' check (char_length(review_note) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  approved_at  timestamptz
);
alter table public.listings add column if not exists images text[] not null default '{}';
alter table public.listings drop constraint if exists listings_images_max;
alter table public.listings add constraint listings_images_max check (cardinality(images) <= 8);
create index if not exists listings_seller_idx on public.listings (seller_id);
create index if not exists listings_status_idx on public.listings (status);

-- Rules for sellers (staff bypass): new/edited listings go to review, sellers can
-- withdraw but never approve, and listings with an order are locked.
create or replace function public.enforce_listing_rules()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.image_url := new.images[1];
  if public.is_staff() then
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

-- ---------- 3. CONVERSATIONS (one per buyer per listing) ----------
create table if not exists public.enquiries (
  id          bigint generated always as identity primary key,
  listing_id  bigint not null references public.listings(id) on delete cascade,
  buyer_id    uuid not null references public.profiles(id) on delete cascade,
  intent      text not null default 'question' check (intent in ('question', 'buy')),
  status      text not null default 'open' check (status in ('open', 'ordered', 'closed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (listing_id, buyer_id)
);

-- Messages. Buyer messages wait for admin approval before the seller sees them.
create table if not exists public.messages (
  id               bigint generated always as identity primary key,
  enquiry_id       bigint not null references public.enquiries(id) on delete cascade,
  sender_id        uuid references public.profiles(id) on delete set null,
  sender_role      text not null check (sender_role in ('buyer', 'seller', 'admin')),
  body             text not null check (char_length(body) between 1 and 2000),
  status           text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  moderation_note  text not null default '' check (char_length(moderation_note) <= 500),
  created_at       timestamptz not null default now(),
  reviewed_at      timestamptz
);
create index if not exists messages_enquiry_idx on public.messages (enquiry_id);
create index if not exists messages_status_idx on public.messages (status);

create or replace function public.enquiry_buyer(eid bigint)
returns uuid language sql stable security definer set search_path = public as $$
  select buyer_id from public.enquiries where id = eid;
$$;
create or replace function public.enquiry_seller(eid bigint)
returns uuid language sql stable security definer set search_path = public as $$
  select l.seller_id from public.enquiries e join public.listings l on l.id = e.listing_id where e.id = eid;
$$;
-- The seller only sees a conversation once the admin has approved a buyer message in it.
create or replace function public.seller_can_see(eid bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.messages
                 where enquiry_id = eid and sender_role = 'buyer' and status = 'approved');
$$;

alter table public.enquiries enable row level security;
drop policy if exists "enquiries: participants and admin read" on public.enquiries;
create policy "enquiries: participants and admin read" on public.enquiries
  for select using (
    public.is_admin() or buyer_id = auth.uid()
    or (public.enquiry_seller(id) = auth.uid() and public.seller_can_see(id))
  );
drop policy if exists "enquiries: admin write" on public.enquiries;
create policy "enquiries: admin write" on public.enquiries
  for all using (public.is_admin()) with check (public.is_admin());

alter table public.messages enable row level security;
drop policy if exists "messages: participants and admin read" on public.messages;
create policy "messages: participants and admin read" on public.messages
  for select using (
    public.is_admin() or sender_id = auth.uid()
    or (status = 'approved' and (public.enquiry_buyer(enquiry_id) = auth.uid()
                                 or public.enquiry_seller(enquiry_id) = auth.uid()))
  );
drop policy if exists "messages: admin write" on public.messages;
create policy "messages: admin write" on public.messages
  for all using (public.is_admin()) with check (public.is_admin());

-- Buyer starts (or continues) a conversation about a listing.
create or replace function public.start_enquiry(p_listing bigint, p_intent text, p_body text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_seller uuid;
  v_status text;
  v_id bigint;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if p_intent not in ('question', 'buy') then raise exception 'Invalid request.'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 2 then raise exception 'Please write a message.'; end if;
  select seller_id, status into v_seller, v_status from public.listings where id = p_listing;
  if v_seller is null then raise exception 'Listing not found.'; end if;
  if v_seller = v_uid then raise exception 'This is your own listing.'; end if;
  if v_status not in ('approved', 'reserved') or (p_intent = 'buy' and v_status <> 'approved') then
    raise exception 'This listing is not available right now.';
  end if;

  insert into public.enquiries as e (listing_id, buyer_id, intent) values (p_listing, v_uid, p_intent)
  on conflict (listing_id, buyer_id) do update
    set intent = case when excluded.intent = 'buy' then 'buy' else e.intent end,
        status = case when e.status = 'closed' then 'open' else e.status end,
        updated_at = now()
  returning e.id into v_id;

  insert into public.messages (enquiry_id, sender_id, sender_role, body, status)
  values (v_id, v_uid, 'buyer', left(trim(p_body), 2000), 'pending');
  return v_id;
end $$;

-- Reply in an existing conversation (buyer → reviewed by admin; seller/admin → delivered).
create or replace function public.send_message(p_enquiry bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_buyer uuid;
  v_seller uuid;
  v_state text;
  v_role text;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 1 then raise exception 'Please write a message.'; end if;
  select e.buyer_id, l.seller_id, e.status into v_buyer, v_seller, v_state
    from public.enquiries e join public.listings l on l.id = e.listing_id where e.id = p_enquiry;
  if v_buyer is null then raise exception 'Conversation not found.'; end if;

  if v_uid = v_buyer then v_role := 'buyer';
  elsif v_uid = v_seller and public.seller_can_see(p_enquiry) then v_role := 'seller';
  elsif public.is_admin() then v_role := 'admin';
  else raise exception 'You are not part of this conversation.';
  end if;
  if v_state = 'closed' and v_role <> 'admin' then raise exception 'This conversation has been closed.'; end if;

  insert into public.messages (enquiry_id, sender_id, sender_role, body, status)
  values (p_enquiry, v_uid, v_role, left(trim(p_body), 2000), case when v_role = 'buyer' then 'pending' else 'approved' end);
  update public.enquiries set updated_at = now() where id = p_enquiry;
end $$;

-- Admin approves or rejects a message (rejection note is shown to the sender).
create or replace function public.moderate_message(p_id bigint, p_approve boolean, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  update public.messages
     set status = case when p_approve then 'approved' else 'rejected' end,
         moderation_note = left(coalesce(p_note, ''), 500),
         reviewed_at = now()
   where id = p_id;
  update public.enquiries set updated_at = now()
   where id = (select enquiry_id from public.messages where id = p_id);
end $$;

-- ---------- 4. ORDERS (created by admin from a conversation) ----------
create table if not exists public.orders (
  id               bigint generated always as identity primary key,
  listing_id       bigint not null references public.listings(id) on delete restrict,
  seller_id        uuid not null references public.profiles(id),
  buyer_id         uuid references public.profiles(id) on delete set null,
  enquiry_id       bigint references public.enquiries(id) on delete set null,
  buyer_name       text not null default '' check (char_length(buyer_name) <= 80),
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
create index if not exists orders_buyer_idx on public.orders (buyer_id);

alter table public.orders enable row level security;
drop policy if exists "orders: admin all" on public.orders;
create policy "orders: admin all" on public.orders
  for all using (public.is_admin()) with check (public.is_admin());

-- Fill in seller/buyer and keep listing + conversation status in sync with the order.
create or replace function public.sync_listing_with_order()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select seller_id into new.seller_id from public.listings where id = new.listing_id;
    if new.enquiry_id is not null and new.buyer_id is null then
      select buyer_id into new.buyer_id from public.enquiries where id = new.enquiry_id;
    end if;
    if new.buyer_id is not null then
      select coalesce(nullif(new.buyer_name, ''), full_name), coalesce(nullif(new.buyer_whatsapp, ''), whatsapp)
        into new.buyer_name, new.buyer_whatsapp
        from public.profiles where id = new.buyer_id;
    end if;
    if new.enquiry_id is not null then
      update public.enquiries set status = 'ordered', updated_at = now() where id = new.enquiry_id;
    end if;
  end if;

  if new.status in ('awaiting_payment', 'paid', 'delivered') then
    update public.listings set status = 'reserved' where id = new.listing_id;
  elsif new.status = 'completed' then
    update public.listings set status = 'sold' where id = new.listing_id;
    if new.completed_at is null then new.completed_at := now(); end if;
  elsif new.status in ('cancelled', 'refunded') then
    update public.listings set status = 'approved' where id = new.listing_id and status = 'reserved';
    if new.enquiry_id is not null then
      update public.enquiries set status = 'open', updated_at = now() where id = new.enquiry_id;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists sync_listing_with_order on public.orders;
create trigger sync_listing_with_order before insert or update of status on public.orders
  for each row execute function public.sync_listing_with_order();

-- ---------- 5. REVIEWS (buyer ↔ seller, after a completed order) ----------
create table if not exists public.reviews (
  id           bigint generated always as identity primary key,
  order_id     bigint not null references public.orders(id) on delete cascade,
  reviewer_id  uuid not null references public.profiles(id) on delete cascade,
  reviewee_id  uuid not null references public.profiles(id) on delete cascade,
  direction    text not null check (direction in ('buyer_to_seller', 'seller_to_buyer')),
  rating       smallint not null check (rating between 1 and 5),
  comment      text not null default '' check (char_length(comment) <= 1000),
  created_at   timestamptz not null default now(),
  unique (order_id, reviewer_id)
);
create index if not exists reviews_reviewee_idx on public.reviews (reviewee_id, direction);

alter table public.reviews enable row level security;
drop policy if exists "reviews: own or admin read" on public.reviews;
create policy "reviews: own or admin read" on public.reviews
  for select using (public.is_admin() or reviewer_id = auth.uid() or reviewee_id = auth.uid());
drop policy if exists "reviews: admin delete" on public.reviews;
create policy "reviews: admin delete" on public.reviews
  for delete using (public.is_admin());

create or replace function public.submit_review(p_order bigint, p_rating int, p_comment text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  o public.orders%rowtype;
  v_reviewee uuid;
  v_dir text;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  select * into o from public.orders where id = p_order;
  if not found or o.status <> 'completed' then raise exception 'You can leave a review once the order is completed.'; end if;
  if v_uid = o.buyer_id then v_reviewee := o.seller_id; v_dir := 'buyer_to_seller';
  elsif v_uid = o.seller_id then v_reviewee := o.buyer_id; v_dir := 'seller_to_buyer';
  else raise exception 'You were not part of this order.';
  end if;
  if v_reviewee is null then raise exception 'The other account no longer exists.'; end if;
  if p_rating not between 1 and 5 then raise exception 'Rating must be 1 to 5 stars.'; end if;

  insert into public.reviews (order_id, reviewer_id, reviewee_id, direction, rating, comment)
  values (p_order, v_uid, v_reviewee, v_dir, p_rating, left(trim(coalesce(p_comment, '')), 1000))
  on conflict (order_id, reviewer_id) do update
    set rating = excluded.rating, comment = excluded.comment, created_at = now();
end $$;

-- Public reviews of the seller behind a listing (for the listing page).
create or replace function public.get_seller_reviews(p_listing bigint)
returns table (rating smallint, comment text, reviewer_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.rating, r.comment, public.short_name(p.full_name), r.created_at
  from public.reviews r
  join public.profiles p on p.id = r.reviewer_id
  where r.direction = 'buyer_to_seller'
    and r.reviewee_id = (select seller_id from public.listings
                         where id = p_listing and status in ('approved', 'reserved', 'sold'))
  order by r.created_at desc
  limit 20;
$$;

-- ---------- 6. VIEWS (run as owner; each filters to what the caller may see) ----------
drop view if exists public.public_listings;
create view public.public_listings as
select
  l.id, l.title, l.game, l.type, l.platform, l.price, l.delivery, l.description,
  l.features, l.image_url, l.images, l.status, l.created_at, l.approved_at,
  public.short_name(p.full_name) as seller_name,
  p.created_at as seller_since,
  (select count(*) from public.orders o where o.seller_id = l.seller_id and o.status = 'completed')::int
    as seller_completed_sales,
  (select round(avg(r.rating), 1) from public.reviews r
    where r.reviewee_id = l.seller_id and r.direction = 'buyer_to_seller') as seller_rating,
  (select count(*) from public.reviews r
    where r.reviewee_id = l.seller_id and r.direction = 'buyer_to_seller')::int as seller_review_count
from public.listings l
join public.profiles p on p.id = l.seller_id
where l.status in ('approved', 'reserved', 'sold');

-- My conversations (as buyer, or as seller once approved), with the other side's rating.
drop view if exists public.my_threads;
create view public.my_threads as
select
  e.id, e.listing_id, l.title as listing_title, l.price as listing_price, l.status as listing_status,
  l.image_url as listing_image, l.game as listing_game,
  case when e.buyer_id = auth.uid() then 'buyer' else 'seller' end as my_role,
  public.short_name(case when e.buyer_id = auth.uid() then ps.full_name else pb.full_name end) as other_name,
  rr.rating as other_rating, rr.cnt as other_review_count,
  e.intent, e.status, e.created_at, e.updated_at
from public.enquiries e
join public.listings l on l.id = e.listing_id
join public.profiles ps on ps.id = l.seller_id
join public.profiles pb on pb.id = e.buyer_id
left join lateral (
  select round(avg(r.rating), 1) as rating, count(*)::int as cnt
  from public.reviews r
  where r.reviewee_id = case when e.buyer_id = auth.uid() then l.seller_id else e.buyer_id end
    and r.direction = case when e.buyer_id = auth.uid() then 'buyer_to_seller' else 'seller_to_buyer' end
) rr on true
where e.buyer_id = auth.uid() or (l.seller_id = auth.uid() and public.seller_can_see(e.id));

-- My orders as buyer and as seller (no phone numbers).
drop view if exists public.my_orders;
create view public.my_orders as
select
  o.id, o.listing_id, l.title as listing_title, o.price,
  case when o.seller_id = auth.uid() then o.commission end as commission,
  case when o.seller_id = auth.uid() then o.seller_payout end as seller_payout,
  o.status, o.created_at, o.completed_at,
  case when o.seller_id = auth.uid() then 'seller' else 'buyer' end as my_role,
  public.short_name(case when o.seller_id = auth.uid() then pb.full_name else ps.full_name end) as other_name,
  exists (select 1 from public.reviews r where r.order_id = o.id and r.reviewer_id = auth.uid()) as i_reviewed
from public.orders o
join public.listings l on l.id = o.listing_id
join public.profiles ps on ps.id = o.seller_id
left join public.profiles pb on pb.id = o.buyer_id
where o.seller_id = auth.uid() or o.buyer_id = auth.uid();

-- Reviews I have received.
drop view if exists public.my_reviews;
create view public.my_reviews as
select r.id, r.order_id, r.rating, r.comment, r.direction, r.created_at,
       public.short_name(p.full_name) as reviewer_name, l.title as listing_title
from public.reviews r
join public.profiles p on p.id = r.reviewer_id
join public.orders o on o.id = r.order_id
join public.listings l on l.id = o.listing_id
where r.reviewee_id = auth.uid();

-- ---------- 7. STORAGE: listing images ----------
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

-- ---------- 8. API ACCESS ----------
-- Row Level Security (above) still decides which rows each user can see or change.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.listings, public.enquiries,
  public.messages, public.orders, public.reviews to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

revoke all on public.public_listings, public.my_threads, public.my_orders, public.my_reviews from anon, authenticated;
grant select on public.public_listings to anon, authenticated;
grant select on public.my_threads, public.my_orders, public.my_reviews to authenticated;

revoke execute on function public.start_enquiry(bigint, text, text), public.send_message(bigint, text),
  public.moderate_message(bigint, boolean, text), public.submit_review(bigint, int, text) from public, anon;
grant execute on function public.start_enquiry(bigint, text, text), public.send_message(bigint, text),
  public.moderate_message(bigint, boolean, text), public.submit_review(bigint, int, text) to authenticated;
grant execute on function public.get_seller_reviews(bigint) to anon, authenticated;
grant execute on function public.is_admin(), public.is_staff(), public.short_name(text),
  public.enquiry_buyer(bigint), public.enquiry_seller(bigint), public.seller_can_see(bigint) to anon, authenticated;

-- ---------- 9. DATA UPGRADES ----------
-- Move v1 single cover images into the images list.
update public.listings set images = array[image_url]
 where image_url is not null and cardinality(images) = 0;

-- Make sure team accounts that already exist are admins.
insert into public.profiles (id, full_name, role)
select id, coalesce(raw_user_meta_data->>'full_name', ''), 'admin'
from auth.users where public.is_team_email(email)
on conflict (id) do update set role = 'admin';

-- =====================================================================
-- To make some OTHER account an admin later:
--   update public.profiles set role = 'admin'
--   where id = (select id from auth.users where lower(email) = lower('THEIR-EMAIL'));
-- To add a team email permanently, edit is_team_email() above and re-run this file.
-- =====================================================================
