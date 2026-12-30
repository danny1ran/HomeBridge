-- Run once, after 019_withdrawn_public.sql, in the Supabase SQL editor.
--
-- THE PHOTOGRAPH THAT STAYS SERVED AFTER THE ROOM IS GONE.
--
-- 018 established the rule that a photograph's file goes before its row, and
-- its own head says the sentence this file exists to finish: "nothing in this
-- product deletes anything, so a photograph of the inside of somebody's home
-- stays readable at a public URL for as long as the project exists, and the
-- only person who can take it down is the landlord who put it up".
--
-- WHAT WAS MEASURED, in process, on fictional data, against every migration in
-- this directory loaded into a clean database. The transcript is in
-- tests/storage-sweep.test.ts part B and the figures are its own:
--
--   * A landlord withdraws his account with pseudonymise_my_account(). His
--     profile row is overwritten, his listings and their photograph rows are
--     untouched by design, and every file he ever uploaded is still in the
--     bucket. Measured: 3 of 3 objects left behind.
--   * He archives a listing instead. The listing leaves search, its
--     photograph rows stay, and its files stay. Measured: 2 of 2 left behind.
--   * A listing with no history is hard deleted. The photograph rows go by
--     cascade, or rather they do not: 018's trigger refuses the delete while
--     the files are there, which is correct and is why a cascade can no longer
--     orphan anything. Measured: the delete is REFUSED, 0 rows removed.
--   * An object written straight to the bucket with the anon key and no row
--     ever created for it is invisible to every control in the product.
--     Measured: 1 object attached to nothing.
--
-- So there are two kinds of object with nothing behind them, and they need
-- saying apart because only one of them is new:
--
--   KIND 1, the object whose row was never written. server/src/app.ts says so
--     itself above the byte sniff: an uploader with the anon key may write to
--     the bucket and never call /api/properties/:id/images. This is the shape
--     of the 1,377 objects with no row that the owner is already carrying.
--   KIND 2, the object whose row is still there and whose listing is not. The
--     row keeps the public URL, the reader cannot see the row, and the file
--     answers to anyone holding the address. This is the new one, and it is
--     the one a person means when she says she took her room down.
--
--
-- WHY THERE IS NO DELETE IN THIS FILE, AND WHY THERE IS NO pg_cron LINE.
--
-- 014 could not run its own sweep and handed over the exact cron statement for
-- it. The honest answer here is harder and it is the whole reason this file is
-- an inventory and not a fix: NO SQL IN THIS PROJECT CAN REMOVE AN OBJECT.
-- 018's head carries the three refusals, measured against a real Supabase and
-- not reasoned:
--
--   delete from storage.objects ...
--     -> ERROR: Direct deletion from storage tables is not allowed.
--   alter table storage.objects disable trigger protect_objects_delete
--     -> ERROR: must be owner of table objects
--   set role supabase_storage_admin
--     -> ERROR: permission denied to set role "supabase_storage_admin"
--
-- And if the first of those succeeded it would make the defect worse, not
-- better. Supabase keeps the bytes in object storage and the row in this
-- table; removing the row removes the product's only record of a file that is
-- still being served. That is kind 1 above, manufactured deliberately. A cron
-- statement in the shape of 014's would therefore be a statement that either
-- fails every night or quietly converts kind 2 into kind 1, and offering it
-- would be worse than offering nothing.
--
-- The bytes go through the Storage API, which needs a token. A sweep on a
-- schedule needs one that belongs to nobody, which is a service-role key, and
-- this repository has none and should not be given one: 018 part D says the
-- same thing about the orphans already there. So the removal this product can
-- actually do runs inside a request the person makes herself, under her own
-- token, which is server/src/app.ts's withdraw route and the Remove button.
-- This file is what that route asks, and what the owner can run by hand.


-- =============================================================================
-- A. What the caller's own withdrawal would leave behind.
-- =============================================================================
-- Called by POST /api/profile/withdraw before it pseudonymises, so the route
-- can remove those files through the Storage API under the person's own token
-- and then let 018's trigger pass. It answers about the caller and nobody
-- else: auth.uid() is the whole of its authorization, as 013's function is.
--
-- SECURITY DEFINER for 018's reason restated: read as the caller this would be
-- filtered by the policies on property_images and properties, which today give
-- the same answer, and depending on that is depending on a second rule staying
-- in step with this one. It returns no name, no email and no address.
--
-- status <> 'active' is the whole of the test, and the next paragraph is why
-- it is not wider. A withdrawal does not take a landlord's listings off
-- RabbitNest: 013 part D says so, /privacy says so, and an active listing
-- whose photographs vanished would be a live advertisement for a room nobody
-- can see. So the files that go are the files of the listings he has already
-- taken off the site, and the ones that stay are named to him in the answer.
--
-- Applied as one transaction. A run that fails partway must leave the database
-- as it found it rather than half changed, because the next run then meets a
-- database that is neither the old one nor the new one. The lock wait is
-- bounded rather than open ended.
begin;
set local lock_timeout='5s';

create or replace function public.my_photographs_off_the_site()
 returns table(image_id uuid, property_id uuid, storage_path text, listing_status text)
 language sql stable security definer set search_path = '' as $$
 select i.id, p.id, i.storage_path, p.status
  from public.property_images i
  join public.properties p on p.id = i.property_id
  where auth.uid() is not null
   and p.landlord_id = auth.uid()
   and i.storage_path is not null
   and p.status <> 'active'
  order by p.id, i.id
$$;
-- 007 part A's rule, applied again: revoke from PUBLIC does not remove the
-- direct grant Supabase's default privileges hand to anon, so each role is
-- named. With no token auth.uid() is null and the function answers nothing,
-- but a function anon may execute is a function anon may probe.
do $$
declare grantee text;
begin
 execute 'revoke all on function public.my_photographs_off_the_site() from public';
 foreach grantee in array array['anon','authenticated','service_role'] loop
  if exists (select 1 from pg_roles where rolname = grantee) then
   execute format('revoke all on function public.my_photographs_off_the_site() from %I', grantee);
  end if;
 end loop;
end $$;
grant execute on function public.my_photographs_off_the_site() to authenticated;
commit;


-- =============================================================================
-- B. The inventory, for whoever runs this site. Granted to nobody.
-- =============================================================================
-- Both kinds, in one answer, with the kind named on every row, so that the
-- list can be worked through in the dashboard by hand. It removes nothing and
-- is safe to run at any time.
--
-- Not granted to anon, to authenticated or to service_role. It reads every
-- landlord's paths and so belongs to the SQL editor and to nothing else. A
-- path carries a landlord's user id and a listing id and no name, but it is
-- still the directory listing 009's select policy exists to keep shut, and a
-- function is not a hole worth making in it.
begin;
set local lock_timeout='5s';

create or replace function public.photographs_awaiting_removal()
 returns table(storage_path text, kind text, listing_status text)
 language sql stable set search_path = '' as $$
 select o.name,
   case when i.id is null then 'no row was ever written'
    else 'the listing is not on the site' end,
   p.status
  from storage.objects o
  left join public.property_images i on i.storage_path = o.name
  left join public.properties p on p.id = i.property_id
  where o.bucket_id = 'property-images'
   and (i.id is null or p.status <> 'active')
  order by o.name
$$;
do $$
declare grantee text;
begin
 execute 'revoke all on function public.photographs_awaiting_removal() from public';
 foreach grantee in array array['anon','authenticated','service_role'] loop
  if exists (select 1 from pg_roles where rolname = grantee) then
   execute format('revoke all on function public.photographs_awaiting_removal() from %I', grantee);
  end if;
 end loop;
end $$;
commit;


-- =============================================================================
-- C. FOR WHOEVER RUNS THIS SITE. The step no migration can take.
-- =============================================================================
-- 1. THE LIST. In the SQL editor:
--      select * from public.photographs_awaiting_removal();
--    Each row is a file in property-images that no reader can reach through a
--    listing. The kind column says which of the two it is. Nothing is removed.
--
-- 2. REMOVING THEM. Storage -> property-images -> the folder named with the
--    landlord's user id -> the folder named with the listing id -> select the
--    files -> Delete. That is the only route this repository can honestly
--    offer, for the reason in the head: the bytes go through the Storage API
--    and this project holds no key that may call it without a person.
--
--    A service-role key would let a script do it in a loop, and 018 part D
--    already says this repository should not be given one for this. If you
--    decide otherwise, the shape is the same list above, read once, and then
--    one storage.remove() per hundred paths, with the ROW deleted only after
--    the file is gone, because 018's trigger will refuse it the other way
--    round and is right to.
--
-- 3. WHAT THE PRODUCT NOW DOES BY ITSELF, which is less than the above and is
--    stated so nobody reads this file as a fix. When a person withdraws their
--    account, the withdraw route reads part A's list, removes those files
--    under that person's own token, deletes the rows behind them, and tells
--    her how many went and how many stayed. It touches no listing that is
--    still on the site and nothing belonging to anybody else. It does not
--    reach one byte that was already orphaned before she pressed it.
--
-- 4. WHAT IS STILL OPEN, and it is the larger half. A landlord who archives a
--    listing and never withdraws his account leaves its photographs served
--    forever. The product tells him so on /privacy from this round, and the
--    Remove button is his. Closing it needs either a retention window with a
--    runner that has a key, or removal at the moment of archiving, and the
--    second destroys the photographs of a landlord who archives a listing for
--    the winter and republishes it in the spring, which the status dropdown in
--    client/src/landlord-pages.tsx lets him do in one click. Neither is a
--    decision a migration should take on your behalf.


-- =============================================================================
-- D. What this migration deliberately does not do.
-- =============================================================================
-- * It deletes nothing, in the public schema or in storage. See the head.
-- * It adds no table, no column, no policy, no grant to anon or authenticated
--   beyond part A's one execute, and no trigger.
-- * It does not touch 013's pseudonymise_my_account(). The withdrawal still
--   overwrites two columns of one row and still keeps every listing, and the
--   files are removed by the route around it rather than by the function,
--   because the function cannot reach the Storage API and the route can.
-- * It writes nothing to public.account_events and adds no kind to it. A row
--   saying how many files went would be a new fact about a person's property
--   in a log 010 keeps free of them.
-- * It does not widen 009's select policy on storage.objects. Part B reads
--   that table as the owner at the SQL prompt and nowhere else.
--
-- Verification, to run after this migration.
--   select proname, prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
--    where n.nspname='public' and proname in
--     ('my_photographs_off_the_site','photographs_awaiting_removal');
--                                -- my_photographs_off_the_site  t
--                                -- photographs_awaiting_removal f
--   select has_function_privilege('anon','public.photographs_awaiting_removal()','execute');
--                                -- f
