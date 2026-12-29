-- Run once, after 010_landlord_identity.sql, in the Supabase SQL editor.
-- Re-runnable: every object below is created with CREATE OR REPLACE, or guarded
-- by an IF NOT EXISTS, for the reason 009 learned the hard way. The only person
-- who can apply this to the real project has never replied and may paste it
-- more than once.
--
-- A RULE NOBODY CAN AUDIT IS NOT A POLICY.
--
-- Five migrations have built rules about who may read whose name. 007 took a
-- student's details back when she cancelled. 008 put a clock on the rest. 009
-- gave her his name under the same clause. Every one of those is a withdrawal,
-- and not one of them leaves a trace: there are three console calls in the
-- whole server, none on these paths, and nothing in the database records that
-- a disclosure began or ended. So a student who cancelled on Tuesday and wants
-- to know whether her details actually went away has nothing to look at, and
-- nobody could prove after the fact that any of it happened.
--
-- This migration makes the events provable. It is the second half of a pair:
-- the first half is a page in the product that states the rules in words
-- (client/src/privacy-page.tsx, route /privacy), and this is the record that
-- lets a person check the words against their own account.
--
--
-- THE TRAP, AND IT IS THE WHOLE DIFFICULTY OF THIS FILE.
--
-- An audit log of a withdrawal that records WHAT WAS WITHDRAWN defeats the
-- withdrawal. If this table held a row saying "on 3 March, RabbitNest stopped
-- showing Mai Fictional Nguyen <mai@example.invalid> to this owner", then four
-- migrations of careful projection work would have been undone by the file
-- that was supposed to prove it, and the name would sit in a table with no
-- clock on it at all. The same mistake, in a different schema, is the one this
-- product cannot fix: auth.audit_log_entries keeps plain email addresses that
-- no migration in the public schema can reach.
--
-- SO THE TABLE IS BUILT SO THAT THE MISTAKE IS NOT POSSIBLE, rather than
-- avoided by remembering not to make it. Four things, each structural:
--
--   1. THERE IS NO FREE-TEXT COLUMN. Not one. Every column below is a uuid, a
--      timestamp, a boolean, or a text column with a CHECK constraint listing
--      its permitted values. There is nowhere for a name, an email, an address
--      or a message to be written, by this migration or by a later one that
--      forgets why. 005's notifications table has title and body, which is
--      exactly how a student's name ended up in a landlord's inbox and had to
--      be rewritten out of it by 007 part C. This table cannot repeat that.
--
--   2. THE OTHER PERSON IS NOT NAMED, NOT EVEN BY ID. There is no
--      counterparty_id. A row says what happened to the subject's own records
--      and points at the booking it happened to; who the other party is comes
--      from the booking, to whoever is entitled to read it, under 008 and
--      009's gate. That matters beyond tidiness: bookings.student_id is
--      readable by the landlord with no window at all, which 008 reported as a
--      remaining absence. If a later round closes that absence and this table
--      held the same id, the table would re-open it. It does not hold it.
--
--   3. THE ONLY IDENTITY IN A ROW IS THE READER'S OWN. subject_id is the
--      person whose records the event concerns, and the row-level policy below
--      is subject_id = auth.uid(). A row is therefore readable only by the one
--      person it is about, and what it tells them about themselves is
--      something they already know.
--
--   4. AN EVENT THAT CONCERNS TWO PEOPLE IS TWO ROWS, one per subject, rather
--      than one row naming both. actor_role says whether the subject did it,
--      the other party did it, or the product did, which is the useful part of
--      "who" without being who.
--
-- What is left is the shape of the event and nothing else: this kind of thing
-- happened, to this booking, at this moment, caused by you or by them or by
-- the clock. That is enough to prove a withdrawal took place and not enough to
-- reconstruct what was withdrawn.
--
--
-- WHAT IS LOGGED, AND THE ONE THAT CANNOT BE.
--
--   booking_created     book_viewing(), two rows.
--   booking_cancelled   cancel_booking(), two rows.
--   booking_completed   complete_booking(), two rows.
--   contact_withdrawn   reason 'cancelled': cancel_booking(), two rows, beside
--                       the cancellation itself, because the withdrawal is a
--                       different fact from the cancellation and 007 made it
--                       happen at that instant.
--   listing_retired     the properties trigger, one row for the owner and one
--                       for each student with a live booking there.
--
--   contact_withdrawn, reason 'retention_elapsed': NOT STORED, AND IT CANNOT
--   BE. This is the honest limit of this file and it is worth being exact
--   about. Nothing executes at the instant a 30-day window closes. There is no
--   scheduler in this product, no service-role key, no edge function, and no
--   pg_cron, so there is no statement to attach an INSERT to. The lazy answer
--   would be to write the row when somebody next reads their appointments, but
--   my_appointments() is STABLE and must stay STABLE, and a read that mutates
--   is a worse idea than the problem it solves.
--
--   So that event is DERIVED rather than stored, in my_account_events() below,
--   from the slot's end_time. Two things make that not a dodge. It is the same
--   arithmetic the gate itself uses, so the record cannot disagree with the
--   behaviour: both read end_time + interval '30 days'. And end_time cannot
--   move once a booking exists, because manage_slot() refuses to edit a slot
--   that carries a booking which is not cancelled, and refuses any slot whose
--   start_time has passed. A derived row therefore cannot be backdated by
--   anybody, which is more than a stored row could promise. The reader is told
--   which kind it is: every event carries `recorded`, true for a row that was
--   written down and false for one computed from the booking.


-- =============================================================================
-- A. The table.
-- =============================================================================
-- No free text. Read the CHECK constraints as the whole vocabulary of this
-- log: there is nothing else it can say.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

create table if not exists public.account_events (
 id uuid primary key default gen_random_uuid(),
 -- The person whose records this concerns, and the only identity in the row.
 subject_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check (kind in
  ('booking_created','booking_cancelled','booking_completed','contact_withdrawn','listing_retired')),
 -- Only a withdrawal has a reason, and only these two exist. Same two strings
 -- and same precedence as 008 and 009: 'cancelled' wins when both hold.
 reason text check (reason in ('cancelled','retention_elapsed')),
 -- Who caused it, without saying who they are. 'rabbitnest' means the product
 -- did it rather than a person: a withdrawal is the clearest case.
 actor_role text not null check (actor_role in ('subject','counterparty','rabbitnest')),
 -- What it happened to. The other party is reachable from here by whoever is
 -- entitled to read it, and is deliberately not copied into this row.
 booking_id uuid references public.bookings(id),
 property_id uuid references public.properties(id),
 occurred_at timestamptz not null default now(),
 -- A reason belongs to a withdrawal and to nothing else, in both directions.
 constraint account_event_reason_shape check ((kind = 'contact_withdrawn') = (reason is not null))
);
create index if not exists account_events_subject
 on public.account_events(subject_id, occurred_at desc);

-- Append-only from the client's side, and the grants are what make it so.
--
-- REVOKE BY NAME, not from PUBLIC. A Supabase project ships
--   alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
-- so this table was born with a DIRECT grant to anon, and a revoke from PUBLIC
-- would not have touched it. That is the same lesson 007 part A had to learn
-- about functions, applied here to a table. 001 gets this right and so does
-- this line.
alter table public.account_events enable row level security;
revoke all on public.account_events from anon, authenticated;
-- SELECT and nothing else, to signed-in readers only:
--   no INSERT grant, so a client cannot forge an event;
--   no UPDATE grant, so a client cannot rewrite one that is inconvenient;
--   no DELETE grant, so a client cannot erase one.
-- Row-level security denies by default for every command with no policy, so
-- the three above are refused twice over. Rows arrive only from
-- log_account_event() below, which is granted to nobody and is called only
-- from this product's own SECURITY DEFINER functions.
grant select on public.account_events to authenticated;
do $$
begin
 if not exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'account_events'
   and p.polname = 'account_event_own_read') then
  create policy account_event_own_read on public.account_events
   for select to authenticated using (subject_id = auth.uid());
 end if;
end $$;
-- What that does NOT cover, said rather than implied. The postgres role owns
-- the table and bypasses row-level security, and service_role keeps the grant
-- Supabase gave it, exactly as it does on every other table 001 created. This
-- product holds neither key: the server and the client use the anon key only.
-- The claim here is therefore "no client of this product can write or alter
-- this log", which is the thing this product controls, and not "these rows are
-- immutable to everyone", which no table in a database its owner administers
-- could honestly claim.


-- =============================================================================
-- B. The writer, granted to nobody.
-- =============================================================================
-- Same posture as 005's add_notice(): if a client could call this it could
-- forge its own history, which is worse than having none. 007's rule for
-- anything new is the revoke-and-grant pair, and it is written here with the
-- roles named rather than only PUBLIC, because 007 part A's default-privileges
-- fix applies only to objects created by postgres and this file may well be
-- pasted into an editor running as somebody else.
create or replace function public.log_account_event(
 p_subject uuid, p_kind text, p_actor_role text,
 p_booking uuid, p_property uuid, p_reason text default null)
 returns void language sql security definer set search_path = '' as $$
 insert into public.account_events(subject_id,kind,actor_role,booking_id,property_id,reason)
 values(p_subject,p_kind,p_actor_role,p_booking,p_property,p_reason);
$$;
do $$
declare grantee text;
begin
 execute 'revoke all on function public.log_account_event(uuid,text,text,uuid,uuid,text) from public';
 foreach grantee in array array['anon','authenticated','service_role'] loop
  if exists (select 1 from pg_roles where rolname = grantee) then
   execute format('revoke all on function public.log_account_event(uuid,text,text,uuid,uuid,text) from %I', grantee);
  end if;
 end loop;
end $$;


-- =============================================================================
-- C. The reader: stored rows and the clock's derived one, in one list.
-- =============================================================================
-- Stored rows are read through this function rather than through the table so
-- that the derived withdrawal can stand beside them in date order. The table
-- is readable directly as well, under the policy above, so that the gate can
-- be attacked at the table rather than only through a function that could be
-- hiding it.
--
-- The derived arm repeats 008's arithmetic deliberately and is the one place
-- in this file where that duplication exists. Writing it as a call into
-- my_appointments() was considered and rejected: that function returns a jsonb
-- document of fifteen keys per booking and joining a log to it would make the
-- log's correctness depend on a projection's shape. The cost of the copy is
-- that a future change to the window has to be made in both files; the test
-- file pins them to the same number so that such a change fails loudly.
create or replace function public.my_account_events() returns jsonb
 language sql stable security definer set search_path = '' as $$
 with stored as (
  select e.occurred_at, e.kind, e.reason, e.actor_role, e.booking_id, e.property_id, true as recorded
  from public.account_events e where e.subject_id = auth.uid()
 ), derived as (
  select s.end_time + interval '30 days', 'contact_withdrawn', 'retention_elapsed', 'rabbitnest',
   b.id, p.id, false
  from public.bookings b
  join public.properties p on p.id = b.property_id
  join public.viewing_slots s on s.id = b.slot_id
  where (b.student_id = auth.uid() or p.landlord_id = auth.uid())
   and b.status <> 'cancelled'
   and s.end_time + interval '30 days' <= now()
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'occurred_at',occurred_at,'kind',kind,'reason',reason,'actor_role',actor_role,
  'booking_id',booking_id,'property_id',property_id,'recorded',recorded)
  order by occurred_at desc), '[]'::jsonb)
 from (select * from stored union all select * from derived) u;
$$;
do $$
declare grantee text;
begin
 execute 'revoke all on function public.my_account_events() from public';
 foreach grantee in array array['anon','authenticated','service_role'] loop
  if exists (select 1 from pg_roles where rolname = grantee) then
   execute format('revoke all on function public.my_account_events() from %I', grantee);
  end if;
 end loop;
end $$;
grant execute on function public.my_account_events() to authenticated;


-- =============================================================================
-- D. The four writers, each gaining two lines and changing nothing else.
-- =============================================================================
-- Every one of these is reproduced from 009's version with log lines added.
-- No gate, no notice wording, no lock order and no error message changes.

-- A booking begins both disclosures at once, so both parties get a row.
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
 perform public.log_account_event(auth.uid(),'booking_created','subject',result,p.id);
 perform public.log_account_event(p.landlord_id,'booking_created','counterparty',result,p.id);
 return result;
exception when unique_violation then raise exception 'This slot has already been booked' using errcode='23505';
end; $$;

-- A cancellation is two facts, and they are logged as two: the viewing is off,
-- and both sets of contact details stopped being readable at that instant.
-- 007 made the second happen and never recorded it; this is the record.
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
end; $$;

-- Completion does not change what either party may read: 008 moved the window
-- off the status and onto the slot's end, precisely so that pressing or not
-- pressing this button buys nothing. It is logged because it is an event in
-- the booking's life that the student is told about and has no other record of.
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
 perform public.log_account_event(auth.uid(),'booking_completed','subject',b.id,p.id);
 perform public.log_account_event(b.student_id,'booking_completed','counterparty',b.id,p.id);
end; $$;

-- A listing leaving the site, for the owner and for everyone with a live
-- booking at it. auth.uid() can be null here, because the trigger also catches
-- an UPDATE run from the SQL editor, so the owner's own row says 'rabbitnest'
-- rather than claiming he pressed something he may not have pressed.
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
  perform public.log_account_event(new.landlord_id,'listing_retired',
   case when auth.uid()=new.landlord_id then 'subject' else 'rabbitnest' end, null, new.id);
  perform public.log_account_event(b.student_id,'listing_retired','counterparty',b.id,new.id)
  from public.bookings b join public.viewing_slots s on s.id=b.slot_id
  where b.property_id=new.id and b.status='confirmed' and s.start_time>now()
   and b.student_id is distinct from auth.uid();
 end if;
 return new;
end; $$;
commit;


-- =============================================================================
-- E. What this does not do.
-- =============================================================================
-- * It does not log a read. Knowing that a landlord looked at a student's
--   email on Tuesday would be a different and more invasive table: it would
--   need a row per page view, which means a row per person-watching-person,
--   and my_appointments() is STABLE and cannot write one anyway. What is
--   logged is the event that changed what may be read, which is the thing a
--   policy can promise and a reader can check.
-- * It does not log a withdrawal by the clock as a stored row, for the reason
--   argued at the head of this file. It derives it from the same arithmetic
--   the gate uses, and marks it `recorded: false` so nobody is misled about
--   which kind they are looking at.
-- * It does not record the values that were withdrawn, and cannot. See the
--   head of this file: there is no column that could hold one.
-- * It does not reach auth.audit_log_entries, which keeps plain email
--   addresses for both parties. Nothing in the public schema can, and this
--   table deliberately does not become a second copy of the same mistake.
-- * It does not cap how many viewings one student may book, so the harvesting
--   harm 009 chose knowingly is still unbounded. That is a change to the
--   authorization model and not a record-keeping change; it is argued in
--   make-it-work/ROUND-POLICY.md and left on the absence list rather than
--   slipped in here. What this file does for it is narrower and real: a
--   landlord can now see, in his own record, every booking made and cancelled
--   at his listings, so a pattern that nothing prevents is at least evidenced
--   for the one person who could act on it.
-- * It does not delete an account, and nothing in the public schema can. The
--   settled answer is still to anonymise in place, still called
--   pseudonymisation rather than deletion, and still not built. Note that this
--   table is ready for it: ON DELETE CASCADE on subject_id, no name and no
--   email, so pseudonymising a profile leaves nothing here to scrub.
-- * It gives nobody a way to report a person. There is still no report
--   channel and no contact address in this product, and /privacy says so in
--   as many words rather than printing an address nobody reads.
--
-- On the law, narrowly and unchanged from 007, 008 and 009. PIPEDA Schedule 1
-- clause 4.5.3 says information no longer needed "should be destroyed, erased,
-- or made anonymous", and section 5(2) says "should" marks a recommendation,
-- so the obligation is to have a procedure. Whether PIPEDA reaches this
-- product at all is unresolved: the Act governs commercial activity and
-- RabbitNest takes no payments. Nothing here says the product is unlawful, and
-- the user-facing page this migration pairs with does not mention the Act at
-- all, deliberately: a student reading English as a second language needs to
-- know what happens to her name, not which statute someone consulted.

-- Verification, to run after this migration.
--   As a signed-in person:
--     select jsonb_pretty(public.my_account_events());
--   As anyone, checking the log holds no contact details at all:
--     select column_name, data_type from information_schema.columns
--      where table_schema='public' and table_name='account_events';
--   Every column should be a uuid, a timestamp, a boolean, or a text column
--   named kind, reason or actor_role.
--   And that no client can write it:
--     select grantee, privilege_type from information_schema.role_table_grants
--      where table_schema='public' and table_name='account_events'
--       and grantee in ('anon','authenticated');
--   The only row should be authenticated / SELECT.
