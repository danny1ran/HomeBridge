-- Run once, after 004_booking_snapshot.sql, in the Supabase SQL editor.
--
-- The product coordinates a meeting between two strangers and, until this
-- migration, told neither of them when the meeting changed. Two consequences
-- were reproduced rather than reasoned about: a cancellation was silent, so
-- either party could travel to a viewing the other had called off, and a
-- listing retired under a confirmed booking told nobody at all.
--
-- This adds in-app notices only. It sends no mail, calls no third party and
-- introduces no new secret, because nothing here can observe mail delivery:
-- email confirmation is deliberately off in the local stack. A notice is a row
-- the recipient can read in the product.
--
-- Notices are written by the same SECURITY DEFINER functions that change a
-- booking, so a notice exists exactly when the change it describes committed.
-- There is no queue and no worker to fall behind.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. Every object below is
-- created or replaced in a form that a second run can repeat, and the lock wait
-- is bounded rather than open ended.
begin;
set local lock_timeout='5s';

create table if not exists public.notifications (
 id uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 -- Who caused it. Null for anything the product itself decides.
 actor_id uuid references public.profiles(id),
 booking_id uuid references public.bookings(id),
 property_id uuid references public.properties(id),
 kind text not null check (kind in ('booking_confirmed','booking_cancelled','booking_completed','listing_retired')),
 -- The wording is stored, not derived. Same principle as 004: a notice is a
 -- record of what the recipient was told at the time, and a later edit to the
 -- listing must not reach backwards and change it.
 title text not null check (length(title) between 1 and 160),
 body text not null check (length(body) between 1 and 1000),
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists notifications_inbox on public.notifications(recipient_id, created_at desc);
create index if not exists notifications_unread on public.notifications(recipient_id) where read_at is null;

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
-- A recipient may read their own notices and may mark them read. That is all.
-- INSERT and DELETE are granted to nobody, so no client can forge a notice or
-- erase one that embarrasses them, and row-level security denies by default
-- for the commands that have no policy. Rows arrive only from the SECURITY
-- DEFINER functions below, and leave only with the profile they belong to,
-- through the ON DELETE CASCADE above.
grant select on public.notifications to authenticated;
grant update(read_at) on public.notifications to authenticated;
drop policy if exists notification_own_read on public.notifications;
create policy notification_own_read on public.notifications
 for select to authenticated using (recipient_id = auth.uid());
drop policy if exists notification_own_mark on public.notifications;
create policy notification_own_mark on public.notifications
 for update to authenticated using (recipient_id = auth.uid())
 with check (recipient_id = auth.uid());

-- One place that writes a notice, so every event records the same shape and a
-- later event type cannot forget the recipient check.
create or replace function public.add_notice(p_recipient uuid, p_actor uuid, p_booking uuid, p_property uuid, p_kind text, p_title text, p_body text)
 returns void language plpgsql security definer set search_path = '' as $$
begin
 -- Nobody is told about their own action. A feed of your own clicks teaches
 -- people to stop reading the feed, which is how a cancellation goes unread.
 if p_recipient is null or p_recipient = p_actor then return; end if;
 insert into public.notifications(recipient_id,actor_id,booking_id,property_id,kind,title,body)
 values(p_recipient,p_actor,p_booking,p_property,p_kind,left(p_title,160),left(p_body,1000));
end; $$;
revoke execute on function public.add_notice(uuid,uuid,uuid,uuid,text,text,text) from public;

-- Booking a viewing now tells the landlord a stranger is coming.
create or replace function public.book_viewing(p_slot uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.viewing_slots; p public.properties; result uuid; who text;
begin
 if auth.uid() is null or public.my_role()<>'student' then raise exception 'Student account required' using errcode='42501'; end if;
 -- Lock property before slot: all mutating functions use the same lock order.
 select p0.* into p from public.properties p0 join public.viewing_slots s0 on s0.property_id=p0.id where s0.id=p_slot for update of p0;
 select * into s from public.viewing_slots where id=p_slot for update;
 if s.id is null or s.removed or s.start_time<=now() or p.status<>'active' then raise exception 'Viewing is unavailable' using errcode='P0001'; end if;
 if p.landlord_id=auth.uid() then raise exception 'Cannot book your own property' using errcode='42501'; end if;
 insert into public.bookings(property_id,student_id,slot_id,property_title,property_address)
  values(s.property_id,auth.uid(),s.id,p.title,p.address) returning id into result;
 select full_name into who from public.profiles where id=auth.uid();
 perform public.add_notice(p.landlord_id,auth.uid(),result,p.id,'booking_confirmed',
  'A viewing was booked',
  coalesce(who,'A student')||' booked a viewing of '||p.title||' ('||s.viewing_type||'). The time and their contact details are on your appointments page.');
 return result;
exception when unique_violation then raise exception 'This slot has already been booked' using errcode='23505';
end; $$;

-- The silent cancellation. cancel_booking() accepts either participant by
-- design, and until now the other one was never told.
create or replace function public.cancel_booking(p_booking uuid) returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; s public.viewing_slots; p public.properties; who text; other uuid;
begin
 select * into b from public.bookings where id=p_booking for update;
 if b.id is null or not (b.student_id=auth.uid() or exists(select 1 from public.properties pr where pr.id=b.property_id and pr.landlord_id=auth.uid())) or auth.uid() is null then raise exception 'Not permitted' using errcode='42501'; end if;
 select * into s from public.viewing_slots where id=b.slot_id;
 if b.status<>'confirmed' or s.start_time<=now() then raise exception 'Only upcoming confirmed bookings may be cancelled'; end if;
 update public.bookings set status='cancelled', cancelled_by=auth.uid(), cancelled_at=now() where id=b.id;
 select * into p from public.properties where id=b.property_id;
 select full_name into who from public.profiles where id=auth.uid();
 other := case when auth.uid()=b.student_id then p.landlord_id else b.student_id end;
 perform public.add_notice(other,auth.uid(),b.id,p.id,'booking_cancelled',
  'A viewing was cancelled',
  coalesce(who,'The other person')||' cancelled the viewing of '||coalesce(b.property_title,p.title)||
  ' at '||coalesce(b.property_address,p.address)||'. Do not travel to it. The time is open again on the listing.');
end; $$;

-- A completed viewing is a change to the meeting too, and the student is the
-- one who did not click the button.
create or replace function public.complete_booking(p_booking uuid) returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; p public.properties;
begin
 update public.bookings b0 set status='completed' where b0.id=p_booking and b0.status='confirmed'
 and exists(select 1 from public.properties p0 where p0.id=b0.property_id and p0.landlord_id=auth.uid())
 and exists(select 1 from public.viewing_slots s0 where s0.id=b0.slot_id and s0.end_time<=now());
 if not found then raise exception 'Only the landlord can complete an ended viewing' using errcode='42501'; end if;
 select * into b from public.bookings where id=p_booking;
 select * into p from public.properties where id=b.property_id;
 perform public.add_notice(b.student_id,auth.uid(),b.id,p.id,'booking_completed',
  'A viewing was marked completed',
  'The owner marked your viewing of '||coalesce(b.property_title,p.title)||' as completed. It has moved to your past appointments.');
end; $$;

-- A listing leaving the site is not an RPC: a landlord retires one with a plain
-- UPDATE through PostgREST, so there is no function to add a line to. A trigger
-- is the only place that catches every path, including the SQL editor.
create or replace function public.notify_listing_retired() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if old.status='active' and new.status<>'active' then
  insert into public.notifications(recipient_id,actor_id,booking_id,property_id,kind,title,body)
  select b.student_id, auth.uid(), b.id, new.id, 'listing_retired',
   'A home you are viewing was taken off RabbitNest',
   left('The owner has stopped listing '||coalesce(b.property_title,new.title)||' at '||coalesce(b.property_address,new.address)||
   '. Your viewing is still booked and has not been cancelled. Check with the owner before you travel.',1000)
  from public.bookings b join public.viewing_slots s on s.id=b.slot_id
  where b.property_id=new.id and b.status='confirmed' and s.start_time>now()
  and b.student_id is distinct from auth.uid();
 end if;
 return new;
end; $$;
drop trigger if exists properties_retired on public.properties;
create trigger properties_retired after update of status on public.properties
 for each row execute function public.notify_listing_retired();
commit;
