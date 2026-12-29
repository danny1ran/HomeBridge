-- Run once, after 015_bucket_ceilings.sql, in the Supabase SQL editor.
--
-- MAKE 014'S 24-OBJECT CEILING HOLD UNDER CONCURRENCY.
--
-- 014 part C caps a listing's image folder at 24 objects with a count inside
-- the property_image_upload policy's WITH CHECK. Round an earlier change measured that
-- cap and found it exact when uploads arrive one at a time and advisory when
-- they arrive at once: at 96 concurrent uploads into a folder already holding
-- 23 it measured 31 and 38 objects, and this round measured 26, 30, 34, 37 and
-- 29 in five more runs. The rule says fewer than 24.
--
-- an earlier change tried the obvious repair, a per-folder pg_advisory_xact_lock taken
-- before the count with the function made volatile, and reported honestly that
-- it did not hold: 28, 28 and 24. It could not say why. This file says why,
-- and the reason is not the one three briefs have guessed.
--
-- WHY NO LOCK, COUNTER OR CONSTRAINT INSIDE THE POLICY CAN WORK. Measured, not
-- reasoned. A copy of listing_image_writable() was instrumented to write a row
-- to an ordinary table and to RAISE LOG on every evaluation, and three uploads
-- were sent one at a time. The server log shows six evaluations, two per
-- upload, each of which inserted a log row and was handed a row id. Not one of
-- those six rows survived. Every evaluation of this policy happens inside a
-- transaction that is rolled back.
--
-- The cause is in the container's own environment: storage-api connects as
-- supabase_storage_admin, and that role OWNS storage.objects, which has
-- relrowsecurity but not relforcerowsecurity, so the authoritative INSERT is
-- not subject to row-level security at all. The policy is enforced by
-- storage-api simulating the write as the caller's role in a transaction it
-- then abandons. So:
--
--   * the check and the insert are in DIFFERENT transactions;
--   * an advisory transaction lock taken in the check is released when the
--     check's transaction rolls back, before the real insert happens, which is
--     exactly why an earlier change lock did not hold;
--   * a counter column incremented in the check is rolled back with it;
--   * a slot reserved against a unique constraint in the check is rolled back
--     with it.
--
-- The instrumented run at 96 concurrent is the same finding from the other
-- side: SEVENTY of the ninety-six evaluations were handed the count 23 and
-- answered yes. A lock that serialised them would have let one.
--
-- THE BRIEF'S HYPOTHESIS WAS SEPARATELY TESTED AND IS FALSE. Three briefs have
-- proposed that under READ COMMITTED the statement snapshot is fixed before the
-- lock is acquired, so the count cannot see a row committed while it waited.
-- Two sessions on a scratch table, one holding the lock and committing a row,
-- the other blocked on it:
--
--   lock and count in ONE statement, volatile SQL   -> count 0   (blind)
--   lock then count, separate statements, STABLE    -> count 0   (blind)
--   lock then count, separate statements, VOLATILE  -> count 1   (sees it)
--
-- So a volatile PL/pgSQL function that takes the lock in its own statement
-- does see committed state. The snapshot is a real trap and it is what broke
-- an earlier change single-statement attempt, but it is not the reason the ceiling
-- leaks. That version of the function was built and measured anyway: 24, 27,
-- 25, 29 and 28 at 96 concurrent. Still breached, because the check still
-- never runs in the transaction that writes the row.
--
-- WHERE THE CONTROL HAS TO LIVE, AND WHY IT CAN. A BEFORE INSERT trigger on
-- storage.objects fires inside whatever transaction inserts the row, including
-- the owner's, and is not skipped by row-level security being inapplicable.
-- an earlier change concluded that storage.objects cannot be touched from SQL here,
-- from three refusals, and those three refusals are real. CREATE TRIGGER is
-- not one of them: ALTER TABLE ... DISABLE TRIGGER and SET ROLE need ownership,
-- but CREATE TRIGGER needs only the TRIGGER privilege, and the migration role
-- has it:
--
--   select has_table_privilege('postgres','storage.objects','TRIGGER');  -- t
--
-- So the correction to that round is narrow and specific: deleting objects
-- from SQL is still refused three ways and a sweep is still not available.
-- Adding a check that runs on insert is available, and this file uses it.
--
-- 014 IS NOT TOUCHED AND ITS NUMBER IS NOT CHANGED. The policy still refuses
-- the three things it refuses, still with the same message, and still answers
-- exactly the same way when uploads arrive one at a time. The trigger below
-- adds nothing to the rule; it makes the one arm of it that was advisory
-- enforceable. 24 is the owner's number and 24 is what this file counts to.


-- =============================================================================
-- THE GUARD.
-- =============================================================================
-- Not SECURITY DEFINER. It runs as whoever is inserting, which for the
-- authoritative write is the owner of storage.objects, and reading that table
-- is the only thing it does.
--
-- VOLATILE, which is the default and is relied on: the lock and the count are
-- separate statements, and a volatile function's statements each take a fresh
-- snapshot, so the count sees rows committed while this transaction waited for
-- the lock. Marking it STABLE would silently reintroduce the defect, which the
-- probe above measured rather than assumed.
--
-- The lock is taken only after the path has been recognised as a listing
-- folder, so a hostile name cannot make this function take locks.
--
-- An object being written over its own name is not counted against the
-- ceiling: o.name <> new.name. For a name that is not already there, which is
-- every upload this product makes, that changes nothing and the count is
-- 014's count.
--
-- THE MESSAGE AND THE ERROR CODE ARE BORROWED ON PURPOSE, and this is the one
-- thing in the file that is not what it appears to be, so it is written down
-- rather than left to be discovered. A trigger is not a policy, and raising
-- 'new row violates row-level security policy' with errcode 42501 from one is
-- a lie about which mechanism refused. It is told because of what was measured
-- when the truth was told instead: with errcode 23514 and a plain message, the
-- twenty-fifth upload came back
--
--   500 {"statusCode":"500","error":"DatabaseError","message":"database error,
--        code: 23514","code":"DatabaseError"}
--
-- where before 016 it came back
--
--   400 {"statusCode":"403","error":"Unauthorized","message":"new row violates
--        row-level security policy","code":"AccessDenied"}
--
-- A 500 reads to a landlord, and to anything watching logs, as this product
-- breaking rather than refusing, and it would have been a new failure surface
-- introduced by a file whose whole purpose is to make an existing refusal
-- reliable. With 42501 the refusal is byte-identical to the one 014 already
-- gives, measured on all three refused paths. The real reason is in DETAIL,
-- where a reader of the database sees it and a client does not.
--
-- The narrow regex is the second half of the same care: it matches exactly the
-- shape 014's function matches, so a path 014's policy would refuse for some
-- other reason falls through to the policy and is refused by it, with the
-- policy's own answer, instead of being pre-empted here.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

create or replace function public.rabbitnest_image_ceiling() returns trigger
 language plpgsql set search_path = '' as $fn$
declare v_folder text; v_count bigint;
begin
 if new.bucket_id is distinct from 'property-images' then return new; end if;
 if new.name !~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}[.](jpg|jpeg|png|webp)$'
  then return new; end if;
 v_folder := split_part(new.name,'/',1)||'/'||split_part(new.name,'/',2);
 perform pg_advisory_xact_lock(hashtextextended(v_folder,0));
 select count(*) into v_count from storage.objects o
  where o.bucket_id='property-images' and o.name like v_folder||'/%'
   and o.name <> new.name;
 if v_count >= 24 then
  raise exception 'new row violates row-level security policy'
   using errcode='insufficient_privilege',
    detail='RabbitNest allows 24 images per listing. Remove one before adding another.';
 end if;
 return new;
end; $fn$;
-- The function lives in public and not in storage, because the migration role
-- is refused CREATE on the storage schema: "permission denied for schema
-- storage", measured, which is a fourth refusal to add to an earlier change three.
-- The trigger is still on storage.objects; only the function it calls is
-- somewhere this role may write.
--
-- EXECUTE is granted by name to the two roles that reach an INSERT on
-- storage.objects: the owner, which performs the authoritative write, and
-- authenticated, which is the role storage-api simulates the write as. A
-- Supabase project's default privileges would hand it to anon and
-- authenticated anyway; 007 removed those defaults, so this says it instead of
-- trusting it.
revoke execute on function public.rabbitnest_image_ceiling() from public;
revoke execute on function public.rabbitnest_image_ceiling() from anon;
grant execute on function public.rabbitnest_image_ceiling() to authenticated;
do $$ begin grant execute on function public.rabbitnest_image_ceiling() to supabase_storage_admin;
exception when undefined_object then
 raise notice 'RabbitNest 016: role supabase_storage_admin does not exist here, so EXECUTE was not granted to it. On a Supabase project it does.'; end $$;

-- In a block that does not abort the migration if this database will not let
-- its runner add a trigger to storage.objects, which is the shape 014 part C
-- uses for the same reason. If it fails, the bucket is left exactly as 014
-- left it, the ceiling goes back to being advisory under concurrency, and the
-- notice says so rather than letting the file look as if it worked.
do $$
begin
 drop trigger if exists rabbitnest_image_ceiling on storage.objects;
 create trigger rabbitnest_image_ceiling before insert on storage.objects
  for each row execute function public.rabbitnest_image_ceiling();
exception when insufficient_privilege or undefined_table then
 raise notice 'RabbitNest 016: could not add the rabbitnest_image_ceiling trigger to storage.objects (%). The 24-image ceiling in 014 stays exact one upload at a time and advisory under concurrent uploads; it was measured at 26 to 38 objects in a folder whose rule is fewer than 24. Run this file as a role holding the TRIGGER privilege on storage.objects.', sqlerrm;
end $$;
commit;


-- =============================================================================
-- WHAT THIS FILE DOES NOT CLOSE.
-- =============================================================================
-- * There is still no ceiling per ACCOUNT. 014 part D filed it as item 5 and
--   an earlier change put a number on it, 41 listings from one account, each with its
--   own 24. The number is the owner's to pick and it is not picked here.
-- * Objects orphaned by a deleted listing are still not removed, and still
--   cannot be removed from SQL by the migration role: an earlier change three
--   refusals stand, and nothing here sweeps anything. This file bounds what
--   can arrive; it reclaims nothing that already has.
-- * Nothing here reads the BYTES of an upload, unchanged since 014.
-- * The trigger counts; it does not reserve. Two uploads to a folder holding
--   23 are serialised and the second is refused, which is the point, but the
--   serialisation is per folder, so uploads to one listing queue behind each
--   other. At 24 objects a listing that is the cost.
--
-- Verification, to run after this migration.
--   select tgname, tgenabled from pg_trigger
--    where tgrelid='storage.objects'::regclass and not tgisinternal;
--                                           -- rabbitnest_image_ceiling, O
--   select pg_get_expr(polwithcheck,polrelid) from pg_policy
--    where polname='property_image_upload'; -- unchanged, 014's expression
--   As a landlord, through the Storage API with the anon key, into a folder
--   already holding 24 of its own images:
--     upload one more                       -- refused
