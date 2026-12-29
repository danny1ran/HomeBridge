-- Run once, after 012_safety_reports.sql, in the Supabase SQL editor.
--
-- THE PROCEDURE THAT FIVE ROUNDS DESIGNED AND NOBODY EVER RAN.
--
-- Since 007 every document in this project has said the same three things, and
-- all three are still true, so none of them is re-argued here:
--
--   * An account cannot be DELETED. public.profiles is the parent of
--     properties, viewing_slots, bookings, notifications and account_events;
--     bookings, notices and account_events point at it; and deleting the row
--     would either cascade away another person's viewing history or fail. The
--     other party's record is not this person's to destroy.
--   * It cannot honestly be called ERASURE even when it runs, because
--     auth.audit_log_entries keeps plain email addresses and no migration in
--     the public schema can reach them. Part D says exactly what survives
--     there and hands over the SQL for it rather than pretending.
--   * So the answer is PSEUDONYMISATION IN PLACE: the two identifying fields
--     this product holds about a person are overwritten with placeholders and
--     every row stays exactly where it is.
--
-- This migration is the first thing in the project that makes it RUN. One
-- function, called by the person themselves, through the ordinary anon key and
-- their own token. No service-role key, no scheduler, no operator, nothing
-- that has to be run by a human with a password nobody has.
--
--
-- THE ONE PLACE IN RABBITNEST WHERE SOMETHING IS GENUINELY OVERWRITTEN, and
-- the difference matters enough to be written here in the migration.
--
-- When a viewing is cancelled, or 30 days pass, the product WITHDRAWS contact
-- details: my_appointments() returns null instead of a name, and the row still
-- holds it. Nothing is destroyed and the product has never said otherwise; a
-- test asserts it never says deleted, erased, destroyed, wiped or forgotten of
-- those details, and that test still passes after this file.
--
-- What this function does is a different act. `update public.profiles set
-- full_name = ..., email = ...` overwrites the old values in the table. They
-- are gone from public.profiles and no projection can bring them back. That is
-- a stronger thing than withdrawal and it is said in a stronger word, in one
-- place, about one act, and the retention wording is not touched: the 30-day
-- rule still withdraws and still says withdraw.
--
--
-- WHY THE PERSON THEMSELVES, AND NOT AN ADMINISTRATOR.
--
-- There is no administrator. The alternative designs were a service-role job,
-- an edge function and a line in a runbook, and all three come to the same
-- thing: a procedure that runs when somebody with a key gets round to it. The
-- product owner has never answered an issue in sixteen hours. A procedure that
-- depends on him is a procedure that does not run, which is what the last five
-- rounds have been describing.
--
-- SECURITY DEFINER is required and is narrow: 001 grants authenticated UPDATE
-- on profiles for (full_name, preferred_timezone) only, so a client cannot
-- write its own email column at all. The function takes no arguments. There is
-- nothing to pass in and so nothing to pass in wrongly: it acts on auth.uid()
-- and on nothing else, which is the whole of its authorization argument.


-- =============================================================================
-- A. A mark that the procedure ran, on the row it ran on.
-- =============================================================================
-- withdrawn_at records THAT THE PROCEDURE RAN, and when. It does not mean "this
-- row currently holds a placeholder": 001 grants update(full_name) to
-- authenticated, so a person can type a new name on their profile page
-- afterwards and nothing stops them, which is correct for a product that is
-- pseudonymising rather than locking someone out. The function below therefore
-- decides what to do by reading the NAME, not this column, so it can be run
-- again by somebody who changed their mind twice.
--
-- It is readable, because 001 grants whole-table SELECT on profiles to
-- authenticated under a policy of id = auth.uid(), so a person can see the date
-- on their own row and nobody can see it on theirs. It is NOT writable by a
-- client: 001's update grant is column-scoped to (full_name,
-- preferred_timezone) and this file does not widen it.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

alter table public.profiles add column if not exists withdrawn_at timestamptz;


-- =============================================================================
-- B. The account log learns one more kind of event.
-- =============================================================================
-- The log is the evidence that the withdrawals of 007 to 010 happened, and a
-- pseudonymisation is the largest thing that can happen to an account, so it
-- belongs there. It is one more value in an enumeration: NO COLUMN IS ADDED,
-- and in particular no free-text column, which is 010's central defence and is
-- not being weakened to carry a name. The row says "this happened, to you, at
-- this instant" and nothing else, which is all the log has ever said.
--
-- Dropped and re-added rather than edited, because a CHECK constraint cannot
-- be altered in place. `if not exists` on the add, and the drop is guarded, so
-- this file can be pasted twice like every file since 007.
do $$
begin
 if exists (select 1 from pg_constraint c join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public' and t.relname = 'account_events'
   and c.conname = 'account_events_kind_check') then
  alter table public.account_events drop constraint account_events_kind_check;
 end if;
 if not exists (select 1 from pg_constraint c join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public' and t.relname = 'account_events'
   and c.conname = 'account_events_kind_check') then
  alter table public.account_events add constraint account_events_kind_check
   check (kind in ('booking_created','booking_cancelled','booking_completed',
    'contact_withdrawn','listing_retired','account_pseudonymised'));
 end if;
end $$;
-- 010's shape constraint still holds and is deliberately not touched:
--   check ((kind = 'contact_withdrawn') = (reason is not null))
-- An account_pseudonymised row carries no reason, and false = false passes.
-- There are still exactly two withdrawal reasons and this file adds no third.


-- =============================================================================
-- C. The procedure.
-- =============================================================================
-- It returns what it did, as jsonb, so that the caller can see the row before
-- and after without asking the database a second question. That return value
-- is the proof the procedure ran, it is shown to the person on their own
-- screen, and it is the before-and-after in this round's evidence file.
--
-- Everything the function touches is two columns of one row. What it does NOT
-- touch is longer than what it does, and part D is that list.
create or replace function public.pseudonymise_my_account() returns jsonb
 language plpgsql security definer set search_path = '' as $$
declare
 me uuid := auth.uid();
 before public.profiles;
 after public.profiles;
 tag text;
begin
 if me is null then
  raise exception 'Sign in first' using errcode = '42501';
 end if;
 -- `for update` so two requests from the same person cannot both read the real
 -- name and both write a log row. The second waits and then sees the
 -- placeholder, and takes the already-done branch.
 select * into before from public.profiles where id = me for update;
 if before.id is null then
  raise exception 'This account has no profile row' using errcode = 'P0001';
 end if;
 -- Decided on the name rather than on withdrawn_at: see part A.
 if before.full_name = 'Withdrawn account' then
  return jsonb_build_object('already', true, 'withdrawn_at', before.withdrawn_at,
   'full_name', before.full_name, 'email', before.email);
 end if;
 -- The placeholder email is derived from the account's own id, so that two
 -- people who both withdraw do not collide, and so that nothing about the
 -- real address survives in it. @withdrawn.invalid can never be delivered to:
 -- .invalid is reserved by RFC 2606 for exactly this.
 tag := 'withdrawn-' || left(replace(me::text, '-', ''), 12) || '@withdrawn.invalid';
 update public.profiles
  set full_name = 'Withdrawn account', email = tag, withdrawn_at = now()
  where id = me;
 select * into after from public.profiles where id = me;
 perform public.log_account_event(me, 'account_pseudonymised', 'subject', null, null);
 -- The counts are of the rows that SURVIVED, and they are counted after the
 -- update rather than asserted, because "it must not break referential
 -- integrity" and "it must not empty the audit log" are claims that should be
 -- answered by the database and not by a comment. All three are the caller's
 -- own rows under their own ids.
 return jsonb_build_object(
  'already', false,
  'before', jsonb_build_object('full_name', before.full_name, 'email', before.email),
  'after', jsonb_build_object('full_name', after.full_name, 'email', after.email),
  'withdrawn_at', after.withdrawn_at,
  'bookings_kept', (select count(*) from public.bookings where student_id = me),
  'properties_kept', (select count(*) from public.properties where landlord_id = me),
  'notices_kept', (select count(*) from public.notifications where recipient_id = me),
  'account_events_kept', (select count(*) from public.account_events where subject_id = me),
  'reports_kept', (select count(*) from public.safety_reports where author_id = me));
end; $$;
-- 007 part A's rule, applied again: revoke from PUBLIC does not remove the
-- direct grant Supabase's default privileges hand to anon, so each role is
-- named. anon must not be able to call this at all: with no token, auth.uid()
-- is null and the function would raise, but a function anon may execute is a
-- function anon may probe.
do $$
declare grantee text;
begin
 execute 'revoke all on function public.pseudonymise_my_account() from public';
 foreach grantee in array array['anon','authenticated','service_role'] loop
  if exists (select 1 from pg_roles where rolname = grantee) then
   execute format('revoke all on function public.pseudonymise_my_account() from %I', grantee);
  end if;
 end loop;
end $$;
grant execute on function public.pseudonymise_my_account() to authenticated;
commit;


-- =============================================================================
-- D. WHAT SURVIVES, AND WHY. The part a person is owed.
-- =============================================================================
-- Said exactly, because a procedure that claims more than it does is worse
-- than no procedure. Every line of this is on /privacy in the reader's own
-- words and is counted in this round's evidence file against a real database.
--
-- SURVIVES BECAUSE IT MUST, or another person's record breaks:
--
--   public.bookings                every row. A booking is the other party's
--                                  record too. The student_id stays, so the
--                                  landlord's own history still adds up and
--                                  his appointments page still has a row. He
--                                  now reads "Withdrawn account" where a name
--                                  was, which is the truthful thing to show.
--   public.viewing_slots           untouched. They belong to the listing.
--   public.properties              untouched, including title and ADDRESS. A
--                                  landlord who pseudonymises his profile has
--                                  not taken his listings off RabbitNest; that
--                                  is retire_listing(), a different act, and
--                                  conflating them would be a surprise.
--   public.notifications           every row. See the hazard below.
--   public.account_events          EVERY ROW, and this is deliberate and is
--                                  the point. These rows are the evidence that
--                                  the withdrawals of 007 to 010 ever
--                                  happened. A procedure that emptied the log
--                                  would destroy the proof that the product
--                                  keeps its promises, on behalf of a person
--                                  who gains nothing by it: the log holds no
--                                  name, no email and no id but their own, so
--                                  there is nothing in it to pseudonymise. One
--                                  row is ADDED, saying the procedure ran.
--   public.safety_reports          every row, bodies included. The product
--                                  cannot read what is in a body and will not
--                                  guess, and they are the author's own notes
--                                  about her own safety, which she may need
--                                  after she stops wanting her name on the
--                                  site. If she wrote her own name in one, it
--                                  is still there; 011 says so before she
--                                  types and /privacy says it again.
--   public.saved_properties        untouched. It holds two ids and no text.
--
-- SURVIVES BECAUSE NOTHING IN THE PUBLIC SCHEMA CAN REACH IT:
--
--   auth.users.email               the real address, still there. The person
--                                  can still sign in with it. That is why this
--                                  is pseudonymisation and not deletion, and it
--                                  is the sentence /privacy has carried since
--                                  the policy round.
--   auth.identities                the same address again, inside identity_data.
--   auth.audit_log_entries         plain email addresses in the payload of every
--                                  sign-in, sign-up and recovery, with no
--                                  clock. Named in 007 and never reachable.
--
--   The owner of the project, and only he, can reach all three. The exact SQL,
--   so that nobody has to work it out and nobody has to be given a key:
--
--     -- As the database owner, in the Supabase SQL editor, for one account:
--     update auth.users
--        set email = 'withdrawn-' || left(replace(id::text,'-',''),12) || '@withdrawn.invalid',
--            raw_user_meta_data = raw_user_meta_data - 'full_name'
--      where id = '<the account id>';
--     update auth.identities
--        set identity_data = identity_data
--          || jsonb_build_object('email','withdrawn-' || left(replace(user_id::text,'-',''),12) || '@withdrawn.invalid')
--      where user_id = '<the account id>';
--     delete from auth.audit_log_entries
--      where payload->>'actor_id' = '<the account id>';
--
--   That is not run here and is not run by this product. It changes how a
--   person signs in, which no function a product calls on their behalf should
--   do silently, and the third statement deletes rows from a log that belongs
--   to the authentication system rather than to RabbitNest. It is offered as
--   the thing the owner can do, with the consequences stated, and that is the
--   honest end of the chain rather than a claim that a public-schema migration
--   closed it.
--
-- A HAZARD THIS PROCEDURE DOES NOT CLOSE, named rather than found later.
--
--   007 took a student's name out of the notices it had already written, and
--   left ONE name in place on purpose: when a LANDLORD cancels, the notice sent
--   to the student names him, "because this product never tells a student who
--   the landlord is anywhere else". 009 made that a consequence of the rule
--   rather than an exception. So a landlord who pseudonymises his profile still
--   has his real name in the stored body of every cancellation notice he ever
--   sent, in somebody else's inbox.
--
--   This function does not rewrite those bodies, and the reason is the one 009
--   wrote down: a stored notice is the recipient's own copy of a fact she was
--   given at the time, and a product that goes back and edits what somebody was
--   told is doing something worse than keeping a name. It is reported, it is on
--   /privacy, and the owner can count them and decide:
--
--     select count(*) from public.notifications n
--      where n.kind = 'booking_cancelled' and n.actor_id = '<the account id>';
--
-- WHAT THIS PROCEDURE DOES NOT DO, beyond the above:
--
--   * It does not cancel anything. A viewing still to come still stands, and
--     the other person sees "Withdrawn account" where the name was. Cancelling
--     on somebody's behalf is the product deciding something for them; the
--     page says this in two sentences and puts the cancel control beside it.
--   * It does not sign anyone out, lock anyone out, or stop anyone signing in.
--   * It does not stop the person typing a new name on their profile page
--     afterwards. Nothing in 001's grants would, and a lock is not what
--     pseudonymisation is for.
--   * It does not touch anything either party wrote down outside RabbitNest,
--     or anything either of them remembers. The claim is bounded exactly as
--     008's was: this is what the product holds and shows.
--
-- On the law, narrowly, and this is the clause the whole thing turns on.
-- PIPEDA Schedule 1 clause 4.5.3 says information no longer needed "should be
-- destroyed, erased, or made anonymous", and section 5(2) says "should" marks
-- a recommendation, so the obligation is to HAVE A PROCEDURE. Until this file
-- the project had a design and no procedure. It now has one that a person can
-- run themselves. Whether PIPEDA reaches this product at all is still
-- unresolved, because the Act governs commercial activity and RabbitNest takes
-- no payments. Nothing here says the product is unlawful, and nothing here
-- claims the result is anonymous: it is pseudonymous, which is a weaker and
-- more accurate word, and part D above is why.

-- Verification, to run after this migration.
--   As the person, through PostgREST with their own token:
--     select public.pseudonymise_my_account();
--   should answer one json object whose `before` holds their real name and
--   email and whose `after` holds 'Withdrawn account' and a @withdrawn.invalid
--   address, with non-zero counts for whatever they had.
--   Immediately again:
--     select public.pseudonymise_my_account();
--   should answer {"already": true, ...}.
--   As the database owner, to see that nothing was lost:
--     select count(*) from public.account_events where subject_id = '<id>';
--     select count(*) from public.bookings where student_id = '<id>';
--   should both be what they were before, and the first one higher by one.
