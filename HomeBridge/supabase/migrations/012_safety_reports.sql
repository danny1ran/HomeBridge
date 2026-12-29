-- Run once, after 011_account_log.sql, in the Supabase SQL editor.
--
-- A PLACE TO WRITE DOWN WHAT HAPPENED, AND NOTHING MORE THAN THAT.
--
-- Nine migrations have worked on who may read whose name. Not one of them has
-- given the person at the door anywhere to say that something went wrong. A
-- student books a viewing, is sent alone to a private address, meets a man
-- whose name the product has just told her it has not checked, and if he
-- frightens her she has, inside this product, nothing. No form, no address, no
-- flow. That is the absence this migration closes, and the shape of the
-- closure is decided by one fact about this product:
--
--   THERE IS NOBODY TO TELL. No monitored mailbox. No moderation queue. No
--   staff. No scheduler, no edge function, no service-role key in any hand but
--   the owner's, and the owner has never answered an issue. Any sentence in
--   this product that implies somebody is watching would be false the moment
--   it was written.
--
-- A REPORT CHANNEL THAT SILENTLY GOES NOWHERE IS WORSE THAN NONE AT ALL,
-- because it invites a person in danger to rely on it and then does nothing.
-- So this migration does not build a channel to somebody. It builds the one
-- honest thing a product with no operator can offer:
--
--   A CONTEMPORANEOUS RECORD, KEPT FOR ITS AUTHOR AND NOBODY ELSE.
--
-- She writes down what happened, while she remembers it. RabbitNest stores it
-- with the instant she wrote it. She, and only she, can read it back, for as
-- long as she has an account. Nobody is told. The owner of the listing is not
-- told. The listing is not touched. No account is suspended. Nothing is
-- forwarded, because there is nowhere to forward it to.
--
-- That is worth something and it is worth saying what it is worth. The people
-- who can actually act here are outside this product: the police, a university
-- housing office, the Landlord and Tenant Board. All three ask what happened
-- and when. A note written on the day, with the day on it, which the author
-- cannot have edited afterwards, is a better answer than a memory four months
-- later. The /safety page already links to all three and this does not try to
-- replace them. The product's job is to hold the note, and that is the only
-- job it claims.
--
-- THE PAGE SAYS ALL OF THIS IN PLAIN WORDS, ABOVE THE BOX. Not in a footnote,
-- not after sending: before. Including the sentences that are bad news. No
-- response time is promised anywhere, because there is no response. The word
-- "report" is used because it is the word a frightened person will look for,
-- and the page immediately says what this report does and does not do.
--
--
-- WHY THIS NEEDS ITS OWN TABLE, AND NOT public.account_events.
--
-- 010 built the account log with NO FREE-TEXT COLUMN, on purpose, so that no
-- later migration could park a name or a message in a table with no clock on
-- it. A report has a body by definition. It cannot go in the log and the log's
-- defence is not being weakened to make room for it. Its own table, its own
-- row-level policy, its own grants, and the answer to "who can read it" is
-- written down below and proven by attack.
--
--
-- WHAT IS NOT IN A ROW, AND WHY.
--
-- There is no subject_id, no reported_id, no about_id: the row does not name
-- the person it is about, not even by uuid. Three reasons, in order of weight.
--
--   1. A column naming a stranger would be a second copy of an identity that
--      007, 008 and 009 spent three migrations putting a clock on. It would
--      sit here with no clock at all. That is the exact mistake 010 was shaped
--      to make impossible, in a different table.
--   2. Nothing would be done with it. There is no operator to act on a name.
--      A column exists to be read by something; this one would be read by
--      nothing.
--   3. The author can write the name in the body herself, and the page tells
--      her to, in those words, together with the reason: RabbitNest stops
--      showing her the owner's name and email 30 days after the viewing ends,
--      so if she wants to keep them she has to write them down. That is the
--      honest instruction and it puts the choice with the person whose safety
--      it is.
--
-- booking_id and property_id are here, both nullable, both pointing at rows
-- she is already entitled to see. They let her find the note again next to the
-- viewing it belongs to, and they let the note be written about a listing she
-- never booked. Nothing resolves them to a name on her behalf.
--
--
-- APPEND-ONLY, INCLUDING FOR ITS AUTHOR, WHICH IS A REAL DECISION AND A COST.
--
-- There is no UPDATE grant and no DELETE grant, to anyone. The author cannot
-- edit her note and cannot remove it. In favour: a note that can be rewritten
-- afterwards is worth much less as the thing it is for, and every other record
-- in this product is already append-only, so this is the house rule and not a
-- new one. Against, and said rather than hidden: a person who wrote something
-- in distress, or who typed a stranger's name into the one box in RabbitNest
-- that keeps it for ever, cannot take it back. The page says so before she
-- types. 012's pseudonymisation does not reach into these bodies either, and
-- 012 says that too. If the owner of the product decides the author should be
-- able to withdraw her own note, that is one policy and one grant, and the
-- comment in part C says exactly which.


-- =============================================================================
-- A. The table.
-- =============================================================================
-- `if not exists` on the table and the index, and the policy guarded by a
-- lookup, so this file can be pasted twice. 009 learned that the hard way
-- against a live database and 010 followed it; the only person who can apply
-- this to the real project has never replied and may well paste it more than
-- once.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

create table if not exists public.safety_reports (
 id uuid primary key default gen_random_uuid(),
 -- The author, and the only identity in the row. The policy below is
 -- author_id = auth.uid(), so what a row tells its reader about who they are
 -- is something they already know.
 author_id uuid not null references public.profiles(id) on delete cascade,
 -- What it is about, as far as the product knows: a viewing, a listing, or
 -- neither. Both nullable, because something can go wrong at a viewing that
 -- was cancelled, and a listing can be a fraud with nothing booked at all.
 booking_id uuid references public.bookings(id),
 property_id uuid references public.properties(id),
 -- An enumeration, so the list can be read back without reading the bodies.
 -- These five were chosen from what this product can actually put a person in
 -- front of: a home that is not the home, a demand for money before a lease, a
 -- person who frightened her, a person who did not come, and anything else.
 kind text not null check (kind in
  ('not_as_described','asked_for_money','frightened_or_pressured','did_not_turn_up','other')),
 -- The body. The one free-text column in this product, and the reason this is
 -- not in account_events. Bounded so a client cannot park a megabyte here, and
 -- not empty, because a report with no words in it is not a report.
 body text not null check (length(btrim(body)) between 1 and 4000),
 -- When she wrote it. The whole value of the note.
 created_at timestamptz not null default now()
);
create index if not exists safety_reports_author
 on public.safety_reports(author_id, created_at desc);


-- =============================================================================
-- B. Who can read it: the author. Nobody else. Said here, proven by attack.
-- =============================================================================
-- Row-level security denies every command that has no policy, so UPDATE and
-- DELETE are refused by the absence of a policy as well as by the absence of a
-- grant. Two independent refusals, which is the same belt-and-braces 010 used.
--
-- `revoke all ... from anon, authenticated` BY NAME rather than from PUBLIC: a
-- Supabase project's default privileges hand a new table a direct grant to
-- anon, and a revoke from PUBLIC does not touch a direct grant. That is 007
-- part A's lesson about functions, applied to a table, exactly as 010 applied
-- it. Without this line the table is world-readable on the real project while
-- a test of the policies passes.
alter table public.safety_reports enable row level security;
revoke all on public.safety_reports from anon, authenticated;
grant select, insert on public.safety_reports to authenticated;
do $$
begin
 if not exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'safety_reports'
   and p.polname = 'safety_report_own_read') then
  create policy safety_report_own_read on public.safety_reports
   for select to authenticated using (author_id = auth.uid());
 end if;
 if not exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'safety_reports'
   and p.polname = 'safety_report_own_write') then
  -- An insert only for yourself. A client that sets author_id to somebody
  -- else is refused by the WITH CHECK, not by the server code that normally
  -- fills the column in, so the rule holds even when the request skips the
  -- API and goes straight to PostgREST with a valid token.
  create policy safety_report_own_write on public.safety_reports
   for insert to authenticated with check (author_id = auth.uid());
 end if;
end $$;
commit;


-- =============================================================================
-- C. What this migration deliberately does not do.
-- =============================================================================
-- * It does not notify anybody. There is no add_notice() call here, in either
--   direction. The owner of the listing is not told that a report exists,
--   which is the single most important sentence on the page: a product that
--   quietly told him would have put her in more danger than before.
-- * It writes nothing to public.account_events. A report is not an event in a
--   booking's life, and more to the point, the account log is readable by its
--   subject, who would then be the counterparty on a row they could read.
--   Nothing about a report is derivable by anybody but its author.
-- * It does not touch the listing, the booking, the slot or either account. No
--   suspension, no flag, no takedown. There is nobody to review an appeal, and
--   a product that hid a home because one person typed a sentence would be a
--   product anyone could use to take a competitor's listing down.
-- * It does not let the author edit or remove her own note. One policy and one
--   grant would change that:
--     grant delete on public.safety_reports to authenticated;
--     create policy safety_report_own_delete on public.safety_reports
--      for delete to authenticated using (author_id = auth.uid());
--   It is not done here because the argument above cuts both ways and the
--   decision is the product owner's, not this migration's.
-- * It does not reach anything outside the public schema. auth.users and
--   auth.audit_log_entries are untouched, as always.
-- * It does not put a clock on a report. Every other identity-bearing thing in
--   this product has one; a body the author typed herself does not, because
--   the product cannot read what is in it and the whole point is that it is
--   hers to keep. That is the honest trade and it is on the page.
--
-- On the law, narrowly, and unchanged in substance from 007 to 010. PIPEDA
-- Schedule 1 clause 4.5 asks that personal information not be used or
-- disclosed for purposes other than those for which it was collected. A report
-- is collected for one purpose, is disclosed to nobody, and is kept for the
-- person who wrote it. Whether PIPEDA reaches this product at all is still
-- unresolved, because the Act governs commercial activity and RabbitNest takes
-- no payments. Nothing here says the product is unlawful.

-- Verification, to run after this migration.
--   As the author, after writing one:
--     select id, kind, created_at from public.safety_reports;
--   should answer her own rows and no others.
--   As anybody else, signed in:
--     select count(*) from public.safety_reports;
--   should answer 0, whatever rows exist.
--   As anon:
--     select count(*) from public.safety_reports;
--   should answer "permission denied for table safety_reports".
--   As the author again:
--     delete from public.safety_reports;  -- permission denied
--     update public.safety_reports set body = 'x';  -- permission denied
