-- Run once, after 013_booking_messages.sql, in the Supabase SQL editor.
--
-- PAY DOWN THE THREE DEFECTS ELEVEN ROUNDS OF BUILDING LEFT BEHIND.
--
-- This file adds no feature, no table, no column and no page. Every line of it
-- exists because something that is already true in this product is written
-- down in more than one place, and two copies of a rule are a rule that can
-- drift. Three rounds have named these and none has closed one.
--
--   A. listing_owner() in 009 hand-copies the three arms of the property_read
--      policy in 001, because it is SECURITY DEFINER and row-level security
--      does not run inside it. 009 says so in its own comment and calls it the
--      right call at the time. It is a time bomb: change the policy and the
--      copy keeps the old answer, and nothing fails.
--   B. The 30-day retention arithmetic is in my_appointments() in 009, in
--      my_account_events() in 010, and in booking_contact_open() in 013.
--      013's copy is pinned to 009's by a test that reads both files and
--      compares the substring. That is better than a comment and it is not the
--      same thing as one copy.
--   C. The property-images bucket takes an upload from any client holding the
--      anon key and a landlord account, under any folder name that begins with
--      that account's own id, whether or not there is a listing there, whether
--      or not it belongs to that account, and without limit. The API route
--      that writes the property_images row cannot see those objects, and they
--      are publicly readable at a URL for as long as they exist. The round
--      that found this wrote that closing it needs a service-role key or an
--      edge function and that neither exists. THAT WAS WRONG, and the proof
--      that it was wrong is in this repository: 008 already creates a policy
--      on storage.objects from an ordinary migration. Part C uses the same
--      road.
--
-- WHAT POSTGRESQL DOES NOT GIVE, said plainly because part A is the one task
-- here with no clean answer. There is no way to reference a policy's
-- expression from anywhere else: pg_policy stores a parsed node tree, the only
-- reader is pg_get_expr(), and nothing accepts its text back as an expression
-- without dynamic SQL executed at definition time. A policy cannot call
-- itself out to a view, either, because a view over the table applies the same
-- policy. So the rule cannot be written once and READ by both. It can be
-- written once and CALLED by both, which is what part A does: one function
-- holds the expression, the policy calls it on the row's own columns, and the
-- function that bypasses row-level security calls it on the same three values.
-- The duplication becomes a call, and tests/one-rule-one-place.test.ts fails
-- if either side stops making that call, if a third arm appears in one and not
-- the other, or if the two ever answer differently on any of the cases it
-- builds.


-- =============================================================================
-- A. ONE VISIBILITY RULE, CALLED TWICE.
-- =============================================================================
-- 001 writes the rule as a policy expression over the row's own columns:
--
--   create policy property_read on public.properties for select
--    using(status='active' or landlord_id=auth.uid() or public.has_booking(id));
--
-- 009 writes the same three arms again by hand inside listing_owner(), which
-- is SECURITY DEFINER and therefore does not get the policy for free. Its own
-- comment is right about why that was necessary and right that it is a copy.
--
-- The function below takes the three values the rule reads and answers the
-- question. The policy hands it the row's columns; listing_owner() hands it
-- the same three values off the row it has already joined. Neither holds the
-- expression any more.
--
-- It is NOT security definer, on purpose. Called from the policy it must run
-- as the reader, and the only thing it touches is has_booking(), which is
-- definer already and has been since 001. Making this one definer would mean a
-- function that answers "can you see this listing" with somebody else's
-- authority, which is the shape of the hole it is here to prevent.
--
-- A reader may ask why the policy is not simply replaced with a call to
-- listing_owner(). It cannot be: that function reads public.properties, and a
-- policy on properties that called it would be infinite recursion in a policy,
-- which PostgreSQL refuses at query time with a message about exactly that.
-- The function below reads no table at all, which is why it is safe in both
-- places.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

create or replace function public.property_visible(p_status text, p_landlord uuid, p_property uuid)
 returns boolean language sql stable set search_path = '' as $$
 select p_status='active' or p_landlord=auth.uid() or public.has_booking(p_property); $$;
revoke execute on function public.property_visible(text,uuid,uuid) from public;
revoke execute on function public.property_visible(text,uuid,uuid) from anon,authenticated;
-- Granted to both, by name, because the policy that calls it runs as the
-- reader and anon reads active listings on the signed-out site.
grant execute on function public.property_visible(text,uuid,uuid) to anon,authenticated;

alter policy property_read on public.properties
 using(public.property_visible(status,landlord_id,id));

-- 009's function, restated whole, which is the house pattern since 007, with
-- the three hand-copied arms replaced by the one call. Everything else in it,
-- including the split_part() shortcut and the reasons 009 gives for leaving it
-- alone, is byte for byte what 009 wrote.
create or replace function public.listing_owner(p_property uuid)
 returns table(given_name text, member_since date, active_listings integer)
 language sql stable security definer set search_path = '' as $$
 select nullif(split_part(pr.full_name,' ',1),''),
  date_trunc('month',pr.created_at)::date,
  (select count(*)::integer from public.properties p2
    where p2.landlord_id=pr.id and p2.status='active')
 from public.properties p join public.profiles pr on pr.id=p.landlord_id
 where p.id=p_property
  and public.property_visible(p.status,p.landlord_id,p.id); $$;
revoke execute on function public.listing_owner(uuid) from public;
grant execute on function public.listing_owner(uuid) to anon,authenticated;


-- =============================================================================
-- B. ONE RETENTION RULE, CALLED EVERYWHERE.
-- =============================================================================
-- The number 30 and the arithmetic around it were in three files and eight
-- expressions. After this part the number exists in exactly one function body
-- in the whole schema, and tests/one-rule-one-place.test.ts asserts that by
-- reading pg_get_functiondef() for every function in the public schema rather
-- than by comparing the text of two files. A test that reads files can only
-- see the files it was told to read; a test that reads the catalog sees a
-- fourth copy the day somebody adds one.
--
-- THE RULE IS NOT CHANGED AND MUST NOT BE. 30 days from the slot's end, one
-- gate, shut early by cancellation. Every expression below is the same
-- expression it replaces, and part B's tests prove that by snapshotting what
-- my_appointments() and my_account_events() answer in all six booking states
-- before this file is applied and comparing them, character for character,
-- with what they answer after.
--
-- WHY THIS DOES NOT CONTRADICT 009'S ARGUMENT AGAINST A HELPER, which is a
-- settled decision and is not being re-litigated. 009 refuses a helper that
-- would take the booking and the slot and return one boolean FOR A SIDE,
-- because then the student's gate and the landlord's would differ by an
-- argument instead of by a visible line, and the symmetry would stop being
-- readable in a diff. That refusal is honoured here. contact_open() does not
-- know which side is asking. The `b.student_id=auth.uid()` and
-- `p.landlord_id=auth.uid()` halves stay exactly where 009 put them, spelled
-- out, side by side, and the only difference between the two sides is still
-- which id is compared with auth.uid().
--
-- STABLE and not IMMUTABLE, deliberately. timestamptz + interval depends on
-- the session time zone for anything measured in days, so the planner is told
-- the truth about it.
create or replace function public.contact_until(p_end timestamptz) returns timestamptz
 language sql stable set search_path = '' as $$ select p_end+interval '30 days'; $$;
create or replace function public.contact_open(p_status text, p_end timestamptz) returns boolean
 language sql stable set search_path = '' as $$
 select p_status<>'cancelled' and public.contact_until(p_end)>now(); $$;
-- Granted to NOBODY. Every caller of these two is already a SECURITY DEFINER
-- function owned by the same role, so no client role needs EXECUTE, and the
-- revoke is by name because a Supabase project's default privileges hand a new
-- function EXECUTE to anon and authenticated whatever a revoke from PUBLIC
-- does. 007 removed those defaults; this says it again rather than trusting it.
revoke execute on function public.contact_until(timestamptz) from public;
revoke execute on function public.contact_until(timestamptz) from anon,authenticated;
revoke execute on function public.contact_open(text,timestamptz) from public;
revoke execute on function public.contact_open(text,timestamptz) from anon,authenticated;

-- B1. 009's my_appointments(), restated whole with the six copies replaced by
-- six calls. Nothing else in it moves.
create or replace function public.my_appointments() returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'status',b.status,'property_id',p.id,
 'title',coalesce(b.property_title,p.title),'address',coalesce(b.property_address,p.address),
 'current_title',p.title,'current_address',p.address,
 'start_time',s.start_time,'end_time',s.end_time,'viewing_type',s.viewing_type,
 'meeting_url',case when b.status<>'cancelled' then s.meeting_url else null end,
 'cancelled_by',b.cancelled_by,'cancelled_at',b.cancelled_at,
 -- Her identity, to him. 008's four lines, with the one gate called instead
 -- of spelled out. Which id is compared with auth.uid() is still the only
 -- thing that differs from his four, and it is still checkable by eye.
 'student_name',case when b.student_id=auth.uid() or public.contact_open(b.status,s.end_time) then pr.full_name else null end,
 'student_email',case when b.student_id=auth.uid() or public.contact_open(b.status,s.end_time) then pr.email else null end,
 'student_contact_withdrawn',(not public.contact_open(b.status,s.end_time)),
 'student_contact_withdrawn_reason',case when b.status='cancelled' then 'cancelled'
  when public.contact_until(s.end_time)<=now() then 'retention_elapsed' else null end,
 'student_contact_until',case when not public.contact_open(b.status,s.end_time) then null
  else public.contact_until(s.end_time) end,
 -- His identity, to her. The same four lines with p.landlord_id where
 -- b.student_id stood and lo.* where pr.* stood. Nothing else differs.
 'landlord_name',case when p.landlord_id=auth.uid() or public.contact_open(b.status,s.end_time) then lo.full_name else null end,
 'landlord_email',case when p.landlord_id=auth.uid() or public.contact_open(b.status,s.end_time) then lo.email else null end,
 'landlord_contact_withdrawn',(not public.contact_open(b.status,s.end_time)),
 'landlord_contact_withdrawn_reason',case when b.status='cancelled' then 'cancelled'
  when public.contact_until(s.end_time)<=now() then 'retention_elapsed' else null end,
 'landlord_contact_until',case when not public.contact_open(b.status,s.end_time) then null
  else public.contact_until(s.end_time) end)
 order by s.start_time),'[]'::jsonb)
 from public.bookings b join public.properties p on p.id=b.property_id join public.viewing_slots s on s.id=b.slot_id
 join public.profiles pr on pr.id=b.student_id
 join public.profiles lo on lo.id=p.landlord_id
 where b.student_id=auth.uid() or p.landlord_id=auth.uid(); $$;
revoke execute on function public.my_appointments() from public;
grant execute on function public.my_appointments() to authenticated;

-- B2. 010's my_account_events(), restated whole. 010's own comment says the
-- derived arm "repeats 008's arithmetic deliberately and is the one place in
-- this file where that duplication exists", and that the cost is a change to
-- the window having to be made in both files. That cost is now paid: there is
-- one place, and it is not in this function.
--
-- The derived arm's condition is NOT `not contact_open(...)`. It is
-- `status<>'cancelled' and contact_until(end_time)<=now()`, which is what 010
-- wrote, because this row records the clock running out and not a
-- cancellation; a cancelled booking gets a recorded contact_withdrawn row with
-- reason 'cancelled' from cancel_booking() instead. Collapsing the two into one
-- negation would have changed the behaviour, so it was not done.
create or replace function public.my_account_events() returns jsonb
 language sql stable security definer set search_path = '' as $$
 with stored as (
  select e.occurred_at, e.kind, e.reason, e.actor_role, e.booking_id, e.property_id, true as recorded
  from public.account_events e where e.subject_id = auth.uid()
 ), derived as (
  select public.contact_until(s.end_time), 'contact_withdrawn', 'retention_elapsed', 'rabbitnest',
   b.id, p.id, false
  from public.bookings b
  join public.properties p on p.id = b.property_id
  join public.viewing_slots s on s.id = b.slot_id
  where (b.student_id = auth.uid() or p.landlord_id = auth.uid())
   and b.status <> 'cancelled'
   and public.contact_until(s.end_time) <= now()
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

-- B3. 013's gate. The one clause becomes the one call. Everything that asks
-- through this function in 013 -- the SELECT policy, the INSERT policy,
-- send_booking_message() before it writes, and the sweep, negated -- keeps
-- asking through it and is untouched by this file.
create or replace function public.booking_contact_open(p_booking uuid) returns boolean
 language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.bookings b
  join public.viewing_slots s on s.id=b.slot_id
  where b.id=p_booking
   and public.contact_open(b.status,s.end_time)); $$;
revoke execute on function public.booking_contact_open(uuid) from public;
grant execute on function public.booking_contact_open(uuid) to authenticated;


-- =============================================================================
-- C. THE BUCKET, WHICH IS THE ONE OF THE THREE THAT IS A SECURITY HOLE.
-- =============================================================================
-- MEASURED FIRST, against a real local Supabase, anon key only, no API route
-- called at any point. A landlord account signed up through GoTrue:
--
--   uploads a PNG under his own listing                    200  (legitimate)
--   uploads a PNG under a folder that is no listing at all  200
--   uploads a PNG under ANOTHER owner's listing id          200
--   uploads a TEXT FILE declared image/png                  200
--   uploads declaring text/plain                            400  bucket mime
--   uploads into the other landlord's folder                400  RLS
--   a STUDENT uploads into her own folder                    400  RLS
--   anon uploads with no token                               400  RLS
--   all four of the 200s are publicly readable afterwards    200
--   property_images rows for that listing afterwards        []
--
-- So the bucket is a public file host for anybody willing to sign up as a
-- landlord: any folder name under your own id, no listing needed, no limit on
-- how many, publicly readable at a URL, and attached to nothing the product can
-- see. What 001 already stops is the other account's folder, the student, anon,
-- and anything that does not declare one of three image mime types. What it
-- does not stop is everything above it.
--
-- THE PREMISE THAT THIS NEEDS A SERVICE-ROLE KEY OR AN EDGE FUNCTION IS FALSE,
-- and this repository already disproves it: 001 creates two policies on
-- storage.objects and 008 adds a third, all three from ordinary migrations.
-- storage.objects is an ordinary table with row-level security on it. The only
-- thing it needs is the rights of whoever runs the migration, which in a
-- Supabase project is the same role that created the bucket in 001.
--
-- WHAT A POLICY CAN AND CANNOT DO HERE, exactly, because the difference is the
-- whole honest answer.
--
--   CAN: refuse any object whose name is not the shape this product builds;
--   refuse any object under a listing the uploader does not own; refuse the
--   twenty-fifth object in one listing's folder.
--
--   CANNOT: require that the object be attached to a property_images row. The
--   row cannot exist before the object does, because the row's image_url is
--   the object's public URL, so a policy that demanded a row would refuse
--   every legitimate first upload. Reversing that order -- the API reserves a
--   path by writing the row, then the client uploads to exactly that path --
--   is the one design that would close it completely, and it is a change to
--   the owner's table and to his upload flow rather than a rule added
--   underneath them. It is written out in part D for him to accept or refuse.
--
-- So this part narrows the hole from "a public file host" to "at most
-- twenty-four images per listing you actually own, under names this product
-- itself would build". It does not shut it, and it is not written up as
-- though it did.
create or replace function public.listing_image_writable(p_name text) returns boolean
 language sql stable security definer set search_path = '' as $$
 select p_name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}[.](jpg|jpeg|png|webp)$'
  and split_part(p_name,'/',1)=auth.uid()::text
  and exists(select 1 from public.properties p
   where p.id::text=split_part(p_name,'/',2) and p.landlord_id=auth.uid())
  and (select count(*) from storage.objects o
   where o.bucket_id='property-images'
    and o.name like split_part(p_name,'/',1)||'/'||split_part(p_name,'/',2)||'/%') < 24; $$;
-- Every comparison is made on text and nothing is cast to uuid, deliberately:
-- AND does not short-circuit in a predictable order in SQL, so a cast that
-- could fail on a hostile path would turn a refusal into an error. Nothing in
-- here can raise.
--
-- SECURITY DEFINER so that the count is the real one. Read as the caller it
-- would be filtered by 008's property_image_read policy, which happens to
-- cover exactly this folder and so would give the same answer today; relying
-- on that would be relying on a second rule staying in step with this one,
-- which is the thing this whole file exists to stop.
--
-- It tells the caller only about the caller: whether a path under their own id
-- names their own listing and whether that listing's folder is full.
revoke execute on function public.listing_image_writable(text) from public;
revoke execute on function public.listing_image_writable(text) from anon,authenticated;
grant execute on function public.listing_image_writable(text) to authenticated;

-- The policy itself, in a block that does not abort the migration if this
-- database will not let its runner touch storage.objects. If that happens the
-- bucket is left exactly as 001 left it, the rest of this file still applies,
-- and the notice says what to run and who has to run it. A failed CREATE rolls
-- the DROP back with it, so there is no state in which the bucket has no
-- upload policy at all.
do $$
begin
 drop policy if exists property_image_upload on storage.objects;
 create policy property_image_upload on storage.objects for insert to authenticated
  with check (bucket_id='property-images' and public.my_role()='landlord'
   and public.listing_image_writable(name));
exception when insufficient_privilege or undefined_table then
 raise notice 'RabbitNest 014: could not replace the property_image_upload policy on storage.objects (%). The rest of this migration applied. Run part C as the storage owner; the statements are in the comment at the end of this file.', sqlerrm;
end $$;
commit;


-- =============================================================================
-- D. WHAT THIS FILE DOES NOT CLOSE.
-- =============================================================================
-- * A landlord can still put twenty-four images in each of his own listings'
--   folders and never attach one of them to anything, and there is no limit on
--   how many listings one account may create: item 5 on the standing list.
--   The bound is per listing, not per account, and it is a bound rather than a
--   closure.
-- * Nothing here checks the BYTES of an upload. The bucket checks the declared
--   mime type and the API route reads the first bytes before it writes the row,
--   so a text file can still reach the bucket declared as image/png, and still
--   cannot reach a listing. Unchanged by this file and still true.
-- * An object whose listing is deleted is not removed with it. properties has
--   ON DELETE CASCADE to property_images and nothing cascades into storage.
-- * listing_owner() and property_read now call one function. They are still
--   two call sites, and a later round that adds a fourth arm to one and not
--   the other will be caught by a test rather than by the type system, because
--   PostgreSQL offers nothing stronger here.
--
-- THE ONE DESIGN THAT WOULD CLOSE THE BUCKET COMPLETELY, for the owner to
-- accept or refuse, written out rather than done, because it changes his table
-- and his upload flow:
--
--   alter table public.property_images add column if not exists reserved_at timestamptz;
--   -- POST /api/properties/:id/images writes the row FIRST, with a
--   -- storage_path the server generates and an image_url it computes, then
--   -- answers the client with that path. The client uploads to exactly that
--   -- path and nowhere else. Then:
--   create policy property_image_upload on storage.objects for insert to authenticated
--    with check (bucket_id='property-images'
--     and exists(select 1 from public.property_images i
--      join public.properties p on p.id=i.property_id
--      where i.storage_path=name and p.landlord_id=auth.uid()));
--   -- and a sweep for rows whose object never arrived:
--   delete from public.property_images i where i.storage_path is not null
--    and i.reserved_at < now()-interval '1 hour'
--    and not exists(select 1 from storage.objects o
--     where o.bucket_id='property-images' and o.name=i.storage_path);
--
-- That is a closure and not a narrowing: no object can exist in that bucket
-- that a listing does not already point at. The costs are a nullable column, a
-- row that exists before its picture does, and a sweep nothing in this product
-- runs. It is his call.
--
-- IF PART C COULD NOT APPLY, the two statements to run as the owner of
-- storage.objects, which in a Supabase project means the SQL editor's own role
-- or supabase_storage_admin:
--
--   drop policy if exists property_image_upload on storage.objects;
--   create policy property_image_upload on storage.objects for insert to authenticated
--    with check (bucket_id='property-images' and public.my_role()='landlord'
--     and public.listing_image_writable(name));
--
-- Verification, to run after this migration.
--   select public.contact_until(now());            -- now + 30 days
--   select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
--    where n.nspname='public' and pg_get_functiondef(p.oid) like '%interval ''30 days''%';
--                                                  -- 1, and it is contact_until
--   select pg_get_expr(polqual,polrelid) from pg_policy
--    where polname='property_read';                -- property_visible(...)
--   select pg_get_expr(polwithcheck,polrelid) from pg_policy
--    where polname='property_image_upload';        -- listing_image_writable(name)
--   As a landlord, through the Storage API with the anon key:
--     upload to <your id>/<a listing you own>/<uuid>.png     -- accepted
--     upload to <your id>/not-a-listing/<uuid>.png           -- refused
--     upload to <your id>/<somebody else's listing>/<uuid>.png -- refused
--     upload to <your id>/<a listing you own>/notes.txt      -- refused
