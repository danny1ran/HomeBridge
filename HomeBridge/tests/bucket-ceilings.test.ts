// 016_bucket_ceilings.sql: the property-images bucket carries a per-object size
// limit and a mime allow-list whether or not the bucket existed before 001 ran.
//
// WHAT THIS FILE IS DEFENDING, said plainly, because the round that wrote it
// began by proving its own brief wrong. 001 already sets both ceilings and the
// real stack enforces them: 6 MiB comes back 413 and text/plain comes back 415.
// The defect is not a missing limit. It is `on conflict(id) do nothing` on
// 001's INSERT. Click New bucket in the Supabase dashboard and the row exists
// with both columns NULL; 001 then inserts nothing, reports nothing, and the
// bucket has no size limit at all while every migration applies cleanly. The
// first test below is that scenario and it FAILS without 015.
//
// Neither number is this file's to choose. The last test reads 001's own INSERT
// and asserts 015 asserts exactly what 001 chose, so if the owner changes his
// mind in 001 and not in 015 the two stop agreeing and this fails rather than
// silently putting the old ceiling back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const MIGRATIONS = [
  "001_homebridge.sql",
  "002_integrity.sql",
  "003_coordinates.sql",
  "004_booking_snapshot.sql",
  "006_notifications.sql",
  "007_pin_required.sql",
  "008_contact_retention.sql",
  "009_contact_window.sql",
  "010_landlord_identity.sql",
  "011_account_log.sql",
  "012_safety_reports.sql",
  "013_pseudonymise.sql",
  "014_booking_messages.sql",
  "015_one_rule_one_place.sql",
];
const WITH_015 = [...MIGRATIONS, "016_bucket_ceilings.sql"];

const read = (file: string) =>
  readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");

const LIMIT = 5242880;
const MIMES = ["image/jpeg", "image/png", "image/webp"];

// `preExisting` is the whole point: true builds the database a dashboard-created
// bucket leaves behind, with the row present and both ceilings NULL.
const build = async (files: string[], preExisting: boolean) => {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth,storage to anon,authenticated,service_role;
 grant execute on function auth.uid() to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid default gen_random_uuid(),name text,bucket_id text); alter table storage.objects enable row level security;
 grant select,insert,delete on storage.objects to anon,authenticated;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;`);
  if (preExisting)
    await db.exec(`insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
     values('property-images','property-images',true,null,null);`);
  for (const file of files) await db.exec(await read(file));
  const { rows } = await db.query<{
    file_size_limit: number | null;
    allowed_mime_types: string[] | null;
  }>(
    `select file_size_limit, allowed_mime_types from storage.buckets where id='property-images'`,
  );
  await db.close();
  return rows[0];
};

test("a bucket that already existed when 001 ran has no ceilings at all, which is the defect", async () => {
  const before = await build(MIGRATIONS, true);
  assert.equal(
    before.file_size_limit,
    null,
    "001's on-conflict-do-nothing is the hole; if this is no longer null the premise of 015 has changed",
  );
  assert.equal(before.allowed_mime_types, null);
});

test("015 gives that same bucket both ceilings", async () => {
  const after = await build(WITH_015, true);
  assert.equal(after.file_size_limit, LIMIT);
  assert.deepEqual(after.allowed_mime_types, MIMES);
});

test("a bucket 001 created itself already has both, and 015 leaves it alone", async () => {
  const without = await build(MIGRATIONS, false);
  const with015 = await build(WITH_015, false);
  assert.equal(without.file_size_limit, LIMIT);
  assert.deepEqual(without.allowed_mime_types, MIMES);
  assert.deepEqual(
    with015,
    without,
    "015 must be a no-op on a bucket 001 built",
  );
});

test("015 is safe to run twice", async () => {
  const twice = await build([...WITH_015, "016_bucket_ceilings.sql"], true);
  assert.equal(twice.file_size_limit, LIMIT);
  assert.deepEqual(twice.allowed_mime_types, MIMES);
});

test("015 asserts the numbers 001 chose and invents neither", async () => {
  const one = await read("001_homebridge.sql");
  const fifteen = await read("016_bucket_ceilings.sql");
  const insert = one.match(
    /insert into storage\.buckets\([^)]*\) values\('property-images'[^;]*;/,
  );
  assert.ok(
    insert,
    "001 no longer inserts the property-images bucket the way 015 assumes",
  );
  assert.ok(
    insert[0].includes(String(LIMIT)),
    `001's bucket INSERT no longer carries ${LIMIT}; 015 would be putting back a limit the owner has changed`,
  );
  for (const mime of MIMES)
    assert.ok(
      insert[0].includes(mime),
      `001's bucket INSERT no longer allows ${mime}`,
    );
  // And 015 must not carry a size literal that 001 does not.
  const literals = [...fifteen.matchAll(/file_size_limit\s*=\s*(\d+)/g)].map(
    (m) => m[1],
  );
  assert.ok(literals.length > 0, "015 no longer sets file_size_limit");
  for (const literal of literals)
    assert.equal(
      literal,
      String(LIMIT),
      "015 sets a size limit 001 did not choose",
    );
});
