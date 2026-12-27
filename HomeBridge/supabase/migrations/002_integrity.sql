-- Run once, after 001_homebridge.sql, in the Supabase SQL editor.
-- Three integrity fixes. Each is reversible and none touches existing rows.

-- 1. Overlapping viewing slots.
-- The unique key below only caught an identical start_time, so 13:00-15:00 and
-- 13:30-14:30 could both be published on one property and booked by two
-- different students. An exclusion constraint compares the whole time range.
-- Scoped by viewing_type, which keeps the existing behaviour of allowing a
-- virtual and an in-person viewing at the same instant.
-- Restricted to live rows, so a removed slot no longer reserves its time
-- forever: republishing the same time after remove_slot() used to fail with
-- 23505 and the error told the landlord to refresh.
create extension if not exists btree_gist;
alter table public.viewing_slots
 drop constraint viewing_slots_property_id_start_time_viewing_type_key;
alter table public.viewing_slots add constraint viewing_slots_no_overlap
 exclude using gist (
  property_id with =,
  viewing_type with =,
  tstzrange(start_time, end_time) with &&
 ) where (not removed);

-- 2. Attribute a cancellation.
-- cancel_booking() accepts either participant, by design: a landlord who
-- cannot make a viewing has to be able to call it off. But the row recorded
-- only 'cancelled', so a student had no way to tell their own cancellation
-- from the landlord's, and the product has no notifications.
-- These two columns are what any notice to the student has to be built on.
alter table public.bookings add column cancelled_by uuid references public.profiles(id);
alter table public.bookings add column cancelled_at timestamptz;
create or replace function public.cancel_booking(p_booking uuid) returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; s public.viewing_slots;
begin
 select * into b from public.bookings where id=p_booking for update;
 if b.id is null or not (b.student_id=auth.uid() or exists(select 1 from public.properties p where p.id=b.property_id and p.landlord_id=auth.uid())) or auth.uid() is null then raise exception 'Not permitted' using errcode='42501'; end if;
 select * into s from public.viewing_slots where id=b.slot_id;
 if b.status<>'confirmed' or s.start_time<=now() then raise exception 'Only upcoming confirmed bookings may be cancelled'; end if;
 update public.bookings set status='cancelled', cancelled_by=auth.uid(), cancelled_at=now() where id=b.id;
end; $$;
create or replace function public.my_appointments() returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'status',b.status,'property_id',p.id,'title',p.title,'address',p.address,
 'start_time',s.start_time,'end_time',s.end_time,'viewing_type',s.viewing_type,
 'meeting_url',case when b.status<>'cancelled' then s.meeting_url else null end,
 'cancelled_by',b.cancelled_by,'cancelled_at',b.cancelled_at,
 'student_name',pr.full_name,'student_email',pr.email) order by s.start_time),'[]'::jsonb)
 from public.bookings b join public.properties p on p.id=b.property_id join public.viewing_slots s on s.id=b.slot_id join public.profiles pr on pr.id=b.student_id
 where b.student_id=auth.uid() or p.landlord_id=auth.uid(); $$;

-- 3. Let a landlord retire a listing.
-- There is no way to delete one: authenticated holds insert, select and update
-- on public.properties and no delete, and there is no DELETE route. A hard
-- delete is also the wrong answer, because viewing_slots.property_id and
-- bookings.property_id have no ON DELETE action, so any listing that was ever
-- viewed cannot be removed without destroying appointment history.
-- 'archived' reuses the paths that already exist: available_slots() and
-- book_viewing() both require status='active', GET /api/properties filters on
-- it, and property_read still shows the listing to its landlord and to anyone
-- holding a booking, so past appointments keep their title and address.
alter table public.properties drop constraint properties_status_check;
alter table public.properties add constraint properties_status_check
 check (status in ('active','unavailable','archived'));
