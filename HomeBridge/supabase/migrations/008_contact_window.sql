-- Run once, after 007_contact_retention.sql, in the Supabase SQL editor.
--
-- 007 took the student's name and email back when she cancelled. It left two
-- holes open and said so, and this migration closes both of them with one
-- clause, because they are the same hole seen from two sides.
--
--   1. A confirmed booking whose slot ended months ago still showed the
--      contact details, because the only thing that moved a booking out of
--      'confirmed' was the landlord pressing Complete, and nothing obliges him
--      to. So the withdrawal 007 shipped could be defeated by doing nothing at
--      all: never press the button and the details never go anywhere. That is
--      not a corner case, it is the default behaviour of a button nobody has
--      to press.
--
--   2. A completed viewing kept the contact details with no end date. 007
--      allowed that on the ground that the product has no messaging channel,
--      so taking the email away would strand a landlord who is about to offer
--      the room. That reason is real and it is also not a reason to keep the
--      details for ever.
--
-- Both become one rule: the landlord may read the student's name and email
-- while the viewing is coming up, and for 30 days after the viewing's slot
-- ended. After that, never again, whatever the booking's status says. A
-- cancellation still withdraws them at once, as 007 made it.
--
-- WHY 30 DAYS, AND WHICH HARM THAT CHOOSES. There are two harms and no option
-- avoids both.
--
--   Keep them for ever (what 007 did). Every student who ever stood in a
--   stranger's doorway stays in that stranger's address book permanently, and
--   there is nothing she can do about it: cancelling is the product's only
--   withdrawal and a completed viewing cannot be cancelled. The harm falls on
--   her, she cannot act on it, and it grows with every viewing she attends.
--
--   Take them away at once. A landlord who met a student on Tuesday and wants
--   to offer her the room on Thursday has no way to reach her, because this
--   product has no messaging channel. The harm falls on both of them, and it
--   falls hardest on the student, who loses a housing offer.
--
-- So: a window, and the question is only how long. The thing the window has to
-- cover is one conversation about one room, which is days. 30 days is several
-- times longer than that, which is deliberate: the cost of being slightly too
-- generous is one extra month of a name a landlord already saw in person, and
-- the cost of being too mean is a student losing a room. It is short enough
-- that it is a conversation and not an address book. The harm chosen is
-- therefore the smaller, bounded one, and it is chosen against the student's
-- interest knowingly, for the four weeks after she chose to meet the person.
--
-- A student always sees her own name and email, in every state and for ever.
-- It is hers. Nothing here changes that.
--
-- This is still pseudonymisation at the boundary, not deletion, and it is
-- still called that. profiles keeps the student's name and email because that
-- is her own account record; what this changes is who may read it through the
-- landlord's token. auth.audit_log_entries keeps plain email addresses that no
-- migration in the public schema can reach.
--
-- This adds no table, so it adds no row-level security policy, and it deletes
-- no row. It adds no function, so it needs no EXECUTE grant: 007's rule for
-- anything new still stands and nothing new arrived.


-- =============================================================================
-- The gate, in one place.
-- =============================================================================
-- Two fields are added to the projection beside the two that 007 added:
--
--   student_contact_withdrawn         unchanged in meaning: the landlord
--                                     cannot read the two fields. It describes
--                                     the landlord's access, not the reader's,
--                                     so a student sees it true on her own
--                                     cancelled booking and still reads her
--                                     own name.
--   student_contact_withdrawn_reason  'cancelled', 'retention_elapsed', or
--                                     null, so the product can say which of
--                                     the two happened instead of guessing.
--                                     'cancelled' wins when both are true: it
--                                     is the one the student acted on.
--   student_contact_until             when the window closes, or null once it
--                                     has, so a landlord can be told how long
--                                     he has rather than finding out by the
--                                     details vanishing. Null on a cancelled
--                                     booking: there is no window.
--
-- The window is measured from the slot's end_time and not from the completion,
-- precisely so that not pressing Complete buys nothing. A landlord cannot move
-- end_time to buy more either: manage_slot() refuses to edit a slot that has a
-- booking which is not cancelled, and refuses any slot whose start_time has
-- passed.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

create or replace function public.my_appointments() returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'status',b.status,'property_id',p.id,
 'title',coalesce(b.property_title,p.title),'address',coalesce(b.property_address,p.address),
 'current_title',p.title,'current_address',p.address,
 'start_time',s.start_time,'end_time',s.end_time,'viewing_type',s.viewing_type,
 'meeting_url',case when b.status<>'cancelled' then s.meeting_url else null end,
 'cancelled_by',b.cancelled_by,'cancelled_at',b.cancelled_at,
 -- The gate. Everything about who may read these two fields is in these two
 -- lines: the reader is the student herself, or the viewing has not been
 -- called off and its slot ended less than 30 days ago.
 'student_name',case when b.student_id=auth.uid() or (b.status<>'cancelled' and s.end_time+interval '30 days'>now()) then pr.full_name else null end,
 'student_email',case when b.student_id=auth.uid() or (b.status<>'cancelled' and s.end_time+interval '30 days'>now()) then pr.email else null end,
 'student_contact_withdrawn',(b.status='cancelled' or s.end_time+interval '30 days'<=now()),
 'student_contact_withdrawn_reason',case when b.status='cancelled' then 'cancelled'
  when s.end_time+interval '30 days'<=now() then 'retention_elapsed' else null end,
 'student_contact_until',case when b.status='cancelled' or s.end_time+interval '30 days'<=now() then null
  else s.end_time+interval '30 days' end)
 order by s.start_time),'[]'::jsonb)
 from public.bookings b join public.properties p on p.id=b.property_id join public.viewing_slots s on s.id=b.slot_id join public.profiles pr on pr.id=b.student_id
 where b.student_id=auth.uid() or p.landlord_id=auth.uid(); $$;


-- =============================================================================
-- C. The bucket could not delete its own files, found while attacking B's
--    neighbour.
-- =============================================================================
-- Not a retention fix, and it is here because the same round found it and it
-- cannot honestly be left out: the server now refuses to put a file that is
-- not an image on a listing, and says the file was removed, and until this
-- block that sentence was a lie.
--
-- 001 creates two policies on storage.objects for the property-images bucket,
-- insert and delete, and no select policy. The Storage API reads the object row
-- before it deletes it, so with no select policy the read finds nothing and the
-- delete is refused. Measured against a real Supabase, with the owner's own
-- token on his own file:
--
--   DELETE /storage/v1/object/property-images/<uid>/<prop>/real.png
--     -> 400 {"statusCode":"403","error":"Unauthorized","message":"Access denied"}
--   the file afterwards: still 200 in the public bucket
--
--   with the policy below, same token, same file:
--     -> 200 {"message":"Successfully deleted"}
--   the file afterwards: 400, gone
--
-- This is not only the new check's problem. DELETE /api/images/:id has always
-- deleted the property_images row first and then called remove(), and that
-- remove() has always failed, so removing a photo has always left the file in
-- a publicly readable bucket and answered the landlord with an error after the
-- row was already gone. Reported rather than discovered from the code: three
-- rounds read that route and none of them ran it.
--
-- The policy exposes nothing new. It is granted to authenticated only, not to
-- anon, and it covers only rows whose first path segment is the reader's own
-- user id, which is the same test the insert and delete policies already use.
-- The files themselves are already world readable through the public bucket
-- endpoint, which does not consult this policy at all.
do $$
begin
 if not exists (
  select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'storage' and c.relname = 'objects'
    and p.polname = 'property_image_read'
 ) then
  create policy property_image_read on storage.objects for select to authenticated
   using (bucket_id = 'property-images' and (storage.foldername(name))[1] = auth.uid()::text);
 end if;
end $$;
commit;


-- =============================================================================
-- What this does not do.
-- =============================================================================
-- * It does not delete an account, and nothing in the public schema can: four
--   foreign keys point at profiles(id) with no ON DELETE action and the one
--   that matters is bookings.student_id, so an account with any booking cannot
--   be deleted at all. ON DELETE SET NULL was tried in an earlier round and is
--   worse than the problem it solves: it orphaned a publicly readable active
--   listing that could then never be archived. The settled recommendation is
--   to anonymise in place, and it must be called pseudonymisation rather than
--   deletion, because auth.audit_log_entries keeps plain emails out of reach.
--   That procedure is still not built.
-- * It does not stop the landlord writing the name down during the window. No
--   projection can. The claim is bounded on purpose: the product stops
--   showing it, which is the only thing the product controls.
-- * It does not put a window on bookings.student_id, which a landlord can read
--   directly through the bookings table. That is an opaque identifier and not
--   contact details, and it is pre-existing; it is listed as a remaining
--   absence rather than quietly fixed here.
-- * It does not log the withdrawal, so none of the above would be provable
--   after the fact. Logging is a separate, untouched absence.
-- * Part C does not stop anyone writing their own client against the anon key,
--   uploading to the bucket and never calling the API that checks the bytes.
--   That object is publicly readable at its URL and attached to no listing.
--   Closing it needs a rule inside storage, which would have to test the
--   file's bytes, and nothing in this product can: there is no service-role
--   key and no edge function.
--
-- On the law, stated narrowly and unchanged from 007. PIPEDA Schedule 1 clause
-- 4.5.3 says information no longer needed "should be destroyed, erased, or
-- made anonymous", and section 5(2) of the Act says "should" marks a
-- recommendation, not an obligation, so the obligation is to have a procedure.
-- Whether PIPEDA reaches this product at all is unresolved: the Act governs
-- commercial activity and RabbitNest takes no payments. Nothing here says the
-- product is unlawful. It says a bounded window is a better answer than no
-- window, which is true whoever is or is not watching.

-- Verification, to run after this migration, as a landlord with an old
-- confirmed booking:
--   select jsonb_pretty(public.my_appointments());
-- student_name and student_email should be null on anything whose end_time is
-- more than 30 days ago, whether or not it was ever marked completed.
