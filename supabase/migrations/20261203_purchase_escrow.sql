-- Buyer requests require seller acceptance before an order is created.
-- Order discussions are private between GThrift and one order participant.

alter table public.enquiries drop constraint if exists enquiries_status_check;
alter table public.enquiries add constraint enquiries_status_check
  check (status in ('open', 'seller_pending', 'seller_declined', 'ordered', 'closed'));

alter table public.orders drop constraint if exists orders_status_check;
update public.orders set status = 'payment_verified' where status = 'paid';
alter table public.orders add constraint orders_status_check
  check (status in (
    'awaiting_payment', 'item_submitted', 'item_verified', 'buyer_paid',
    'payment_verified', 'delivered', 'buyer_approved', 'completed',
    'cancelled', 'refunded'
  ));
drop policy if exists "orders: admin all" on public.orders;
drop policy if exists "orders: admin read" on public.orders;
create policy "orders: admin read" on public.orders
 for select using (public.is_admin());
drop policy if exists "orders: admin update" on public.orders;
create policy "orders: admin update" on public.orders
 for update using (public.is_admin()) with check (public.is_admin());

create or replace function public.seller_can_see(eid bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enquiries e
    where e.id = eid and e.intent = 'buy' and e.status = 'seller_pending'
  ) or exists (
    select 1 from public.messages
    where enquiry_id = eid and sender_role = 'buyer' and status = 'approved'
  );
$$;

create or replace function public.start_enquiry(p_listing bigint, p_intent text, p_body text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_seller uuid;
  v_listing_status text;
  v_enquiry_status text;
  v_id bigint;
  v_body text := trim(coalesce(p_body, ''));
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if p_intent not in ('question', 'buy') then raise exception 'Invalid request.'; end if;
  if p_intent = 'question' and char_length(v_body) < 2 then raise exception 'Please write a message.'; end if;

  select seller_id, status into v_seller, v_listing_status
    from public.listings where id = p_listing;
  if v_seller is null then raise exception 'Listing not found.'; end if;
  if v_seller = v_uid then raise exception 'This is your own listing.'; end if;
  if v_listing_status <> 'approved' then raise exception 'This listing is not available right now.'; end if;

  select status into v_enquiry_status
    from public.enquiries where listing_id = p_listing and buyer_id = v_uid;
  if p_intent = 'buy' and v_enquiry_status = 'seller_pending' then
    raise exception 'Your purchase request is already waiting for the seller.';
  end if;
  if p_intent = 'buy' and v_enquiry_status = 'ordered' then
    raise exception 'An order already exists for this listing.';
  end if;

  insert into public.enquiries as e (listing_id, buyer_id, intent, status)
  values (p_listing, v_uid, p_intent, case when p_intent = 'buy' then 'seller_pending' else 'open' end)
  on conflict (listing_id, buyer_id) do update
    set intent = case when excluded.intent = 'buy' then 'buy' else e.intent end,
        status = case
          when excluded.intent = 'buy' and e.status in ('seller_declined', 'closed', 'open') then 'seller_pending'
          when e.status = 'closed' then 'open'
          else e.status
        end,
        updated_at = now()
  returning e.id into v_id;

  if p_intent = 'buy' then
    insert into public.messages (enquiry_id, sender_id, sender_role, body, status)
    values (v_id, v_uid, 'buyer',
      left(coalesce(nullif(v_body, ''), 'Purchase request sent to the seller.'), 2000), 'approved');
  else
    insert into public.messages (enquiry_id, sender_id, sender_role, body, status)
    values (v_id, v_uid, 'buyer', left(v_body, 2000), 'pending');
  end if;
  return v_id;
end $$;

create or replace function public.respond_to_purchase_request(p_enquiry bigint, p_accept boolean)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_buyer uuid;
  v_seller uuid;
  v_listing bigint;
  v_listing_status text;
  v_request_status text;
  v_order bigint;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if p_accept is null then raise exception 'Choose whether to accept or decline.'; end if;
  select e.buyer_id, e.listing_id, e.status, l.seller_id, l.status
    into v_buyer, v_listing, v_request_status, v_seller, v_listing_status
    from public.enquiries e
    join public.listings l on l.id = e.listing_id
    where e.id = p_enquiry
    for update of e, l;
  if v_buyer is null then raise exception 'Purchase request not found.'; end if;
  if v_seller <> auth.uid() then raise exception 'Only the listing seller can respond.'; end if;
  if v_request_status <> 'seller_pending' then raise exception 'This request has already been answered.'; end if;

  if not p_accept then
    update public.enquiries set status = 'seller_declined', updated_at = now() where id = p_enquiry;
    return null;
  end if;

  if v_listing_status <> 'approved' then raise exception 'This listing is no longer available.'; end if;
  insert into public.orders (listing_id, enquiry_id, buyer_id, price)
    select l.id, p_enquiry, v_buyer, l.price
    from public.listings l where l.id = v_listing
    returning id into v_order;
  update public.enquiries set status = 'ordered', updated_at = now() where id = p_enquiry;
  return v_order;
end $$;

create table if not exists public.order_messages (
  id              bigint generated always as identity primary key,
  order_id        bigint not null references public.orders(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  sender_role     text not null check (sender_role in ('buyer', 'seller', 'admin')),
  audience_role   text not null check (audience_role in ('buyer', 'seller')),
  body            text not null default '' check (char_length(body) <= 2000),
  attachment_path text not null default '' check (char_length(attachment_path) <= 500),
  created_at      timestamptz not null default now(),
  check (char_length(body) > 0 or attachment_path <> '')
);
create index if not exists order_messages_order_audience_idx
  on public.order_messages (order_id, audience_role, created_at);
alter table public.order_messages enable row level security;
drop policy if exists "order messages: private participant read" on public.order_messages;
create policy "order messages: private participant read" on public.order_messages
  for select using (public.is_admin() or (
    (audience_role = 'buyer' and exists (
      select 1 from public.orders o where o.id = order_id and o.buyer_id = auth.uid()
    )) or
    (audience_role = 'seller' and exists (
      select 1 from public.orders o where o.id = order_id and o.seller_id = auth.uid()
    ))
  ));

create or replace function public.order_participant(p_order bigint, p_audience text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.orders o
    where o.id = p_order and (
      (p_audience = 'buyer' and o.buyer_id = auth.uid()) or
      (p_audience = 'seller' and o.seller_id = auth.uid())
    )
  );
$$;
drop policy if exists "order messages: private participant read" on public.order_messages;
create policy "order messages: private participant read" on public.order_messages
  for select using (public.order_participant(order_id, audience_role));

create or replace function public.send_order_message(
  p_order bigint, p_audience text, p_body text, p_attachment_path text default ''
)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_buyer uuid;
  v_seller uuid;
  v_role text;
  v_path text := coalesce(p_attachment_path, '');
  v_body text := trim(coalesce(p_body, ''));
  v_id bigint;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if p_audience not in ('buyer', 'seller') then raise exception 'Invalid conversation.'; end if;
  if char_length(v_body) > 2000 or (v_body = '' and v_path = '') then
    raise exception 'Write a message or attach an image.';
  end if;
  select buyer_id, seller_id into v_buyer, v_seller from public.orders where id = p_order;
  if v_buyer is null then raise exception 'Order not found.'; end if;
  if public.is_admin() then
    v_role := 'admin';
  elsif v_uid = v_buyer and p_audience = 'buyer' then
    v_role := 'buyer';
  elsif v_uid = v_seller and p_audience = 'seller' then
    v_role := 'seller';
  else
    raise exception 'You cannot access this order conversation.';
  end if;
  if v_path <> '' and v_path !~* (
    '^' || p_order::text || '/' || p_audience || '/' || v_uid::text || '/[^/]+\.(jpg|jpeg|png|webp)$'
  ) then raise exception 'Invalid attachment path.'; end if;

  insert into public.order_messages (order_id, sender_id, sender_role, audience_role, body, attachment_path)
  values (p_order, v_uid, v_role, p_audience, v_body, v_path)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.buyer_mark_paid(p_order bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if not exists (
    select 1 from public.orders o
    join public.order_messages m on m.order_id = o.id
    where o.id = p_order and o.buyer_id = auth.uid()
      and o.status = 'item_verified' and m.audience_role = 'buyer'
      and m.sender_role = 'buyer' and m.attachment_path <> ''
  ) then raise exception 'Attach your payment screenshot in the GThrift chat before submitting payment.'; end if;
  update public.orders set status = 'buyer_paid'
    where id = p_order and buyer_id = auth.uid() and status = 'item_verified';
  if not found then raise exception 'This order is not awaiting your payment.'; end if;
end $$;

create or replace function public.buyer_confirm_delivery(p_order bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  update public.orders set status = 'buyer_approved'
    where id = p_order and buyer_id = auth.uid() and status = 'delivered';
  if not found then raise exception 'This order is not awaiting your approval.'; end if;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-private', 'order-private', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "order images: participant upload" on storage.objects;
create policy "order images: participant upload" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'order-private'
    and (storage.foldername(name))[3] = auth.uid()::text
    and case
      when (storage.foldername(name))[1] ~ '^[0-9]+$'
        then public.order_participant(((storage.foldername(name))[1])::bigint, (storage.foldername(name))[2])
      else false
    end
  );
drop policy if exists "order images: participant read" on storage.objects;
create policy "order images: participant read" on storage.objects
  for select to authenticated using (
    bucket_id = 'order-private'
    and case
      when (storage.foldername(name))[1] ~ '^[0-9]+$'
        then public.order_participant(((storage.foldername(name))[1])::bigint, (storage.foldername(name))[2])
      else false
    end
  );

revoke all on public.order_messages from anon, authenticated;
grant select on public.order_messages to authenticated;
revoke execute on function public.respond_to_purchase_request(bigint, boolean),
  public.send_order_message(bigint, text, text, text),
  public.buyer_mark_paid(bigint), public.buyer_confirm_delivery(bigint),
  public.order_participant(bigint, text)
  from public, anon;
grant execute on function public.respond_to_purchase_request(bigint, boolean),
  public.send_order_message(bigint, text, text, text),
  public.buyer_mark_paid(bigint), public.buyer_confirm_delivery(bigint),
  public.order_participant(bigint, text) to authenticated;
