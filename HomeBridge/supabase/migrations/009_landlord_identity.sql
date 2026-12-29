-- Run once, after 008_contact_window.sql, in the Supabase SQL editor.
--
-- THE ASYMMETRY AT THE CENTRE OF THIS PRODUCT.
--
-- RabbitNest takes a student, often newly arrived in a country she does not
-- know, and sends her alone to a private address to meet someone she has never
-- met. The moment she books, the landlord learns her full name and her email
-- address. She learns a street address and a time. She learns nothing whatever
-- about the person who will open the door.
--
-- Four migrations have now worked on what the landlord may keep of her: 007
-- took her details back on cancellation and stopped storing her name in his
-- inbox, 008 put a clock on the rest. Not one of them has given her the thing
-- she needs most, which is the name of the person she is about to be alone
-- with. This migration closes that, and it closes it by making the rule
-- symmetric rather than by inventing a new one.
--
-- THE PRECEDENT THIS GENERALISES. 007 already conceded the principle in one
-- narrow place and said so in a comment: when the LANDLORD cancels a viewing,
-- the notice sent to the student still carries the landlord's name, "because
-- this product never tells a student who the landlord is anywhere else and
-- that is its own, separately reported, problem". That was an exception
-- written by hand. After this migration it is a consequence of the rule, and
-- part C explains why the exception falls out of the rule exactly where 007
-- put it by hand. Nothing in 007's notice wording changes.
--
--
-- WHO LEARNS WHAT, AND WHEN. Decided, not routed around.
--
-- Showing a landlord's full name to anyone who clicks is not obviously right:
-- a listing is public, it already carries a street address in a public column,
-- and a full name beside an address on a page anyone can scrape is a different
-- object from a name spoken at a door. So the answer is in two tiers, and the
-- line between them is the booking.
--
--   BEFORE BOOKING, to anyone who can see the listing, including a visitor who
--   has never signed in: the first word of the owner's name, the month their
--   account was opened, and how many active listings they have. Enough to
--   address a person and to notice that a "private owner" is running eleven
--   listings. Not a search key: no surname, no email.
--
--   AFTER BOOKING, to the student who booked and to nobody else: the owner's
--   full name and email address. The same two fields he gets about her, from
--   the same instant, under the same clause, for the same length of time.
--
--   AFTER CANCELLATION: withdrawn at once, in both directions, by the same
--   clause. What she keeps is the cancellation notice, which names him when he
--   was the one who called it off. See part C.
--
--   AFTER THE WINDOW ELAPSES, 30 days from the slot's end: withdrawn in both
--   directions, by the same clause and the same clock. Not a second rule: the
--   literal mirror of 008's, so the two can never drift apart.
--
-- THE UNIT, and why not the other two. A full name before booking is the
-- doxxing harm above. A "verified but withheld" identity is the answer this
-- product cannot honestly give: there is no identity verification here and
-- none is being designed. No service-role key, no edge function, no document
-- upload, no payment rail, nothing to check a name against. A badge saying
-- "verified" with nothing behind it is worse than no badge, because it lends a
-- stranger trust the product has not earned and cannot withdraw. Real
-- verification is out of scope and is said to be out of scope. Mutual,
-- bounded, unverified identity is in scope, and is what this builds.
--
-- THE HARM I CHOSE. Booking a viewing costs nothing and the listings are
-- public, so from today anyone willing to reserve a slot can read a private
-- individual's full name and email address, and can do it at scale across many
-- listings. That is a real harm to landlords and I am choosing it knowingly.
-- I choose it because the harm on the other side falls on the person with less
-- power and no recourse: a student standing at a stranger's door who cannot
-- name him, cannot tell a friend who she is meeting, cannot look him up, and
-- cannot report him afterwards to anyone, while he has had her name and email
-- since the moment she booked. The product already imposes exactly this
-- exposure on her without asking, so imposing it on him is not a new kind of
-- harm, it is the end of an unearned exemption. The harm is bounded three
-- ways and the bounds are the same ones that bound hers: a booking is a
-- record with his listing and her identity attached, so harvesting is not
-- anonymous; cancellation withdraws it at once; and the 30-day clock withdraws
-- it whatever anybody presses. What remains unbounded is that he cannot stop
-- a student booking, which is also true of her, and the honest mitigation for
-- both is a rate or reputation rule that this product does not have. Listed in
-- part D rather than claimed.
--
-- This adds no table, so it adds no row-level security policy, and it deletes
-- no row. It adds one function, which carries its own revoke-and-grant pair
-- under 007's rule, and it rewrites one.


-- =============================================================================
-- A. Before booking: the public tier.
-- =============================================================================
-- public.properties already grants SELECT on landlord_id to anon, so which
-- listings belong to one owner is public today and the count below reveals
-- nothing that is not already derivable. The first name and the account month
-- are new.
--
-- The visibility test repeats the property_read policy by hand, deliberately.
-- This function is SECURITY DEFINER, so row-level security does not run inside
-- it, and a function that reads profiles for any property id at all would be a
-- way to walk the owner of an unlisted or retired home. The three arms are
-- exactly property_read's: the listing is active, or the reader owns it, or
-- the reader has a booking at it.
--
-- WHAT "GIVEN NAME" HERE REALLY IS, said plainly because this product is for
-- international students and the shortcut below is wrong for a great many of
-- them. profiles has one full_name column and the sign-up form asks for one
-- name. split_part(full_name,' ',1) is therefore not "the given name", it is
-- "the first word the owner typed". For a name written family-name-first,
-- which is the ordinary way to write a Vietnamese, Chinese or Korean name,
-- that word is the family name. It is still the word that person wrote first
-- about themselves, and it is still better than nothing, but it is not what a
-- comment calling it a first name would imply. The honest fix is a separate
-- given-name field on profiles and a second box on the sign-up form, which is
-- a change to a table and a form the project owner owns; it is reported rather
-- than guessed at here.
-- CREATE OR REPLACE rather than CREATE, found by running this file twice
-- against the live local database: a plain CREATE answers
--   ERROR: function "listing_owner" already exists with same argument types
-- and leaves the rest of the migration unapplied. 007 and 008 are both
-- re-runnable and this file now is too, which matters because the only person
-- who can apply it to the real project has never replied and may well paste it
-- more than once.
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
 select nullif(split_part(pr.full_name,' ',1),''),
  date_trunc('month',pr.created_at)::date,
  (select count(*)::integer from public.properties p2
    where p2.landlord_id=pr.id and p2.status='active')
 from public.properties p join public.profiles pr on pr.id=p.landlord_id
 where p.id=p_property
  and (p.status='active' or p.landlord_id=auth.uid() or public.has_booking(p.id)); $$;
revoke execute on function public.listing_owner(uuid) from public;
grant execute on function public.listing_owner(uuid) to anon,authenticated;


-- =============================================================================
-- B. After booking: the mirror, in the same place and the same clause.
-- =============================================================================
-- Five fields are added beside the five 007 and 008 added about the student,
-- and each is the literal mirror of its opposite number:
--
--   landlord_name, landlord_email            his two fields, under the gate.
--   landlord_contact_withdrawn               the STUDENT cannot read them. It
--                                            describes her access, not the
--                                            reader's, so he sees it true on a
--                                            cancelled booking and still reads
--                                            his own name, exactly as she does
--                                            with student_contact_withdrawn.
--   landlord_contact_withdrawn_reason        'cancelled', 'retention_elapsed'
--                                            or null, same precedence:
--                                            'cancelled' wins when both hold.
--   landlord_contact_until                   when her window closes, or null
--                                            once it has and on a cancelled
--                                            booking, where there is no
--                                            window.
--
-- The two gates are written out in full rather than factored into a helper.
-- That is a deliberate choice against DRY: a shared helper would take the
-- booking and the slot and return one boolean, and the moment anyone wanted
-- the two sides to differ they would add a parameter to it and the symmetry
-- would be a runtime argument instead of a readable fact. Side by side in one
-- expression, the only thing that differs between the student's gate and the
-- landlord's is which of the two ids is compared with auth.uid(), and that can
-- be checked by eye in a diff.
create or replace function public.my_appointments() returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'status',b.status,'property_id',p.id,
 'title',coalesce(b.property_title,p.title),'address',coalesce(b.property_address,p.address),
 'current_title',p.title,'current_address',p.address,
 'start_time',s.start_time,'end_time',s.end_time,'viewing_type',s.viewing_type,
 'meeting_url',case when b.status<>'cancelled' then s.meeting_url else null end,
 'cancelled_by',b.cancelled_by,'cancelled_at',b.cancelled_at,
 -- Her identity, to him. Unchanged from 008, to the character.
 'student_name',case when b.student_id=auth.uid() or (b.status<>'cancelled' and s.end_time+interval '30 days'>now()) then pr.full_name else null end,
 'student_email',case when b.student_id=auth.uid() or (b.status<>'cancelled' and s.end_time+interval '30 days'>now()) then pr.email else null end,
 'student_contact_withdrawn',(b.status='cancelled' or s.end_time+interval '30 days'<=now()),
 'student_contact_withdrawn_reason',case when b.status='cancelled' then 'cancelled'
  when s.end_time+interval '30 days'<=now() then 'retention_elapsed' else null end,
 'student_contact_until',case when b.status='cancelled' or s.end_time+interval '30 days'<=now() then null
  else s.end_time+interval '30 days' end,
 -- His identity, to her. The same four lines with p.landlord_id where
 -- b.student_id stood and lo.* where pr.* stood. Nothing else differs.
 'landlord_name',case when p.landlord_id=auth.uid() or (b.status<>'cancelled' and s.end_time+interval '30 days'>now()) then lo.full_name else null end,
 'landlord_email',case when p.landlord_id=auth.uid() or (b.status<>'cancelled' and s.end_time+interval '30 days'>now()) then lo.email else null end,
 'landlord_contact_withdrawn',(b.status='cancelled' or s.end_time+interval '30 days'<=now()),
 'landlord_contact_withdrawn_reason',case when b.status='cancelled' then 'cancelled'
  when s.end_time+interval '30 days'<=now() then 'retention_elapsed' else null end,
 'landlord_contact_until',case when b.status='cancelled' or s.end_time+interval '30 days'<=now() then null
  else s.end_time+interval '30 days' end)
 order by s.start_time),'[]'::jsonb)
 from public.bookings b join public.properties p on p.id=b.property_id join public.viewing_slots s on s.id=b.slot_id
 join public.profiles pr on pr.id=b.student_id
 join public.profiles lo on lo.id=p.landlord_id
 where b.student_id=auth.uid() or p.landlord_id=auth.uid(); $$;
revoke execute on function public.my_appointments() from public;
grant execute on function public.my_appointments() to authenticated;
commit;


-- =============================================================================
-- C. The notice 007 made an exception for is now a consequence of the rule.
-- =============================================================================
-- No wording changes here and none is needed. Work the four notice kinds
-- against part B and the exception lands where 007 put it by hand:
--
--   booking_confirmed  to him. Her name is not in it, by 007. Correct: the
--                      booking stands, so he reads her name on the
--                      appointments page, which is the one place that can take
--                      it back again.
--   booking_completed  to her. His name is not in it. Correct for the same
--                      reason read the other way: the booking stands, so part
--                      B hands her his name and email on her own appointments
--                      page.
--   listing_retired    to her. Same: the booking is still confirmed, the
--                      viewing has not been cancelled, part B applies.
--   booking_cancelled  to her, when HE cancelled. His name IS in it, and must
--                      be, because this is the one kind whose own event makes
--                      part B withhold him. A notice telling her a viewing is
--                      off, from a person she can no longer look up, is the
--                      exact case 007 wrote by hand. It now follows from the
--                      rule.
--
-- There is one asymmetry left standing on purpose and it is worth naming
-- rather than smoothing over, because the opposite notice does not carry a
-- name: when SHE cancels, the landlord is told "The student cancelled", not
-- who. That is not an oversight of 007's and it is not fixed here. A stored
-- notice is the recipient's own copy of a fact they were given at the time;
-- the projection in part B is a live read of someone else's account record.
-- She needs the copy because she is the one being sent to an address, and she
-- is the one who cannot leave. He is not going anywhere, and the booking row
-- keeps her student_id either way, which part D of 008 already lists as an
-- absence. If anyone disagrees, the change is one string in 007's
-- cancel_booking and nothing else in the product depends on it.


-- =============================================================================
-- D. What this does not do.
-- =============================================================================
-- * It does not verify that the name is his. Nothing in this product can. See
--   the head of this file: there is no service-role key, no edge function and
--   no third party to ask, and a verification badge with nothing behind it
--   would be a worse answer than this one.
-- * It does not stop a student harvesting landlord names and emails by booking
--   viewings she does not attend, and that is the harm chosen above. The
--   bounds on it are cancellation, the 30-day clock, and the fact that a
--   booking carries her own identity. There is no rate limit on bookings per
--   student in the database, and adding one is a change to the authorization
--   model rather than a projection change, so it is reported and not slipped
--   in here.
-- * It does not stop either party writing the other's name down during the
--   window. No projection can. The claim is exactly as bounded as 008's: the
--   product stops showing it.
-- * It does not log the withdrawal, in either direction. Logging is still the
--   same untouched absence it was two migrations ago.
-- * It does not reach auth.audit_log_entries, which keeps plain email
--   addresses for both parties. Nothing in the public schema can.
-- * It does not put a window on bookings.student_id, which 008 listed and
--   which is still open. Note that there is no matching exposure the other
--   way: a student can read properties.landlord_id, but she could already,
--   because that column is granted to anon on every active listing.
-- * It does not give either party any way to reach the other inside the
--   window. There is still no messaging channel, which is the whole reason
--   008's window exists at all.
--
-- On the law, stated narrowly and unchanged from 007 and 008. PIPEDA
-- Schedule 1 clause 4.5.3 says information no longer needed "should be
-- destroyed, erased, or made anonymous", and section 5(2) of the Act says
-- "should" marks a recommendation, not an obligation, so the obligation is to
-- have a procedure. Whether PIPEDA reaches this product at all is unresolved:
-- the Act governs commercial activity and RabbitNest takes no payments.
-- Nothing here says the product is unlawful. Note also that this migration
-- increases what the product discloses rather than reducing it, and PIPEDA's
-- consent principles are the ones that bear on that; they are not analysed
-- here, and the reason the disclosure is defensible is the one argued above on
-- its merits, not a reading of the Act.

-- Verification, to run after this migration.
--   As the student, on a confirmed booking:
--     select jsonb_pretty(public.my_appointments());
--   landlord_name and landlord_email should be her landlord's, and
--   landlord_contact_until should be 30 days after the slot's end_time. On a
--   cancelled booking, or one whose slot ended more than 30 days ago, both
--   should be null.
--   As anyone at all, signed in or not:
--     select * from public.listing_owner('<an active listing id>');
--   should answer one row with a first word, a month and a count, and
--     select * from public.listing_owner('<an unavailable listing id>');
--   should answer no rows unless the caller owns it or has booked at it.
