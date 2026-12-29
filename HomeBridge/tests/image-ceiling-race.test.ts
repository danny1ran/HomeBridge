// 017_image_ceiling_atomic.sql: 014's 24-object ceiling, made enforceable.
//
// WHAT THESE TESTS ARE AND ARE NOT. They cannot reproduce the race: PGlite is
// one connection and the defect needs two. The race was measured against the
// real stack and the numbers are in make-it-work/race-evidence/. What these
// tests pin is the thing the measurement explained, which is testable
// deterministically and is the actual root cause: storage-api writes the object
// as the OWNER of storage.objects, and that role is not subject to the table's
// row-level security, so 014's WITH CHECK is never consulted on the write that
// counts. An insert that does not go through the policy is exactly what PGlite
// does by default, so the first two tests are the defect and its closure.
//
// The volatility test is not decoration. A lock taken in the same statement as
// the count, or taken inside a STABLE function, is blind to rows committed
// while it waited; both were measured. Marking this trigger function STABLE
// would put the defect back without changing a line of its logic, so the
// catalog is asked what it is.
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
  "016_bucket_ceilings.sql",
];
const WITH_016 = [...MIGRATIONS, "017_image_ceiling_atomic.sql"];

const read = (file: string) =>
  readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");

const CEILING = 24;
const LANDLORD = "11111111-1111-1111-1111-111111111111";
const LISTING = "22222222-2222-2222-2222-222222222222";
const FOLDER = `${LANDLORD}/${LISTING}`;
const image = (n: number) =>
  `${FOLDER}/${String(n).padStart(8, "0")}-3333-3333-3333-333333333333.png`;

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

// Fills the folder to `n` objects the way the real write does: as the owner of
// storage.objects, with row-level security inapplicable and 014's policy
// therefore never consulted.
const fill = async (db: PGlite, n: number) => {
  for (let i = 0; i < n; i++)
    await db.query(
      `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
      [image(i)],
    );
};

const count = async (db: PGlite) => {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from storage.objects where bucket_id='property-images' and name like $1`,
    [`${FOLDER}/%`],
  );
  return rows[0].n;
};

test("without 016, the write that actually happens never meets 014's ceiling", async () => {
  const db = await build(MIGRATIONS);
  await fill(db, CEILING + 6);
  assert.equal(
    await count(db),
    CEILING + 6,
    "if this is capped at 24 then a write that bypasses row-level security is being stopped by something, and 016's premise has changed",
  );
  await db.close();
});

test("with 016, the twenty-fifth is refused on the same write path", async () => {
  const db = await build(WITH_016);
  await fill(db, CEILING);
  assert.equal(await count(db), CEILING);
  await assert.rejects(
    () =>
      db.query(
        `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
        [image(CEILING)],
      ),
    /row-level security policy/,
    "the 25th object must be refused by the trigger",
  );
  assert.equal(await count(db), CEILING, "and nothing may have landed");
  await db.close();
});

test("016 refuses the twenty-fifth and no earlier upload", async () => {
  const db = await build(WITH_016);
  await fill(db, CEILING - 1);
  await db.query(
    `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
    [image(CEILING - 1)],
  );
  assert.equal(await count(db), CEILING, "the 24th must still be accepted");
  await db.close();
});

test("016's trigger function is volatile, because a stable one is blind", async () => {
  const db = await build(WITH_016);
  const { rows } = await db.query<{ provolatile: string }>(
    `select provolatile from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='rabbitnest_image_ceiling'`,
  );
  assert.equal(rows.length, 1, "016's trigger function is missing");
  assert.equal(
    rows[0].provolatile,
    "v",
    "a STABLE trigger function reuses the caller's snapshot and cannot see a row committed while it waited for the lock; that was measured and it is the defect",
  );
  await db.close();
});

test("016 takes the lock in a statement of its own, before the count", async () => {
  const sixteen = await read("017_image_ceiling_atomic.sql");
  const body = sixteen.slice(sixteen.indexOf("returns trigger"));
  const lock = body.indexOf("pg_advisory_xact_lock");
  const counted = body.indexOf("select count(*) into v_count");
  assert.ok(lock > 0, "016 no longer takes a per-folder lock");
  assert.ok(counted > lock, "the count must come after the lock, not with it");
  assert.ok(
    /perform pg_advisory_xact_lock\([^;]*\);/.test(body),
    "the lock must be its own statement; in the same statement as the count it is taken after the snapshot is fixed, which was measured and does not hold",
  );
});

test("016 ignores other buckets and anything that is not a listing image", async () => {
  const db = await build(WITH_016);
  await fill(db, CEILING);
  await db.exec(
    `insert into storage.buckets(id,name,public) values('other','other',false);`,
  );
  await db.query(
    `insert into storage.objects(name,bucket_id) values($1,'other')`,
    [image(CEILING)],
  );
  // A path 014's policy refuses for some other reason must fall through to the
  // policy rather than be pre-empted here with the wrong reason.
  await db.query(
    `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
    [`${FOLDER}/notes.txt`],
  );
  assert.equal(
    await count(db),
    CEILING + 1,
    "notes.txt is the policy's to refuse, not the trigger's",
  );
  await db.close();
});

test("016 is safe to run twice", async () => {
  const db = await build([...WITH_016, "017_image_ceiling_atomic.sql"]);
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_trigger
      where tgrelid='storage.objects'::regclass and not tgisinternal
       and tgname='rabbitnest_image_ceiling'`,
  );
  assert.equal(rows[0].n, 1, "running 016 twice must leave one trigger");
  await db.close();
});

test("016 counts to the number 014 chose and invents none of its own", async () => {
  const fourteen = await read("015_one_rule_one_place.sql");
  const sixteen = await read("017_image_ceiling_atomic.sql");
  assert.ok(
    fourteen.includes("< 24"),
    "014 no longer caps a listing folder at 24; 016 would be enforcing a number the owner has changed",
  );
  const body = sixteen.slice(
    sixteen.indexOf("returns trigger"),
    sixteen.indexOf("-- In a block"),
  );
  const literals = [...body.matchAll(/v_count\s*>=\s*(\d+)/g)].map((m) => m[1]);
  assert.deepEqual(
    literals,
    [String(CEILING)],
    "016 must compare the count with 24 once and with nothing else",
  );
});

test("016 does not rewrite 014's function or its policy", async () => {
  const sixteen = await read("017_image_ceiling_atomic.sql");
  const statements = sixteen
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
  assert.ok(
    !/create or replace function public\.listing_image_writable/.test(
      statements,
    ),
    "016 must not replace 014's function; the round that tried that measured it still breaching",
  );
  assert.ok(
    !/(create|alter|drop) policy[\s\S]*property_image_upload/.test(statements),
    "016 must leave 014's upload policy exactly as it stands",
  );
});
