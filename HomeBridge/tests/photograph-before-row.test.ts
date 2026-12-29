// 017_photograph_before_row.sql: a photograph's file goes before its row.
//
// WHAT THESE TESTS ARE AND ARE NOT. They cannot fetch an object, and the thing
// that makes this defect matter is that the object answers 200 to a request
// carrying no credentials. That was measured against the running stack and the
// transcript is in make-it-work/orphans-evidence/. What these tests pin is the
// rule the measurement argued for, which is deterministic: while a file is in
// the bucket, its row does not go, by any path, the ON DELETE CASCADE from
// properties included. The cascade is the path 014 part D names and it is the
// reason the guard is a row trigger and not a check in one route.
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
  "005_notifications.sql",
  "006_pin_required.sql",
  "007_contact_retention.sql",
  "008_contact_window.sql",
  "009_landlord_identity.sql",
  "010_account_log.sql",
  "011_safety_reports.sql",
  "012_pseudonymise.sql",
  "013_booking_messages.sql",
  "014_one_rule_one_place.sql",
  "015_bucket_ceilings.sql",
  "016_image_ceiling_atomic.sql",
];
const WITH_017 = [...MIGRATIONS, "017_photograph_before_row.sql"];

const read = (file: string) =>
  readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");

const LANDLORD = "11111111-1111-1111-1111-111111111111";
const LISTING = "22222222-2222-2222-2222-222222222222";
const IMAGE = "33333333-3333-3333-3333-333333333333";
const PATH = `${LANDLORD}/${LISTING}/44444444-4444-4444-4444-444444444444.png`;

const build = async (files: string[]) => {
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
  for (const file of files) await db.exec(await read(file));
  return db;
};

// A landlord, a listing and one photograph whose file is in the bucket. The
// property_images row carries the storage_path, which is the field the guard
// reads; image_url is the one the product renders and is irrelevant here.
// 001 puts a trigger on auth.users that writes the profile row, so the profile
// is updated and not inserted: inserting it is a duplicate key.
const seed = async (db: PGlite, withObject: boolean) => {
  await db.exec(`insert into auth.users(id,email) values('${LANDLORD}','landlord@fictional.invalid');
 update public.profiles set full_name='Fictional Landlord', role='landlord' where id='${LANDLORD}';
 insert into public.properties(id,landlord_id,title,description,address,city,province,monthly_rent,room_type,bedrooms,bathrooms,available_from,status,latitude,longitude)
  values('${LISTING}','${LANDLORD}','Fictional room','A fictional listing, written only for this test.','1 Nowhere Lane','Hamilton','Ontario',900,'Private room',1,1,current_date+30,'unavailable',43.26,-79.92);
 insert into public.property_images(id,property_id,image_url,storage_path)
  values('${IMAGE}','${LISTING}','https://example.invalid/photo.png','${PATH}');`);
  if (withObject)
    await db.exec(
      `insert into storage.objects(name,bucket_id) values('${PATH}','property-images');`,
    );
};

const rows = async (db: PGlite) => {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.property_images where id='${IMAGE}'`,
  );
  return rows[0].n;
};

test("while the file is in the bucket, the row does not go", async () => {
  const db = await build(WITH_017);
  await seed(db, true);
  await assert.rejects(
    () => db.exec(`delete from public.property_images where id='${IMAGE}'`),
    /removes a photograph's file before its row/,
  );
  assert.equal(
    await rows(db),
    1,
    "the row must still be there to press Remove on",
  );
  await db.close();
});

test("the refusal names the object, because the only fix is to remove that file", async () => {
  const db = await build(WITH_017);
  await seed(db, true);
  const said = await db
    .exec(`delete from public.property_images where id='${IMAGE}'`)
    .then(
      () => "",
      (e: Error & { detail?: string }) => `${e.message} ${e.detail ?? ""}`,
    );
  assert.match(said, new RegExp(PATH.replace(/\./g, "\\.")));
  // The sentence a reader of the database gets has to say why, not only no.
  assert.match(said, /public and its URLs do not expire/);
  await db.close();
});

test("once the file is gone the row goes, so a second attempt is not refused forever", async () => {
  const db = await build(WITH_017);
  await seed(db, true);
  await db.exec(
    `delete from storage.objects where bucket_id='property-images' and name='${PATH}'`,
  );
  await db.exec(`delete from public.property_images where id='${IMAGE}'`);
  assert.equal(await rows(db), 0);
  await db.close();
});

test("a row with no storage_path is a row and nothing else", async () => {
  // Every property_images row the seed script writes points at an external demo
  // photograph and has no storage_path at all. There is nothing in the bucket
  // for the guard to protect and it must not invent one.
  const db = await build(WITH_017);
  await seed(db, false);
  await db.exec(
    `update public.property_images set storage_path=null where id='${IMAGE}'`,
  );
  await db.exec(`delete from public.property_images where id='${IMAGE}'`);
  assert.equal(await rows(db), 0);
  await db.close();
});

test("the cascade from properties is refused too, which is the whole reason this is a trigger", async () => {
  // 014 part D: "An object whose listing is deleted is not removed with it.
  // properties has ON DELETE CASCADE to property_images and nothing cascades
  // into storage." an earlier change reproduced that end to end: the row went with the
  // listing, the object stayed, and it still answered 200 image/png to a request
  // with no credentials. A check inside one API route could not have stopped it.
  const db = await build(WITH_017);
  await seed(db, true);
  await assert.rejects(
    () => db.exec(`delete from public.properties where id='${LISTING}'`),
    /removes a photograph's file before its row/,
  );
  const { rows: left } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.properties where id='${LISTING}'`,
  );
  assert.equal(left[0].n, 1);
  assert.equal(await rows(db), 1);
  await db.close();
});

test("without 017 the cascade orphans the file silently, which is the defect", async () => {
  const db = await build(MIGRATIONS);
  await seed(db, true);
  await db.exec(`delete from public.properties where id='${LISTING}'`);
  assert.equal(
    await rows(db),
    0,
    "if this is 1 then something else now blocks the cascade and 017's premise has changed",
  );
  const { rows: objects } = await db.query<{ n: number }>(
    `select count(*)::int as n from storage.objects where bucket_id='property-images' and name='${PATH}'`,
  );
  assert.equal(
    objects[0].n,
    1,
    "the object outliving its row is the state 017 exists to prevent",
  );
  await db.close();
});

test("the guard is security definer, because a count it cannot see is a lie", async () => {
  // 014's reason, restated: read as the caller, the existence check would be
  // filtered by 008's property_image_read policy, and a landlord whose own
  // object were hidden from him would be told the file was gone when it is not.
  const db = await build(WITH_017);
  const { rows } = await db.query<{ prosecdef: boolean }>(
    `select p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='rabbitnest_photograph_before_row'`,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].prosecdef, true);
  await db.close();
});

test("the trigger is on property_images, enabled, and fires before delete", async () => {
  const db = await build(WITH_017);
  const { rows } = await db.query<{
    tgname: string;
    tgenabled: string;
    tgtype: number;
  }>(`select tgname,tgenabled,tgtype from pg_trigger
      where tgrelid='public.property_images'::regclass and not tgisinternal`);
  const guard = rows.find(
    (t) => t.tgname === "rabbitnest_photograph_before_row",
  );
  assert.ok(guard, "the trigger is the whole file");
  assert.equal(guard.tgenabled, "O");
  // tgtype bit 0 is BEFORE-vs-AFTER inverted (1 = BEFORE), bit 1 is row-level,
  // bit 3 is DELETE. AFTER would run once the row had already gone.
  assert.equal(
    guard.tgtype & 1,
    1,
    "BEFORE: after the row has gone there is nothing to protect",
  );
  assert.equal(guard.tgtype & 2, 2, "FOR EACH ROW: the path is per row");
  assert.equal(guard.tgtype & 8, 8, "ON DELETE");
  await db.close();
});

test("017 re-applies without complaint", async () => {
  const db = await build([...WITH_017, "017_photograph_before_row.sql"]);
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_trigger
      where tgrelid='public.property_images'::regclass and not tgisinternal
       and tgname='rabbitnest_photograph_before_row'`,
  );
  assert.equal(
    rows[0].n,
    1,
    "drop trigger if exists, then create: exactly one",
  );
  await db.close();
});

test("017 changes nothing in 014, 015 or 016", async () => {
  // The ceiling, the bucket limits and 016's trigger are load-bearing and this
  // file is not allowed to drift them.
  const sql = await read("017_photograph_before_row.sql");
  for (const forbidden of [
    "listing_image_writable",
    "rabbitnest_image_ceiling",
    "storage.buckets",
    "property_image_upload",
  ])
    assert.equal(
      sql.includes(`create or replace function public.${forbidden}`) ||
        sql.includes(`alter table ${forbidden}`) ||
        sql.includes(`update ${forbidden}`) ||
        sql.includes(`create policy ${forbidden}`) ||
        sql.includes(`drop policy if exists ${forbidden}`),
      false,
      `017 must not redefine ${forbidden}`,
    );
  // And it may not say any of the five words of a deletion that did not happen.
  assert.equal(/\u2014/.test(sql), false, "no em dashes");
});
