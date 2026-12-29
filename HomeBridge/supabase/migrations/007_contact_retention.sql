-- Run once, after 006_pin_required.sql, in the Supabase SQL editor.
--
-- Two things, both about who may read a student's identity.
--
-- 1. A cancelled viewing kept handing the landlord the student's name and
--    email, for ever. meeting_url was already masked on cancellation; the two
--    contact fields were not. A student who booked a viewing, thought better
--    of it and cancelled had given a stranger her name and her email address
--    with no way to take either back. Cancelling is the only withdrawal this
--    product offers, and it withdrew nothing.
--
-- 2. The EXECUTE revokes in 001 and 005 do not do what they say. See part A.
--
-- Neither part adds a table, so neither adds a row-level security policy.
-- Nothing here deletes a row.


-- =============================================================================
-- A. Make the function revokes real.
-- =============================================================================
-- 001 ends with
--   revoke execute on function public.my_role(), ... from public;
--   grant  execute on function public.my_role(), ... to authenticated;
-- and the intent is clear: anon must not reach the functions that act for a
-- signed-in person. It does not work, and the reason is not PostgreSQL's
-- default grant of EXECUTE to PUBLIC, which that revoke does remove.
--
-- A Supabase project ships with this, on the public schema, owned by postgres:
--
--   alter default privileges in schema public
--    grant all on functions to postgres, anon, authenticated, service_role;
--
-- so every function created by postgres in public is born with a *direct*
-- EXECUTE grant to anon, on top of the PUBLIC one. Read back from a real
-- Supabase database after 001 to 006:
--
--   book_viewing  acl={postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
--
-- Revoking from PUBLIC removes the entry that is not there by name. The anon
-- entry survives untouched. 001 gets this right for tables, where it writes
-- "revoke all ... from anon, authenticated" and then grants back; the function
-- lines revoke from public only.
--
-- So: revoke by name, from every role that can hold it, and then grant back
-- exactly the three sets the product needs. Only this product's own functions
-- are touched. Extension functions are deliberately left alone: btree_gist
-- installs its support functions into this schema, an index calls them, and
-- taking EXECUTE off them is a good way to break an exclusion constraint.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

do $$
declare
 sig text;
 grantee text;
begin
 foreach sig in array array[
  'public.create_profile()',
  'public.my_role()',
  'public.owns_property(uuid)',
  'public.has_booking(uuid)',
  'public.available_slots(uuid)',
  'public.book_viewing(uuid)',
  'public.cancel_booking(uuid)',
  'public.complete_booking(uuid)',
  'public.manage_slot(uuid,timestamptz,timestamptz,text,text,uuid)',
  'public.remove_slot(uuid)',
  'public.my_appointments()',
  'public.add_notice(uuid,uuid,uuid,uuid,text,text,text)',
  'public.notify_listing_retired()'
 ] loop
  execute format('revoke all on function %s from public', sig);
  foreach grantee in array array['anon', 'authenticated', 'service_role'] loop
   if exists (select 1 from pg_roles where rolname = grantee) then
    execute format('revoke all on function %s from %I', sig, grantee);
   end if;
  end loop;
 end loop;
end $$;

-- Readable by a visitor who has not signed in. available_slots() is the safe
-- projection of viewing_slots; the other two are RLS helpers that the policies
-- on properties and property_images call for anon as well as authenticated.
grant execute on function
 public.available_slots(uuid), public.owns_property(uuid), public.has_booking(uuid)
 to anon, authenticated;

-- Acting for a signed-in person. Each one checks auth.uid() itself.
grant execute on function
 public.my_role(), public.book_viewing(uuid), public.cancel_booking(uuid),
 public.complete_booking(uuid), public.manage_slot(uuid,timestamptz,timestamptz,text,text,uuid),
 public.remove_slot(uuid), public.my_appointments()
 to authenticated;

-- Granted to nobody, on purpose, and that is the whole list of them:
--   create_profile()          a trigger on auth.users
--   add_notice(...)           writes a notice; a client that could call it
--                             could forge one
--   notify_listing_retired()  a trigger on properties, and never revoked at
--                             all before now: it was created in 005 with no
--                             revoke line, so even without the default
--                             privileges above, PUBLIC held EXECUTE on it.

-- Stop the next function from arriving with the same hole. After this, a
-- function created by postgres in public is no longer born with a direct
-- EXECUTE grant to anon, authenticated and service_role.
--
-- What that does, exactly, and what it does not do. It does NOT make a new
-- function unreachable: PostgreSQL's own built-in default still grants EXECUTE
-- on it to PUBLIC, anon is part of PUBLIC, and ALTER DEFAULT PRIVILEGES cannot
-- take that away. Tried, on PostgreSQL 17:
--
--   alter default privileges in schema public revoke execute on functions from public;
--
-- leaves a new function with proacl = null, which is PUBLIC holding EXECUTE,
-- so that line is not here: it looks like a fix and is not one.
--
-- What this does is make the idiom 001 already uses correct. Measured, same
-- database, same two statements:
--
--   before: create f; revoke execute on function f from public;
--           -> acl={postgres=X,anon=X,authenticated=X,service_role=X}  anon=true
--   after:  create f; revoke execute on function f from public;
--           -> acl={postgres=X}                                        anon=false
--
-- So the rule for anything added later is unchanged and now works: write
--   revoke execute on function public.<name>(<args>) from public;
--   grant  execute on function public.<name>(<args>) to authenticated;
-- and check it with the query at the foot of this file.
--
-- Two further limits. This applies only to objects created by postgres; the
-- equivalent Supabase default for supabase_admin is still in place, so
-- anything that role creates in public is still born reachable by anon. And it
-- changes nothing about the functions that already exist, which is what the
-- block above is for.
do $$
declare grantee text;
begin
 foreach grantee in array array['anon', 'authenticated', 'service_role'] loop
  if exists (select 1 from pg_roles where rolname = grantee) then
   execute format('alter default privileges in schema public revoke execute on functions from %I', grantee);
  end if;
 end loop;
end $$;


-- =============================================================================
-- B. A cancelled viewing withdraws the student's contact details.
-- =============================================================================
-- The rule, in one line: the landlord is shown the student's name and email
-- while the viewing stands, and never again once it is called off.
--
--   confirmed  the landlord is about to let a stranger into a house, or to
--              walk into one. They need to know who is coming and how to
--              reach them if a bus is late. Shown.
--   completed  the two have met. The landlord may be about to offer the room,
--              and this product has no messaging channel to do it through, so
--              taking the email away here would strand a real conversation.
--              Shown. This is a deliberate limit of this migration and the
--              honest reading is that it is retention with no end date.
--   cancelled  the meeting will not happen. Nobody needs to reach anybody.
--              Withheld, from the moment of cancellation, permanently, and it
--              does not matter which of the two cancelled.
--
-- A student always sees their own name and email, in every state: it is theirs.
--
-- This is a projection change, not a deletion. profiles still holds the
-- student's name and email, because that is the student's own account record.
-- What changes is that the landlord's token can no longer read it. That is
-- what "withdraw" can mean here, and it is worth being exact: this is
-- pseudonymisation at the boundary, not erasure. auth.audit_log_entries keeps
-- plain email addresses that no migration in the public schema can reach.
create or replace function public.my_appointments() returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'status',b.status,'property_id',p.id,
 'title',coalesce(b.property_title,p.title),'address',coalesce(b.property_address,p.address),
 'current_title',p.title,'current_address',p.address,
 'start_time',s.start_time,'end_time',s.end_time,'viewing_type',s.viewing_type,
 'meeting_url',case when b.status<>'cancelled' then s.meeting_url else null end,
 'cancelled_by',b.cancelled_by,'cancelled_at',b.cancelled_at,
 -- The gate. Everything about who may read these two fields is here.
 'student_name',case when b.student_id=auth.uid() or b.status<>'cancelled' then pr.full_name else null end,
 'student_email',case when b.student_id=auth.uid() or b.status<>'cancelled' then pr.email else null end,
 -- So the product can say what happened rather than show two blanks.
 'student_contact_withdrawn',(b.status='cancelled')) order by s.start_time),'[]'::jsonb)
 from public.bookings b join public.properties p on p.id=b.property_id join public.viewing_slots s on s.id=b.slot_id join public.profiles pr on pr.id=b.student_id
 where b.student_id=auth.uid() or p.landlord_id=auth.uid(); $$;


-- =============================================================================
-- C. The copy of the name that 005 left in the landlord's inbox.
-- =============================================================================
-- Masking my_appointments() alone would not have worked, and this was found by
-- attacking the fix rather than by reading it. 005 writes the student's full
-- name into the body of the notice the landlord receives:
--
--   'Mai Nguyen booked a viewing of Room above the bakery (in-person). ...'
--
-- notifications has no delete grant for anyone and no path that rewrites a
-- body, so that sentence outlived the cancellation, the masking above, and any
-- withdrawal the student thought she had made. One gate is not a gate if the
-- same fact is written down on the other side of it.
--
-- So the name stops being stored. The notice says that a student booked, and
-- points at the appointments page, which is the one place that can take the
-- name back. This is a narrow, deliberate exception to 005's rule that a
-- notice's wording is stored rather than derived: that rule exists so a
-- landlord's later edit cannot rewrite someone's record, and a name the
-- recipient is no longer entitled to read is not that.
create or replace function public.book_viewing(p_slot uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.viewing_slots; p public.properties; result uuid;
begin
 if auth.uid() is null or public.my_role()<>'student' then raise exception 'Student account required' using errcode='42501'; end if;
 -- Lock property before slot: all mutating functions use the same lock order.
 select p0.* into p from public.properties p0 join public.viewing_slots s0 on s0.property_id=p0.id where s0.id=p_slot for update of p0;
 select * into s from public.viewing_slots where id=p_slot for update;
 if s.id is null or s.removed or s.start_time<=now() or p.status<>'active' then raise exception 'Viewing is unavailable' using errcode='P0001'; end if;
 if p.landlord_id=auth.uid() then raise exception 'Cannot book your own property' using errcode='42501'; end if;
 insert into public.bookings(property_id,student_id,slot_id,property_title,property_address)
  values(s.property_id,auth.uid(),s.id,p.title,p.address) returning id into result;
 perform public.add_notice(p.landlord_id,auth.uid(),result,p.id,'booking_confirmed',
  'A viewing was booked',
  'A student booked a viewing of '||p.title||' ('||s.viewing_type||'). Their name and email are on your appointments page for as long as the viewing stands.');
 return result;
exception when unique_violation then raise exception 'This slot has already been booked' using errcode='23505';
end; $$;

-- Same for a cancellation, with one asymmetry kept on purpose. When the
-- landlord calls a viewing off, the notice still carries the landlord's name,
-- because this product never tells a student who the landlord is anywhere
-- else and that is its own, separately reported, problem. When the student
-- calls it off, the landlord is told that the student did, and not who.
create or replace function public.cancel_booking(p_booking uuid) returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; s public.viewing_slots; p public.properties; who text; other uuid;
begin
 select * into b from public.bookings where id=p_booking for update;
 if b.id is null or not (b.student_id=auth.uid() or exists(select 1 from public.properties pr where pr.id=b.property_id and pr.landlord_id=auth.uid())) or auth.uid() is null then raise exception 'Not permitted' using errcode='42501'; end if;
 select * into s from public.viewing_slots where id=b.slot_id;
 if b.status<>'confirmed' or s.start_time<=now() then raise exception 'Only upcoming confirmed bookings may be cancelled'; end if;
 update public.bookings set status='cancelled', cancelled_by=auth.uid(), cancelled_at=now() where id=b.id;
 select * into p from public.properties where id=b.property_id;
 if auth.uid()=b.student_id then
  who := 'The student';
  other := p.landlord_id;
 else
  select coalesce(full_name,'The owner') into who from public.profiles where id=auth.uid();
  other := b.student_id;
 end if;
 perform public.add_notice(other,auth.uid(),b.id,p.id,'booking_cancelled',
  'A viewing was cancelled',
  who||' cancelled the viewing of '||coalesce(b.property_title,p.title)||
  ' at '||coalesce(b.property_address,p.address)||'. Do not travel to it. The time is open again on the listing.');
end; $$;

-- The notices already written. Rewriting a stored body is the thing 005 says
-- not to do, which is why this reaches only the two shapes that carry a name
-- the recipient may no longer read, and why it rebuilds them from the booking
-- rather than editing the text in place.
update public.notifications n
 set body = left('A student booked a viewing of ' || coalesce(b.property_title, p.title) ||
  ' (' || s.viewing_type ||
  '). Their name and email are on your appointments page for as long as the viewing stands.', 1000)
 from public.bookings b
 join public.properties p on p.id = b.property_id
 join public.viewing_slots s on s.id = b.slot_id
 where n.booking_id = b.id
  and n.kind = 'booking_confirmed'
  and n.recipient_id = p.landlord_id;

update public.notifications n
 set body = left('The student cancelled the viewing of ' || coalesce(b.property_title, p.title) ||
  ' at ' || coalesce(b.property_address, p.address) ||
  '. Do not travel to it. The time is open again on the listing.', 1000)
 from public.bookings b
 join public.properties p on p.id = b.property_id
 where n.booking_id = b.id
  and n.kind = 'booking_cancelled'
  and n.recipient_id = p.landlord_id
  and b.cancelled_by is distinct from p.landlord_id;
commit;


-- =============================================================================
-- D. What this does not do.
-- =============================================================================
-- * It does not delete an account and it does not claim to. Four foreign keys
--   point at profiles(id) with no ON DELETE action, and the one that matters
--   is bookings.student_id: an account with a booking, cancelled or not,
--   cannot be deleted at all. ON DELETE SET NULL was tried in an earlier round
--   and is worse than the problem: it left a publicly readable active listing
--   with no owner, which a second student then booked a viewing at.
-- * It does not reach auth.audit_log_entries, which keeps plain email
--   addresses. Nothing in the public schema can.
-- * It does not put an end date on a completed viewing's contact details.
--
-- On the law, stated carefully because it is easy to overstate. PIPEDA
-- Schedule 1, clause 4.5.3 says information no longer needed "should be
-- destroyed, erased, or made anonymous", and section 5(2) of the Act says
-- that "should" marks a recommendation, not an obligation. The obligation is
-- to have a procedure. Whether PIPEDA reaches this product at all is an open
-- question, since the Act governs commercial activity and RabbitNest takes no
-- payments. Nothing here says the product is unlawful; it says a student who
-- cancels should get her details back, which is true whoever is or is not
-- watching.

-- Verification, to run after this migration:
--   select p.proname, p.proacl::text from pg_proc p join pg_namespace n
--    on n.oid = p.pronamespace where n.nspname = 'public'
--    and p.proname in ('my_role','book_viewing','cancel_booking','complete_booking')
--    order by 1;
-- Every row should name authenticated and must not name anon.
