-- Run once, after 002_integrity.sql, in the Supabase SQL editor.
-- Adds the two columns the map needs. Nothing else: no PostGIS, no geometry
-- type, no postal code or neighbourhood.

-- Both nullable, so every existing listing stays valid and nothing has to be
-- backfilled. A listing without a pin simply does not appear on the map, which
-- is the behaviour the map already has for the demo records.
alter table public.properties
 add column latitude double precision,
 add column longitude double precision;

-- Ranges, and both together or neither. A single coordinate is not a location,
-- and the map filter would silently drop it, so the database rejects it here
-- where the landlord can be told why.
alter table public.properties add constraint properties_latitude_range
 check (latitude is null or latitude between -90 and 90);
alter table public.properties add constraint properties_longitude_range
 check (longitude is null or longitude between -180 and 180);
alter table public.properties add constraint properties_location_pair
 check ((latitude is null) = (longitude is null));

-- The map fetches active listings and plots the ones that have a pin.
create index properties_located on public.properties(status)
 where latitude is not null and longitude is not null;
