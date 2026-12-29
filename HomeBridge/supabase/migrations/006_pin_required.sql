-- Run once, after 005_notifications.sql, in the Supabase SQL editor.
--
-- The map draws a listing only when it has both coordinates, so a listing that
-- is advertised as active without a pin is invisible on the surface the site
-- leads with. 003 made both columns nullable, deliberately, so that nothing had
-- to be backfilled. That is why the map can be empty while the table is not.
--
-- This adds the rule the product needs and that the form now states: a listing
-- may be active only with a pin. Unavailable and archived listings are left
-- alone, because they are not shown to anyone.

-- NOT VALID on purpose. It stops every insert and every update from this moment
-- on, but it does not reject the rows that are already stored, which cannot be
-- repaired by a migration: there is no geocoder in this product, and an address
-- is free text, so nothing in the database can work out where an old listing is.
-- An existing pinless listing stays readable, and the first edit that keeps it
-- active has to carry the pin. Setting it to unavailable or archived still works.
--
-- Applied as one transaction, and guarded rather than dropped and re-added. The
-- comment at the end of this file tells whoever runs the site to VALIDATE this
-- constraint once the listings are repaired. A re-run that dropped and re-added
-- it would quietly put a validated constraint back to NOT VALID, so a second run
-- checks for the constraint by name and leaves an existing one exactly as it is.
begin;
set local lock_timeout='5s';
do $$
begin
 if not exists (
  select 1 from pg_constraint
   where conname = 'properties_active_needs_pin'
    and conrelid = 'public.properties'::regclass
 ) then
  alter table public.properties
   add constraint properties_active_needs_pin
   check (status <> 'active' or (latitude is not null and longitude is not null))
   not valid;
 end if;
end $$;
commit;

-- The listings that are active today with no pin, which is what a landlord has
-- to fix one at a time. Run it before and after telling them:
--
--   select p.id, p.title, p.city, p.address, pr.email
--    from public.properties p join public.profiles pr on pr.id = p.landlord_id
--    where p.status = 'active' and p.latitude is null;
--
-- Once that query returns nothing, the constraint can be made total:
--
--   alter table public.properties validate constraint properties_active_needs_pin;
