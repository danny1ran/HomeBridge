-- A booking is an agreement about a particular home, and it was not recorded
-- as one. bookings stored only property_id, and my_appointments() read the
-- title and address live from properties, so a landlord editing a listing
-- rewrote every appointment ever made against it. Watched happen: a student's
-- confirmed viewing of "Quiet room by the escarpment trail, 77 Fictional
-- Juniper Street" became "Basement bunk, no window, 412 Other Fictional Road"
-- with no notice, and the rewrite followed the booking into her cancelled
-- history, so her permanent record became the landlord's later edit.
--
-- The fix is to write down what was agreed, at the moment it was agreed.
-- Nothing here stops a landlord editing a listing: that has to stay possible,
-- and a correction to a typo is not an attack. What changes is that the
-- correction no longer reaches backwards into someone else's record.
alter table public.bookings
 add column property_title text,
 add column property_address text;

-- Existing rows have no record of what they were booked against, and the
-- current listing is the closest honest guess. They are distinguishable from
-- new rows only in that they may already have drifted, which is why this is a
-- backfill and not a claim.
update public.bookings b
 set property_title = p.title, property_address = p.address
 from public.properties p
 where p.id = b.property_id and b.property_title is null;

create or replace function public.book_viewing(p_slot uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.viewing_slots; p public.properties; result uuid;
begin
 if auth.uid() is null or public.my_role()<>'student' then raise exception 'Student account required' using errcode='42501'; end if;
 -- Lock property before slot: all mutating functions use the same lock order.
 select p0.* into p from public.properties p0 join public.viewing_slots s0 on s0.property_id=p0.id where s0.id=p_slot for update of p0;
 select * into s from public.viewing_slots where id=p_slot for update;
 if s.id is null or s.removed or s.start_time<=now() or p.status<>'active' then raise exception 'Viewing is unavailable' using errcode='P0001'; end if;
 if p.landlord_id=auth.uid() then raise exception 'Cannot book your own property' using errcode='42501'; end if;
 -- The property row is already locked above, so this records the same listing
 -- the checks above were made against.
 insert into public.bookings(property_id,student_id,slot_id,property_title,property_address)
  values(s.property_id,auth.uid(),s.id,p.title,p.address) returning id into result;
 return result;
exception when unique_violation then raise exception 'This slot has already been booked' using errcode='23505';
end; $$;

-- Appointments now read the agreement, falling back to the listing only for
-- rows booked before this migration that the backfill could not reach. The
-- live values come too, under their own names, so a student can be told that
-- the listing has changed rather than being shown a different home as though
-- it were always that one.
create or replace function public.my_appointments() returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'status',b.status,'property_id',p.id,
 'title',coalesce(b.property_title,p.title),'address',coalesce(b.property_address,p.address),
 'current_title',p.title,'current_address',p.address,
 'start_time',s.start_time,'end_time',s.end_time,'viewing_type',s.viewing_type,
 'meeting_url',case when b.status<>'cancelled' then s.meeting_url else null end,
 'cancelled_by',b.cancelled_by,'cancelled_at',b.cancelled_at,
 'student_name',pr.full_name,'student_email',pr.email) order by s.start_time),'[]'::jsonb)
 from public.bookings b join public.properties p on p.id=b.property_id join public.viewing_slots s on s.id=b.slot_id join public.profiles pr on pr.id=b.student_id
 where b.student_id=auth.uid() or p.landlord_id=auth.uid(); $$;
