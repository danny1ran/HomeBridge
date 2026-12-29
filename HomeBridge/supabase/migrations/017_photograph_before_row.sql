-- Run once, after 016_image_ceiling_atomic.sql, in the Supabase SQL editor.
--
-- A PHOTOGRAPH'S FILE GOES BEFORE ITS ROW, AS A RULE OF THE DATABASE.
--
-- 014 part D records one sentence: "An object whose listing is deleted is not
-- removed with it. properties has ON DELETE CASCADE to property_images and
-- nothing cascades into storage." Round an earlier change measured what that sentence
-- means for the person in the photographs, end to end, on a local stack with
-- fictional data, and the measurement is why this file is shaped the way it is.
--
-- WHAT WAS MEASURED, and every line of it against the running stack.
--
--   * A fictional landlord created a listing and three photographs. Each
--     object answered a request carrying NO credentials of any kind with
--     200 image/png. The bucket is public and its URLs do not expire.
--   * He cannot delete the listing. There is no DELETE route for properties
--     (404 Endpoint not found) and PostgREST answers "permission denied for
--     table properties", because 001 grants insert, select and update and no
--     delete. 002 part 3 says so in a comment and it is still true.
--   * Archiving the listing, which is the only removal the product offers,
--     changed nothing: three rows, three objects, three 200s.
--   * Withdrawing the account changed nothing either: three rows, three
--     objects, three 200s, and pseudonymise_my_account() itself answers
--     properties_kept. It is not a deletion and 012 never said it was.
--   * The withdrawn account then signed in again with the SAME email and
--     password, kept role 'landlord', and kept a listing still status='active'.
--   * Deleting the listing as postgres was REFUSED: account_events_property_id
--     _fkey has no ON DELETE action, and archiving had written a listing_retired
--     row. Four of the seven foreign keys that reference properties have no
--     action (viewing_slots, bookings, notifications, account_events,
--     safety_reports: five), so a listing that has ever been archived, viewed,
--     saved a notice or been reported cannot be hard deleted at all.
--   * On a listing that had none of those, the delete succeeded, the
--     property_images row went with it by cascade, the object stayed, and the
--     object still answered 200 image/png to a request with no credentials.
--     That is 014 part D, reproduced exactly, in the one corner it is
--     reachable from.
--   * At that point DELETE /api/images/:id answered 400, because the row it
--     selects is gone. The product had no control left that could remove the
--     file. The landlord's own signed-in client could still remove it by path,
--     because storage's property_image_remove policy tests only that the
--     path's first folder is auth.uid() and says nothing about any listing.
--
-- SO THE DEFECT IS NOT THE ORPHAN. The orphan is real and narrow. What the
-- measurement found is the larger shape around it: nothing in this product
-- deletes anything, so a photograph of the inside of somebody's home stays
-- readable at a public URL for as long as the project exists, and the only
-- person who can take it down is the landlord who put it up, who can do so
-- through the product only while its row is still there.
--
-- THEREFORE THE ROW IS THE THING WORTH PROTECTING. While a property_images row
-- exists, the landlord has a Remove button and the file is reachable. Once the
-- row goes without the file, nobody has anything. So this file refuses to let
-- the row go first.
--
-- WHAT THIS CLOSES, AND WHAT IT PLAINLY DOES NOT.
--   CLOSES: the one state a landlord can reach today in which a photograph is
--   off his listing, still public, and beyond every control the product has.
--   Round an earlier change made that state loud (502 instead of 204); this file makes it
--   not happen. It also makes a cascade from properties refuse rather than
--   orphan, which is the brief's second option arriving as a consequence of the
--   first rather than as a second mechanism.
--   DOES NOT: reclaim one byte that is already orphaned. an earlier change three
--   refusals stand and were re-measured this round, unchanged:
--     delete from storage.objects ...
--       -> ERROR: Direct deletion from storage tables is not allowed.
--     alter table storage.objects disable trigger protect_objects_delete
--       -> ERROR: must be owner of table objects
--     set role supabase_storage_admin
--       -> ERROR: permission denied to set role "supabase_storage_admin"
--   Nothing in SQL can remove an object. Part D is the owner's step for the
--   bytes that are already there.


-- =============================================================================
-- A. THE GUARD.
-- =============================================================================
-- SECURITY DEFINER for 014's reason, restated because it is the reason and not
-- a habit: read as the caller, the count would be filtered by 008's
-- property_image_read policy, which today covers exactly this folder and so
-- would give the same answer, and relying on that is relying on a second rule
-- staying in step with this one. A landlord whose own object were hidden from
-- him would otherwise be told the file was gone when it was not, which is the
-- exact lie this file exists to stop.
--
-- It tells the caller only about the caller: whether the file behind their own
-- row is still in the bucket.
--
-- A row with no storage_path is a row and nothing else. Every property_images
-- row the seed script writes points at an external demo photograph and has no
-- storage_path at all, and there is nothing in the bucket for this to guard.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is bounded
-- rather than open ended.
begin;
set local lock_timeout='5s';

create or replace function public.rabbitnest_photograph_before_row() returns trigger
 language plpgsql security definer set search_path = '' as $fn$
begin
 if old.storage_path is null then return old; end if;
 if exists(select 1 from storage.objects o
  where o.bucket_id='property-images' and o.name=old.storage_path) then
  raise exception 'RabbitNest removes a photograph''s file before its row'
   using errcode='raise_exception',
    detail=format('property_images %s still points at property-images/%s. The bucket is public and its URLs do not expire, so deleting this row would leave the photograph readable by anyone holding its address and remove the only control that can take it down. Remove the file first.', old.id, old.storage_path);
 end if;
 return old;
end; $fn$;
-- Granted by name rather than left to default privileges, which 007 removed.
-- A trigger function is called by the trigger and not by a client, but a
-- function a role may execute is a function a role may probe.
revoke execute on function public.rabbitnest_photograph_before_row() from public;
revoke execute on function public.rabbitnest_photograph_before_row() from anon;
grant execute on function public.rabbitnest_photograph_before_row() to authenticated;

-- BEFORE DELETE, which fires inside whatever transaction deletes the row,
-- including a delete driven by the ON DELETE CASCADE from properties. That is
-- the whole point: the cascade is the path 014 part D describes, and a row
-- trigger is the only thing in this database that stands in front of it.
--
-- No DO block here, unlike 014 part C and 016. Those add triggers and policies
-- to storage.objects, which the migration role does not own; this one is on
-- public.property_images, which it does, so a failure would be a real failure
-- and should abort the migration rather than be swallowed into a notice.
drop trigger if exists rabbitnest_photograph_before_row on public.property_images;
create trigger rabbitnest_photograph_before_row before delete on public.property_images
 for each row execute function public.rabbitnest_photograph_before_row();
commit;


-- =============================================================================
-- B. WHAT THE SERVER DOES WITH IT.
-- =============================================================================
-- DELETE /api/images/:id removes the file and then the row, which is the
-- reverse of the order it used until this round, and the reversal is what makes
-- the trigger above something a landlord never meets. Its own comment carries
-- the measurement. If the bucket refuses, nothing moves: the row stays, the
-- photograph stays on the listing, and the landlord is told both and can press
-- Remove again. That is worse to look at and better for the person in the
-- photograph, and this file will not pretend the trade is free.
--
-- The one case the route must not get wrong, and it is measured rather than
-- reasoned: a real Supabase answers remove() with { data: [], error: null }
-- BOTH when row-level security hid the object and when the path is not there
-- any more. The second is what a retry after a refusal looks like, and a retry
-- must not be refused forever. list(folder, { search: file }) separates them,
-- measured on the local stack: one entry while the object is there, none after.


-- =============================================================================
-- C. WHAT THIS COSTS, SAID BEFORE SOMEBODY FINDS IT.
-- =============================================================================
-- * A listing whose photographs are still in the bucket cannot be hard deleted,
--   by anyone, including the owner at the SQL prompt. The delete is refused with
--   the DETAIL above, naming the object. Today five of the seven foreign keys
--   that reference properties already refuse it for any listing that has ever
--   been archived, viewed, saved or reported, so for nearly every real listing
--   this changes nothing; for a new listing with photographs and no history, it
--   turns one statement into two steps.
-- * A row whose file was removed by some other route, the dashboard included,
--   deletes normally. The guard asks whether the file is there, not whether
--   this product removed it.
-- * The order is now the opposite of the one tests/photo-removal.test.ts pinned
--   with a comment calling it deliberate. It was deliberate, on the reasoning
--   that a file left behind "costs some storage and nothing else". That
--   reasoning was wrong and this round measured why, so the test changed with
--   the code and says what changed its mind.
-- * Nothing here touches 014, 015 or 016. The 24-image ceiling, the bucket's
--   size and mime limits and 016's trigger are all unchanged, byte for byte.


-- =============================================================================
-- D. FOR WHOEVER RUNS THIS SITE. The steps no migration can take.
-- =============================================================================
-- 1. THE BYTES THAT ARE ALREADY ORPHANED. No SQL in this repository can remove
--    a storage object; the three refusals at the top of this file are why. To
--    clear the ones already in property-images, in the Supabase dashboard:
--      Storage -> property-images -> open the folder named with the landlord's
--      user id -> open the folder named with the listing id -> select the files
--      -> Delete.
--    The folders that correspond to no row are found with:
--      select o.name from storage.objects o
--       where o.bucket_id='property-images'
--        and not exists(select 1 from public.property_images i
--         where i.storage_path=o.name)
--       order by o.name;
--    That query is safe to run and removes nothing. It is the list to work
--    through by hand. A service-role key would let a script do it, and this
--    repository has none and should not be given one for this.
--
-- 2. WITHDRAWING AN ACCOUNT IS NOT DELETING IT, and the measurement above is
--    blunt about what that means: the same email and password signed in again
--    afterwards, kept the landlord role, and kept an active listing with
--    photographs on it. 012 never claimed otherwise and 008 part D says an
--    account cannot be deleted from the public schema at all. Whether a person
--    who leaves should be able to come back under the same credentials, and
--    whether their listings should be retired when they go, are decisions for
--    you and not for a migration.
--
-- 3. A LISTING STILL CANNOT BE DELETED, only archived, and the measurement adds
--    a reason to leave it that way: five foreign keys refuse a hard delete for
--    any listing with history, and the one state that permits it is the state
--    that orphans photographs. If you ever want a real delete, it needs ON
--    DELETE actions chosen one by one for viewing_slots, bookings,
--    notifications, account_events and safety_reports, which is a decision
--    about destroying appointment history and an audit log and is yours.
--
-- Verification, to run after this migration.
--   select tgname, tgenabled from pg_trigger
--    where tgrelid='public.property_images'::regclass and not tgisinternal;
--                                -- rabbitnest_photograph_before_row, O
--   select prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
--    where n.nspname='public' and p.proname='rabbitnest_photograph_before_row';
--                                -- t
