-- 018_withdrawn_public.sql
-- Two surfaces stop reading a placeholder as though it were a person's answer.
--
-- THIS IS NOT THE LISTING-RETIREMENT CHANGE. ROUND-LEAVING.md section 5 item 2
-- proposes a different 018: one that would make a withdrawn owner's listings
-- unbookable. That is the owner's decision and not a round's, 012 part D says
-- in writing that conflating withdrawal with retirement "would be a surprise",
-- and /privacy promises the opposite to the person in the words "Taking your
-- name back is not taking your homes off the site". NOTHING IN THIS FILE
-- CHANGES WHAT CAN BE BOOKED. A withdrawn owner's listings stay active,
-- stay published with their addresses, and stay bookable exactly as before.
-- No policy, no grant, no table and no column is added by this file.
--
-- WHAT WITHDRAWAL WRITES, measured on the running stack in ROUND-LEAVING.md
-- and re-measured here against the schema: 012 sets exactly three columns of
-- one row, full_name to 'Withdrawn account', email to a placeholder at
-- @withdrawn.invalid which RFC 2606 reserves so that nothing can ever be
-- delivered there, and withdrawn_at to now(). Nothing else in the database
-- moves. Both of the defects below are downstream readers of those three
-- columns that were written before the columns could hold a placeholder.
--
-- THE TWO SIGNALS ARE DELIBERATELY DIFFERENT AND THE ASYMMETRY IS THE POINT.
-- 012 part A is explicit that withdrawn_at records THAT THE PROCEDURE RAN and
-- not that the row currently holds a placeholder, because 001 grants
-- update(full_name) to authenticated and a person may type a new name
-- afterwards. 012's own procedure therefore decides by reading the name. So:
--   * Part A asks a question about A STRING, "is this word a name to show a
--     stranger", and reads the name, which is 012's own rule and is the arm
--     that keeps working for somebody who withdrew and then typed a new name.
--   * Part B asks a question about AN ACCOUNT, "can anything sent to this
--     address arrive", and reads withdrawn_at, because 001's update grant is
--     column-scoped to (full_name, preferred_timezone) and so the placeholder
--     EMAIL cannot be typed back by its owner. Once the procedure has run, the
--     address is a placeholder for good, whatever the name says.
-- Keying part B on the name was what the client did until this file and it is
-- wrong in both directions: a person who withdraws and then renames themselves
-- keeps an undeliverable address and loses the row that says so, and a person
-- who simply types "Withdrawn account" into their own profile gets the row
-- without having withdrawn anything.


-- =============================================================================
-- A. A stranger is no longer introduced to an owner called "Withdrawn".
-- =============================================================================
-- MEASURED, with no token at all, which is a student browsing before she has
-- signed up: GET /api/properties/:id/owner answered
--   {"given_name":"Withdrawn","member_since":"2026-12-01","active_listings":1}
-- That is listing_owner() taking split_part(full_name,' ',1) of a placeholder.
-- The page renders it under "Listed by" on the panel headed "What RabbitNest
-- knows about this owner", which is the panel a student reads to decide
-- whether to travel to a stranger's address. "Withdrawn" is not that person's
-- given name, was never anybody's given name, and the page carries no
-- explanation anywhere near it.
--
-- WHY NULL AND NOT A SENTENCE. The client has carried a no-name branch since
-- 009's round: client/src/public-pages.tsx renders
--   <dd>{owner.given_name || "No name given"}</dd>
-- and nullif(split_part(...),'') already answers null for a profile whose name
-- is empty, so null is a value this function has always been able to return
-- and that the page has always been able to draw. The alternative considered
-- was to explain the placeholder where it is shown. It is worse on three
-- counts: it adds new copy to a panel whose own eyebrow already promises more
-- than the three rows can keep, it would publish to every anonymous reader the
-- fact that this particular person withdrew, which no public surface says
-- today and which the product has never promised to say, and it would need a
-- fourth column on a public tier whose key set is pinned by a test precisely
-- so that it stays three. Answering null says the honest and smaller thing:
-- RabbitNest is not showing you a name here. The row stays, the layout stays,
-- no stylesheet rule is added and no new sentence is written anywhere.
--
-- 014's body restated whole, which is the house pattern since 007, with the
-- given_name expression and nothing else changed. The split_part() shortcut
-- and 009's long note about what "given name" really is for a name written
-- family-name-first are left exactly as they are: that is a separate and
-- reported defect and this file is not the place to guess at it.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

create or replace function public.listing_owner(p_property uuid)
 returns table(given_name text, member_since date, active_listings integer)
 language sql stable security definer set search_path = '' as $$
 select case when pr.full_name = 'Withdrawn account' then null
   else nullif(split_part(pr.full_name,' ',1),'') end,
  date_trunc('month',pr.created_at)::date,
  (select count(*)::integer from public.properties p2
    where p2.landlord_id=pr.id and p2.status='active')
 from public.properties p join public.profiles pr on pr.id=p.landlord_id
 where p.id=p_property
  and public.property_visible(p.status,p.landlord_id,p.id); $$;
revoke execute on function public.listing_owner(uuid) from public;
grant execute on function public.listing_owner(uuid) to anon,authenticated;


-- =============================================================================
-- B. The appointment card learns the fact instead of guessing at it.
-- =============================================================================
-- an earlier change added a row to both parties' appointment cards saying that the
-- other person's address is a placeholder and nothing sent to it can arrive.
-- That row is correct and its wording is settled. What it was keyed on was
-- not: the client recognised a withdrawn account by comparing the email to
-- '@withdrawn.invalid' AND the name to 'Withdrawn account', which is the
-- fingerprint of 012's values rather than the fact that 012 ran. Its own
-- comment said so and proposed this.
--
-- This exposes withdrawn_at through my_appointments() under EXACTLY the gate
-- that already governs the name and the email beside it, so it tells a reader
-- nothing the two fields next to it were not already telling her: when the
-- contact window is shut, the name is null, the email is null, and this is
-- null too. No new grant and no new policy: my_appointments() is already
-- SECURITY DEFINER, already granted to authenticated and nobody else, and
-- profiles.withdrawn_at is already readable by its own owner under 001's
-- policy. Nothing becomes visible to anybody who could not already read
-- "Withdrawn account" and the placeholder address on the same card.
--
-- 014 part B1's body restated whole, with one key added on each side after
-- that side's five, and the six contact_open()/contact_until() calls left
-- exactly where 014 put them. The two halves still differ only by which id is
-- compared with auth.uid(), which is 009's settled symmetry and is still
-- checkable by eye.
create or replace function public.my_appointments() returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'status',b.status,'property_id',p.id,
 'title',coalesce(b.property_title,p.title),'address',coalesce(b.property_address,p.address),
 'current_title',p.title,'current_address',p.address,
 'start_time',s.start_time,'end_time',s.end_time,'viewing_type',s.viewing_type,
 'meeting_url',case when b.status<>'cancelled' then s.meeting_url else null end,
 'cancelled_by',b.cancelled_by,'cancelled_at',b.cancelled_at,
 -- Her identity, to him.
 'student_name',case when b.student_id=auth.uid() or public.contact_open(b.status,s.end_time) then pr.full_name else null end,
 'student_email',case when b.student_id=auth.uid() or public.contact_open(b.status,s.end_time) then pr.email else null end,
 'student_contact_withdrawn',(not public.contact_open(b.status,s.end_time)),
 'student_contact_withdrawn_reason',case when b.status='cancelled' then 'cancelled'
  when public.contact_until(s.end_time)<=now() then 'retention_elapsed' else null end,
 'student_contact_until',case when not public.contact_open(b.status,s.end_time) then null
  else public.contact_until(s.end_time) end,
 -- Whether 012 ran on her account, under the same gate as her name and her
 -- address, because it is a fact about the address printed beside it.
 'student_withdrawn_at',case when b.student_id=auth.uid() or public.contact_open(b.status,s.end_time) then pr.withdrawn_at else null end,
 -- His identity, to her. The same lines with p.landlord_id where b.student_id
 -- stood and lo.* where pr.* stood. Nothing else differs.
 'landlord_name',case when p.landlord_id=auth.uid() or public.contact_open(b.status,s.end_time) then lo.full_name else null end,
 'landlord_email',case when p.landlord_id=auth.uid() or public.contact_open(b.status,s.end_time) then lo.email else null end,
 'landlord_contact_withdrawn',(not public.contact_open(b.status,s.end_time)),
 'landlord_contact_withdrawn_reason',case when b.status='cancelled' then 'cancelled'
  when public.contact_until(s.end_time)<=now() then 'retention_elapsed' else null end,
 'landlord_contact_until',case when not public.contact_open(b.status,s.end_time) then null
  else public.contact_until(s.end_time) end,
 'landlord_withdrawn_at',case when p.landlord_id=auth.uid() or public.contact_open(b.status,s.end_time) then lo.withdrawn_at else null end)
 order by s.start_time),'[]'::jsonb)
 from public.bookings b join public.properties p on p.id=b.property_id join public.viewing_slots s on s.id=b.slot_id
 join public.profiles pr on pr.id=b.student_id
 join public.profiles lo on lo.id=p.landlord_id
 where b.student_id=auth.uid() or p.landlord_id=auth.uid(); $$;
revoke execute on function public.my_appointments() from public;
grant execute on function public.my_appointments() to authenticated;
commit;


-- =============================================================================
-- WHAT THIS FILE DOES NOT DO, so that a reader does not have to infer it.
-- =============================================================================
-- * It does not retire, hide, archive or unlist anything. book_viewing() is
--   untouched and still gates on p.status<>'active' and on nothing about the
--   owner. GET /api/properties still filters on status='active' alone.
-- * It does not change one word of copy. No sentence is added, removed or
--   reworded on any surface by this file, and the appointment card's two
--   placeholder rows read byte for byte what an earlier change shipped.
-- * It does not call withdrawal deletion, and it does not make withdrawal
--   reach anything 012 left alone: auth.users.email is still the real address,
--   the person can still sign in with it, and this file reads neither.
-- * It adds no column, no table, no policy, no grant and no trigger. Two
--   function bodies are replaced and the privileges on both are restated.
--
-- HOW TO CHECK IT BY HAND, as 009 and 012 both do:
--   select * from public.listing_owner('<an active listing of a withdrawn owner>');
--     -> given_name null, member_since and active_listings unchanged
--   select jsonb_pretty(public.my_appointments());
--     -> student_withdrawn_at and landlord_withdrawn_at beside the five fields
--        each already had, null whenever the name beside them is null
