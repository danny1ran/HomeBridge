-- Run once, after 013_pseudonymise.sql, in the Supabase SQL editor.
--
-- LET THE TWO PEOPLE SAY SOMETHING, INSIDE A BOOKING THAT STANDS.
--
-- Twelve migrations have decided who may read whose name. None of them has
-- let the two people a booking puts together tell each other anything. A
-- student and a stranger agree to meet at a private address at a fixed hour,
-- and neither can say she is ten minutes late, that the door is round the
-- back, or that he has to move it by an hour. Her only lever is
-- cancel_booking(), which destroys the booking and withdraws both identities
-- in order to say "something came up". That is the whole vocabulary the
-- product has for the most ordinary sentence in the world.
--
-- /privacy said, until this migration, "There is no messaging inside
-- RabbitNest. Once you and the owner have each other's email, any conversation
-- happens outside this site, where none of the rules above apply." The second
-- half was the honest part and it is also the reason this exists: the product
-- hands two strangers an email address each and then has no opinion about what
-- happens next. A line attached to the booking is the one place the rules
-- above can still reach.
--
--
-- WHAT THIS IS NOT. There is a route at /messages in this product today with
-- three fictional contacts and scripted replies, in client/src/message-replies.ts.
-- It is a mock, not a shell: no booking, no second person, no server call, no
-- table, and its own banner says "Demo, scripted replies". Nothing here builds
-- on it. ROUND-SPEAK.md gives the reasons. The one sentence of its that this
-- migration makes false ("Messages coming soon") is corrected in the same round.
--
--
-- THE BODY IS FREE TEXT, WHICH MAKES IT THE MOST DANGEROUS COLUMN IN THIS
-- PRODUCT, AND THERE IS NO FILTER.
--
-- Nothing stops either party typing a phone number, a surname or a door code
-- into it. A filter is not built and will not be, because a filter that half
-- works is worse than none: it teaches a person that the product is watching
-- the box, and then the one message it misses is the one that matters. So the
-- product says what it does and does not do, above the box, before anybody
-- types, exactly as the report page does:
--
--   RabbitNest does not read, check, filter or translate what is written here.
--   It is stored as typed and shown to the other person. It is not emailed.
--   It goes when the viewing's contact details go, which is the clause below.
--
--
-- RETENTION, WHICH IS THE WHOLE DIFFICULTY.
--
-- 007, 008 and 009 put one clock on both identities: contact details withdraw
-- 30 days after the slot's end, and at once on cancellation. A thread that
-- outlived that gate would be a hole straight through it, because the two
-- people wrote each other's details INTO the thread themselves. The gate is
-- therefore not re-derived here. It is ONE function, part B, whose arithmetic
-- is the same characters as the clause inside my_appointments() in 009, and a
-- test asserts the two strings are identical. Everything in this file that
-- asks the question calls that function:
--
--   the SELECT policy        -> readable only while the gate is open
--   the INSERT policy        -> writable only while the gate is open
--   send_booking_message()   -> the same, before it writes
--   sweep_my_closed_threads()-> the same, negated, to remove what closed
--
-- The thread does not merely stop being shown. It is REMOVED, which is a
-- stronger word than this product uses anywhere else and is used here on
-- purpose: the contact-details rule withdraws a projection of a row that still
-- exists, whereas these rows have no reader at all once the gate shuts and
-- keeping them would be keeping the two people's own copies of each other's
-- details with no clock on them. Two moments:
--
--   ON CANCELLATION, at once, inside cancel_booking() itself, in the same
--   function and the same transaction that withdraws the details. Not a second
--   mechanism that can drift: part E replaces cancel_booking() and the delete
--   sits with the log rows that record the withdrawal.
--
--   AT 30 DAYS, the gate shuts the same instant it shuts on the names. NOTHING
--   IN THIS PRODUCT EXECUTES AT THAT INSTANT; 010 wrote that down and it is
--   still true. So the rows become unreadable to every client at once, and are
--   removed when either party next opens any thread, by part D. A quiet
--   account's closed threads sit in the table, readable by nobody, until
--   somebody comes back. That is a weaker promise than "removed at the
--   instant" and it is stated here rather than implied; part G hands the owner
--   the pg_cron statement that would make it exact, for him to run or not.
--
--
-- APPEND-ONLY FROM THE CLIENT, IN BOTH DIRECTIONS.
--
-- select and insert are granted to authenticated and nothing else is. There is
-- no UPDATE grant and no UPDATE policy, so neither party can edit the other's
-- words, or their own. There is no DELETE grant and no DELETE policy, so
-- neither party can remove a message from the record; the only deletes are the
-- two retention deletes above, which run inside SECURITY DEFINER functions and
-- take the whole thread, never one message. `revoke all ... from anon,
-- authenticated` is BY NAME and not from PUBLIC, because a Supabase project's
-- default privileges hand a new table a direct grant to anon that a revoke
-- from PUBLIC does not touch: 007 part A's lesson, applied by 010 and 011 and
-- applied again here.
--
--
-- IT IS NOT A NOTIFICATION FORGERY ROUTE.
--
-- 005 grants INSERT on public.notifications to nobody and this file does not
-- change that. The only way a row reaches that table is add_notice(), whose
-- EXECUTE is revoked from public. send_booking_message() calls it, and every
-- argument that could be forged is computed rather than passed:
--
--   recipient  the other party, read off the booking. Not an argument.
--   actor      auth.uid(). Not an argument.
--   kind       the literal 'message_received'.
--   title      a fixed string.
--   body       a fixed string plus the listing title the recipient already
--              sees on their own appointments page. NOT ONE CHARACTER OF THE
--              MESSAGE. A notice carrying the message body would put free text
--              in a table with no clock on it, where this file's whole
--              retention clause could not reach it, and would hand either
--              party a way to write into the other's notice feed.
--
-- A test asserts that p_body never reaches add_notice, that this file contains
-- no insert into public.notifications, and that notifications still grants
-- INSERT to nobody after this migration has run.
--
--
-- PSEUDONYMISATION. A thread is a new place a withdrawn person's words
-- survive, and 012 could not have known about it. What happens:
--
--   The name shown beside a message is not stored. It is read live from
--   profiles by part F, so a person who pseudonymises becomes "Withdrawn
--   account" in the thread the moment they do, with no rewrite of anything.
--   The row keeps sender_id, a uuid the reader is already entitled to resolve.
--
--   THE WORDS THEY WROTE ARE NOT REWRITTEN, for 009's reason about stored
--   notices: a message is the other person's copy of something they were told
--   at the time, and a product that edits what somebody was told is doing
--   something worse than keeping it. If she typed her own phone number into a
--   message it is still there.
--
--   They do not survive the gate. That is the difference from 011: a safety
--   report is its author's own note, kept for her, and 012 says so; a message
--   is one half of a conversation about a viewing, and it goes when the
--   viewing's details go. Both arms above apply to a withdrawn person's
--   messages exactly as to anyone's, because the gate reads the booking and
--   not the profile.
--
-- account_events is NOT touched. 010 built it with no free-text column and
-- this file adds no column, no kind and no row to it. A message is not an
-- event in a booking's life that either party has no other record of: the
-- thread is the record, and a 'message_sent' row would tell the subject
-- something the thread already tells them while surviving the gate that the
-- thread does not. A test re-reads its column list and its kind constraint
-- after this migration and asserts both are unchanged.


-- =============================================================================
-- A. The table.
-- =============================================================================
-- `if not exists` throughout so the file can be pasted twice: 009 learned that
-- against a live database, 010, 011 and 012 followed it, and the only person
-- who can apply this has never answered an issue.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

create table if not exists public.booking_messages (
 id uuid primary key default gen_random_uuid(),
 -- The booking is the whole scope. There is no thread without one, which is
 -- why this is not nullable and safety_reports.booking_id is: a report can be
 -- about a listing nobody booked, a message cannot be to nobody.
 booking_id uuid not null references public.bookings(id) on delete cascade,
 -- Who wrote it, and the only identity in the row. No recipient column: the
 -- recipient is the other party to the booking and copying a second uuid in
 -- would be a second identity with its own clock to keep in step.
 sender_id uuid not null references public.profiles(id) on delete cascade,
 -- The words. Bounded at 1000, a fifth of a report's 4000, because this is a
 -- line about a door code or a bus and not a statement; and not empty, because
 -- an empty message is a notification with no content.
 body text not null check (length(btrim(body)) between 1 and 1000),
 created_at timestamptz not null default now()
);
-- (booking_id, created_at) reads a thread in order. (booking_id, sender_id) is
-- what the per-sender cap in part C counts on.
create index if not exists booking_messages_thread
 on public.booking_messages(booking_id, created_at);
create index if not exists booking_messages_sender
 on public.booking_messages(booking_id, sender_id);


-- =============================================================================
-- B. THE GATE. One function, one copy of the arithmetic, called by everything.
-- =============================================================================
-- The clause inside the exists() below is the same characters as the clause
-- repeated six times inside my_appointments() in 009:
--
--   b.status<>'cancelled' and s.end_time+interval '30 days'>now()
--
-- tests/booking-messages.test.ts reads both files, pulls the substring out of
-- each, and fails if they differ by a character. That is the mechanism for
-- "the same clause, not a second one that can drift": this file holds exactly
-- one copy and a test pins it to 009's.
--
-- It does NOT read booking status as a second question and it does not look at
-- completion. 008 moved the window off the status and onto the slot's end on
-- purpose, so that pressing or not pressing "Mark completed" buys nobody
-- anything, and a thread that outlived a completion would hand the landlord
-- exactly that.
create or replace function public.booking_contact_open(p_booking uuid) returns boolean
 language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.bookings b
  join public.viewing_slots s on s.id=b.slot_id
  where b.id=p_booking
   and b.status<>'cancelled' and s.end_time+interval '30 days'>now()); $$;
revoke execute on function public.booking_contact_open(uuid) from public, anon;
grant execute on function public.booking_contact_open(uuid) to authenticated;

-- Are you one of the two? Asked separately from the gate because they are two
-- different refusals and a reader of the policy should be able to see which is
-- which. A third party fails this one whatever the clock says.
create or replace function public.booking_party(p_booking uuid) returns boolean
 language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.bookings b
  join public.properties p on p.id=b.property_id
  where b.id=p_booking
   and auth.uid() is not null
   and (b.student_id=auth.uid() or p.landlord_id=auth.uid())); $$;
revoke execute on function public.booking_party(uuid) from public, anon;
grant execute on function public.booking_party(uuid) to authenticated;

-- How many this caller has already put in this thread. SECURITY DEFINER so the
-- policy in part C can count without asking the table a question that would
-- re-enter the table's own policy.
create or replace function public.thread_sent_count(p_booking uuid) returns integer
 language sql stable security definer set search_path = '' as $$
 select count(*)::integer from public.booking_messages
  where booking_id=p_booking and sender_id=auth.uid(); $$;
revoke execute on function public.thread_sent_count(uuid) from public, anon;
grant execute on function public.thread_sent_count(uuid) to authenticated;


-- =============================================================================
-- C. Who may read it and who may write it. Said here, proven by attack.
-- =============================================================================
-- Row-level security denies every command with no policy, so UPDATE and DELETE
-- are refused twice: by the absent grant and by the absent policy. The same
-- belt and braces 010 and 011 used.
alter table public.booking_messages enable row level security;
revoke all on public.booking_messages from anon, authenticated;
grant select, insert on public.booking_messages to authenticated;
do $$
begin
 if not exists (select 1 from pg_policy p join pg_class c on c.oid=p.polrelid
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='booking_messages'
   and p.polname='booking_message_party_read') then
  create policy booking_message_party_read on public.booking_messages
   for select to authenticated
   using (public.booking_party(booking_id) and public.booking_contact_open(booking_id));
 end if;
 if not exists (select 1 from pg_policy p join pg_class c on c.oid=p.polrelid
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='booking_messages'
   and p.polname='booking_message_party_write') then
  -- sender_id=auth.uid() is here and not only in the server, so a request that
  -- skips the API and goes straight to PostgREST with a valid token cannot
  -- sign a message with the other person's name. The cap is in the policy for
  -- the same reason: a cap only the server enforced would be no cap.
  create policy booking_message_party_write on public.booking_messages
   for insert to authenticated
   with check (sender_id=auth.uid()
    and public.booking_party(booking_id)
    and public.booking_contact_open(booking_id)
    and public.thread_sent_count(booking_id) < 100);
 end if;
end $$;
-- THE CAP BOUNDS VOLUME AND NOT HARM, and saying otherwise would be the same
-- mistake as a filter that half works. 100 messages from one person in one
-- thread is a great many and still leaves 100 of them. There is no block and
-- no mute in this product; the levers against a person who uses this badly are
-- the ones that were already there, which are cancelling the viewing, which
-- deletes the thread by part E, and writing it down on /report. Both are named
-- on the page, beside the box.


-- =============================================================================
-- D. The sweep: what removes a thread whose gate has shut.
-- =============================================================================
-- Part B's gate makes the rows unreadable the instant the window closes. This
-- removes them, and it is called by every read and every write, so the product
-- tidies after the two people who used it rather than after a schedule it does
-- not have.
--
-- Scoped twice: to bookings this caller is a party to, and to threads whose
-- gate is SHUT. It cannot touch a live thread and it cannot touch a stranger's
-- thread, which is why an unprivileged caller may set it going at all.
create or replace function public.sweep_my_closed_threads() returns integer
 language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
 if auth.uid() is null then return 0; end if;
 with gone as (
  delete from public.booking_messages m
   where public.booking_party(m.booking_id)
    and not public.booking_contact_open(m.booking_id)
   returning 1)
 select count(*)::integer into removed from gone;
 return removed;
end; $$;
revoke execute on function public.sweep_my_closed_threads() from public, anon;
grant execute on function public.sweep_my_closed_threads() to authenticated;


-- =============================================================================
-- E. Cancellation deletes the thread, in the function that withdraws.
-- =============================================================================
-- 010's cancel_booking(), unchanged except for one delete and this comment.
-- The whole body is restated rather than patched because that is how 007, 008,
-- 009 and 010 each replaced it, and because the delete has to be read next to
-- the two contact_withdrawn rows it belongs with: a cancellation withdraws
-- both identities at once, and from this migration it takes the thread in
-- which the two people wrote those identities down themselves. One transaction,
-- one function, no second clause to keep in step.
--
-- It is a delete and not a projection, and the word used on the page for it is
-- "removed". The product still never says deleted, erased, destroyed, wiped or
-- forgotten OF CONTACT DETAILS, because contact details are not what this
-- removes: the profile row, the booking, the slot, the notices and the account
-- log are all exactly where they were, and the reader is told so.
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
 perform public.log_account_event(auth.uid(),'booking_cancelled','subject',b.id,p.id);
 perform public.log_account_event(other,'booking_cancelled','counterparty',b.id,p.id);
 perform public.log_account_event(b.student_id,'contact_withdrawn','rabbitnest',b.id,p.id,'cancelled');
 perform public.log_account_event(p.landlord_id,'contact_withdrawn','rabbitnest',b.id,p.id,'cancelled');
 -- 013. The two people's own copies of each other's details, taken with the
 -- details. Whole thread, both senders, no exception for the person
 -- cancelling: a thread with one side of it left is not a record of anything.
 delete from public.booking_messages where booking_id=b.id;
end; $$;


-- =============================================================================
-- F. Sending, and reading, with the name resolved live.
-- =============================================================================
-- Why a function and not a bare PostgREST insert, when part C already allows
-- the insert: the notice. add_notice()'s EXECUTE is revoked from public, so
-- the only way the other person learns that a message exists is through a
-- SECURITY DEFINER function, and this is it. A client that skips the API and
-- inserts straight through PostgREST gets a message in the thread and no
-- notice, which is allowed and is not a hole: the policy is the boundary, the
-- notice is a courtesy, and nothing can be forged either way.
create or replace function public.send_booking_message(p_booking uuid, p_body text) returns jsonb
 language plpgsql security definer set search_path = '' as $$
declare b public.bookings; p public.properties; other uuid; new_id uuid; clean text;
begin
 if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if not public.booking_party(p_booking) then
  raise exception 'Not permitted' using errcode='42501';
 end if;
 -- The gate, asked by the same function the policy asks. The message is the
 -- reason the refusals are worded apart: "this viewing is cancelled" and "this
 -- viewing was more than 30 days ago" are different things to be told.
 if not public.booking_contact_open(p_booking) then
  raise exception 'This conversation is closed. A viewing''s messages are kept while the viewing stands and for 30 days after it ends.' using errcode='P0001';
 end if;
 clean := btrim(coalesce(p_body,''));
 if length(clean) = 0 then raise exception 'Write something first' using errcode='P0001'; end if;
 if length(clean) > 1000 then raise exception 'A message can be at most 1000 characters' using errcode='P0001'; end if;
 if public.thread_sent_count(p_booking) >= 100 then
  raise exception 'You have sent 100 messages about this viewing, which is the most RabbitNest keeps for one person on one booking.' using errcode='P0001';
 end if;
 select * into b from public.bookings where id=p_booking;
 select * into p from public.properties where id=b.property_id;
 other := case when auth.uid()=b.student_id then p.landlord_id else b.student_id end;
 insert into public.booking_messages(booking_id,sender_id,body)
  values(p_booking,auth.uid(),clean) returning id into new_id;
 -- NOT ONE CHARACTER OF clean IS PASSED. The title of the listing is here
 -- because the recipient is already shown it on their own appointments page
 -- and a notice that does not say which viewing is a notice nobody can act on.
 perform public.add_notice(other,auth.uid(),b.id,p.id,'message_received',
  'A message about a viewing',
  'There is a new message about the viewing of '||coalesce(b.property_title,p.title)||
  '. Open the viewing to read it. RabbitNest does not put the message in this notice.');
 -- Nothing is written to public.account_events here, on purpose: see the head
 -- of this file.
 return jsonb_build_object('id', new_id, 'sent', true);
end; $$;
revoke execute on function public.send_booking_message(uuid,text) from public, anon;
grant execute on function public.send_booking_message(uuid,text) to authenticated;

-- The thread, with each sender's name resolved AT READ TIME and never stored.
-- That is what makes 012 work here: a person who pseudonymises is "Withdrawn
-- account" in this thread from the instant they do it, and nothing had to be
-- rewritten to make it so.
--
-- It sweeps first, so any visit to any thread clears every closed thread this
-- person is a party to, and it answers the gate as a value rather than an
-- empty list, because "there is nothing here" and "this is closed" are
-- different sentences and the page says the right one.
create or replace function public.booking_thread(p_booking uuid) returns jsonb
 language plpgsql security definer set search_path = '' as $$
declare swept integer; body jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if not public.booking_party(p_booking) then
  raise exception 'Not permitted' using errcode='42501';
 end if;
 swept := public.sweep_my_closed_threads();
 if not public.booking_contact_open(p_booking) then
  return jsonb_build_object('open', false, 'messages', '[]'::jsonb, 'swept', swept);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id', m.id,
   'mine', m.sender_id=auth.uid(),
   -- The live read. split_part(full_name,' ',1) is NOT used here: the thread
   -- shows the same full name the appointments page shows, because the two
   -- people have each other's names already and a first name alone would be a
   -- different, friendlier claim than the product can make.
   'sender_name', pr.full_name,
   'body', m.body,
   'created_at', m.created_at) order by m.created_at),'[]'::jsonb)
  into body
  from public.booking_messages m join public.profiles pr on pr.id=m.sender_id
  where m.booking_id=p_booking;
 return jsonb_build_object('open', true, 'messages', body, 'swept', swept);
end; $$;
revoke execute on function public.booking_thread(uuid) from public, anon;
grant execute on function public.booking_thread(uuid) to authenticated;


-- =============================================================================
-- G. Notices can say one more thing, and nothing else changes about them.
-- =============================================================================
-- 005's CHECK listed four kinds. A fifth is added the way 012 added a sixth
-- account_events kind: drop and re-add, guarded both ways so the file can be
-- pasted twice. INSERT on the table is still granted to nobody, UPDATE is
-- still only read_at, and no policy is touched.
do $$
begin
 if exists (select 1 from pg_constraint c join pg_class t on t.oid=c.conrelid
  join pg_namespace n on n.oid=t.relnamespace
  where n.nspname='public' and t.relname='notifications'
   and c.conname='notifications_kind_check') then
  alter table public.notifications drop constraint notifications_kind_check;
 end if;
 if not exists (select 1 from pg_constraint c join pg_class t on t.oid=c.conrelid
  join pg_namespace n on n.oid=t.relnamespace
  where n.nspname='public' and t.relname='notifications'
   and c.conname='notifications_kind_check') then
  alter table public.notifications add constraint notifications_kind_check
   check (kind in ('booking_confirmed','booking_cancelled','booking_completed',
    'listing_retired','message_received'));
 end if;
end $$;
commit;


-- =============================================================================
-- H. What this migration deliberately does not do.
-- =============================================================================
-- * It does not filter, scan, translate or read the body. See the head.
-- * It does not email anybody. There is no mail in this product at all.
-- * It writes nothing to public.account_events and adds no kind to it.
-- * It does not let anyone edit or delete a single message, including its
--   author. If the owner of the product decides a sender should be able to
--   withdraw their own line, it is one grant and one policy:
--     grant delete on public.booking_messages to authenticated;
--     create policy booking_message_own_delete on public.booking_messages
--      for delete to authenticated using (sender_id = auth.uid());
--   Not done here: a thread one side can edit afterwards is worth less as the
--   record of what was arranged, which is the whole reason it is attached to a
--   booking. The cost is real and is on the page.
-- * It does not block, mute or report. /report is the place for the last and
--   it is linked from the thread.
-- * It does not reach outside the public schema.
--
-- THE SCHEDULE THIS PRODUCT DOES NOT HAVE, for the owner to run or not. With
-- pg_cron enabled on the project, this makes the 30-day arm exact instead of
-- waiting for either party to come back. It is NOT run by this file, because
-- nothing in RabbitNest may schedule work on the owner's database on his
-- behalf, and because it needs rights no anon key has:
--
--   create extension if not exists pg_cron;
--   select cron.schedule('rabbitnest-close-threads', '17 4 * * *', $cron$
--     delete from public.booking_messages m
--      using public.bookings b join public.viewing_slots s on s.id=b.slot_id
--      where m.booking_id=b.id
--       and not (b.status<>'cancelled' and s.end_time+interval '30 days'>now());
--   $cron$);
--
-- To see what is waiting for a sweep today:
--   select count(*) from public.booking_messages m
--    join public.bookings b on b.id=m.booking_id
--    join public.viewing_slots s on s.id=b.slot_id
--    where not (b.status<>'cancelled' and s.end_time+interval '30 days'>now());
--
-- On the law, narrowly, unchanged in substance from 007 to 012. PIPEDA
-- Schedule 1 clause 4.5.3 asks that information no longer required for the
-- purpose it was collected for be retained no longer than necessary. The
-- purpose here is one conversation about one viewing; the clause above is the
-- product's answer to how long that is, and it is the same clause the names
-- already use. Whether PIPEDA reaches this product at all is still unresolved,
-- because the Act governs commercial activity and RabbitNest takes no
-- payments. Nothing here says the product is unlawful.

-- Verification, to run after this migration.
--   As one of the two parties, on a standing booking:
--     select public.booking_thread('<booking>');     -- open: true
--     select public.send_booking_message('<booking>','Running ten minutes late');
--   As anybody else, signed in:
--     select public.booking_thread('<booking>');     -- Not permitted
--     select count(*) from public.booking_messages;  -- 0, whatever rows exist
--   As anon:
--     select count(*) from public.booking_messages;  -- permission denied
--   As a party, after cancelling:
--     select count(*) from public.booking_messages where booking_id='<booking>'; -- 0
--   As a party, on a booking whose slot ended more than 30 days ago:
--     select public.booking_thread('<booking>');     -- open: false, and the
--                                                   -- rows are gone afterwards
