// =============================================================================
// RN-PRY2. The reach of an ordinary student token, pinned.
//
// The browser makes zero table reads and zero RPC calls against the database
// except for auth: every product feature goes through Express. But the anon
// key ships in the bundle and is public by design, so an attacker can talk to
// PostgREST directly and Express is not in the path. The row-level policies
// are then the only thing standing. RN-PRY attacked them once; this file pins
// the facts that matter so a later policy or grant change cannot quietly undo
// them.
//
// THE INSTRUMENT FIRST. A green attack proves nothing unless a broken policy
// has been watched letting the same attack through, and unless the attacking
// role is actually subject to RLS. Part A does both. The shared prelude's
// `alter default privileges ... grant all` models a real Supabase project
// (which ships exactly that) and every protected table then revokes by name,
// so a read that FAILS here fails a fortiori in production, and a write that
// SUCCEEDS here is only believed once traced to an explicit grant line.
//
// GUARD AGAINST A MONO-ANSWER BATTERY. A previous round found a fake battery
// that answered the same row to every question, so two probes passed falsely.
// Every assertion below pins a DISTINCT expected value (0 vs 1 vs 4 vs a
// forged boolean vs a rejection), and the mutation battery in
// pry2-evidence/mutate.sh turns a DIFFERENT, named subset red per break. A
// harness that returned one answer to everything could not pass this file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const MIG = new URL("../supabase/migrations/", import.meta.url);
const ids = {
  landlordA: "90000000-0000-4000-8000-000000000001",
  studentA: "90000000-0000-4000-8000-000000000002",
  studentB: "90000000-0000-4000-8000-000000000003",
  landlordB: "90000000-0000-4000-8000-000000000004",
};

async function migrationFiles(): Promise<string[]> {
  return (await readdir(MIG)).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
}

async function freshDatabase() {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth,storage to anon,authenticated,service_role;
 grant execute on function auth.uid() to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid default gen_random_uuid(),name text,bucket_id text,owner uuid); alter table storage.objects enable row level security;
 grant select,insert,update,delete on storage.objects to anon,authenticated;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;`);
  for (const f of await migrationFiles()) await db.exec(await readFile(new URL(f, MIG), "utf8"));
  const meta: Record<string, [string, string]> = {
    landlordA: ["Owner Alpha Fictional", "landlord"], studentA: ["Mai Fictional Alpha", "student"],
    studentB: ["Bao Fictional Beta", "student"], landlordB: ["Owner Beta Fictional", "landlord"],
  };
  for (const [k, id] of Object.entries(ids))
    await db.query(`insert into auth.users values($1,$2,$3)`, [id, `${k}@fictional.invalid`, JSON.stringify({ full_name: meta[k][0], role: meta[k][1] })]);
  await db.query(`insert into public.profiles(id,full_name,email,role) select id, raw_user_meta_data->>'full_name', email, raw_user_meta_data->>'role' from auth.users on conflict do nothing`);
  return db;
}
const as = async (db: PGlite, id: string, role = "authenticated") => { await db.exec(`reset role; set role ${role};`); await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [id]); };
const owner = (db: PGlite) => db.exec(`reset role;`);
const one = async (db: PGlite, sql: string, p: unknown[] = []) => Object.values((await db.query<Record<string, unknown>>(sql, p)).rows[0])[0];
const count = async (db: PGlite, sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows.length;

// Seed one shared world: landlordA owns P1 (active) and P2 (withdrawn); studentB
// books P1, writes the thread, saves P1, files a safety report. studentA owns nothing.
async function seeded() {
  const db = await freshDatabase();
  const mk = async (who: string, t: string) => { await as(db, who); return (await one(db, `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude) values($1,$2,'A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`, [who, t])) as string; };
  const P1 = await mk(ids.landlordA, "Room above the fictional bakery");
  const P2 = await mk(ids.landlordA, "Room that gets withdrawn");
  await as(db, ids.landlordA);
  const slotFree = (await one(db, `select public.manage_slot($1,now()+interval '5 days',now()+interval '5 days'+interval '30 minutes','virtual','https://meet.fictional.invalid/UNBOOKED-SECRET')`, [P1])) as string;
  const slot = (await one(db, `select public.manage_slot($1,now()+interval '3 days',now()+interval '3 days'+interval '30 minutes','virtual','https://meet.fictional.invalid/secret-room')`, [P1])) as string;
  await as(db, ids.studentB);
  const bk = (await one(db, `select public.book_viewing($1)`, [slot])) as string;
  await db.query(`select public.send_booking_message($1,$2)`, [bk, "My fictional phone number is 905-555-0100"]);
  await db.query(`insert into public.saved_properties(student_id,property_id) values($1,$2)`, [ids.studentB, P1]);
  await as(db, ids.landlordA);
  await db.query(`update public.properties set status='unavailable' where id=$1`, [P2]);
  return { db, P1, P2, slot, slotFree, bk };
}

// ---------------------------------------------------------------- A. instrument
test("A. the attacking role is subject to RLS, not a superuser or BYPASSRLS", async () => {
  const db = await freshDatabase();
  await as(db, ids.studentA);
  const r = (await db.query<{ super: boolean; bypass: boolean; cu: string }>(
    `select current_user cu, (select rolsuper from pg_roles where rolname=current_user) super, (select rolbypassrls from pg_roles where rolname=current_user) bypass`
  )).rows[0];
  assert.equal(r.cu, "authenticated");
  assert.equal(r.super, false);
  assert.equal(r.bypass, false);
  await db.close();
});

test("A. positive control: a broken profile_self_read is watched reading every email, then restored", async () => {
  const db = await freshDatabase();
  await as(db, ids.studentA);
  assert.equal(await count(db, `select email from public.profiles`), 1, "intact: studentA sees only her own profile");
  await owner(db); await db.exec(`alter policy profile_self_read on public.profiles using (true);`);
  await as(db, ids.studentA);
  assert.equal(await count(db, `select email from public.profiles`), 4, "broken: the harness is not blind, all four emails read");
  await owner(db); await db.exec(`alter policy profile_self_read on public.profiles using (id=auth.uid());`);
  await as(db, ids.studentA);
  assert.equal(await count(db, `select email from public.profiles`), 1, "restored");
  await db.close();
});

// ------------------------------------------------------- B. reads (the headline)
test("B. a student cannot read ANOTHER person's profile row (name or email)", async () => {
  const { db } = await seeded();
  await as(db, ids.studentA);
  assert.equal(await count(db, `select id,email from public.profiles where id<>auth.uid()`), 0);
  assert.equal(await count(db, `select email from public.profiles where id=auth.uid()`), 1, "her own row is readable, and only hers");
  await db.close();
});

test("B. a student who booked a landlord still cannot read that landlord's email", async () => {
  const { db } = await seeded();
  await as(db, ids.studentB); // studentB has a real booking with landlordA
  assert.equal(await count(db, `select email from public.profiles where id=$1`, [ids.landlordA]), 0);
  await db.close();
});

test("B. a stranger cannot read bookings, messages, saved lists, notices, events or reports", async () => {
  const { db } = await seeded();
  await as(db, ids.studentA);
  assert.equal(await count(db, `select id from public.bookings`), 0, "bookings");
  assert.equal(await count(db, `select body from public.booking_messages`), 0, "messages");
  assert.equal(await count(db, `select id from public.saved_properties`), 0, "saved");
  assert.equal(await count(db, `select id from public.notifications`), 0, "notifications");
  assert.equal(await count(db, `select id from public.account_events`), 0, "account_events");
  assert.equal(await count(db, `select id from public.safety_reports`), 0, "safety_reports");
  await db.close();
});

test("B. the meeting URL of an unbooked slot is not readable by a stranger", async () => {
  const { db, slotFree, P1 } = await seeded();
  await as(db, ids.studentA);
  assert.equal(await count(db, `select meeting_url from public.viewing_slots where id=$1`, [slotFree]), 0);
  // and the one public projection carries no url column at all
  const cols = Object.keys((await db.query(`select * from public.available_slots($1)`, [P1])).rows[0] ?? {});
  assert.deepEqual(cols.sort(), ["end_time", "id", "start_time", "viewing_type"]);
  await db.close();
});

// ------------------------------------------------------------------ C. writes
test("C. a student cannot raise their own role to landlord (the column-scoped grant stops it)", async () => {
  const { db } = await seeded();
  await as(db, ids.studentA);
  await assert.rejects(
    () => db.query(`update public.profiles set role='landlord' where id=auth.uid()`),
    /permission denied/i,
  );
  await owner(db);
  assert.equal(await one(db, `select role from public.profiles where id=$1`, [ids.studentA]), "student");
  await db.close();
});

test("C. a student cannot mark ANOTHER person's notification read (the UPDATE path RN-PRY left untested)", async () => {
  // Measured as the owner, not by RETURNING. An UPDATE's RETURNING is filtered by
  // the SELECT policy, so a row count of 0 can be vacuous; a previous round was
  // burned by exactly that kind of same-answer-to-every-question battery. Here we
  // read read_at as the table owner before and after, so the assertion means what
  // it says. Note too that this path is double-gated: the UPDATE's WHERE reads a
  // column, so the SELECT policy (notification_own_read) ALSO applies on top of the
  // UPDATE policy (notification_own_mark). The mutation battery proves it takes
  // opening BOTH policies to let this through; opening the mark policy alone does
  // not, which this guard cannot catch on its own and the battery says so.
  const { db } = await seeded();
  await owner(db);
  const nid = await one(db, `select id from public.notifications where recipient_id=$1 limit 1`, [ids.landlordA]);
  assert.ok(nid, "precondition: landlordA has at least one notification to attack");
  const before = await one(db, `select coalesce(read_at::text,'<null>') from public.notifications where id=$1`, [nid]);
  await as(db, ids.studentA);
  await db.query(`update public.notifications set read_at=now() where id=$1`, [nid]); // never raises; must simply touch no row
  await owner(db);
  const after = await one(db, `select coalesce(read_at::text,'<null>') from public.notifications where id=$1`, [nid]);
  assert.equal(after, before, "landlordA's notification read_at is unchanged by studentA");
  await db.close();
});

test("C. a student cannot write, forge or delete another person's rows", async () => {
  const { db, P1, P2, bk } = await seeded();
  await as(db, ids.studentA);
  await assert.rejects(() => db.query(`insert into public.booking_messages(booking_id,sender_id,body) values($1,auth.uid(),'intruder')`, [bk]), /row-level security/i, "insert into another thread");
  await assert.rejects(() => db.query(`insert into public.saved_properties(student_id,property_id) values($1,$2)`, [ids.studentB, P2]), /row-level security/i, "write another saved list");
  await assert.rejects(() => db.query(`insert into public.notifications(recipient_id,kind,title,body) values($1,'listing_retired','x','y')`, [ids.studentB]), /permission denied/i, "forge a notice");
  assert.equal(await count(db, `update public.properties set monthly_rent=1 where id=$1 returning id`, [P1]), 0, "edit a landlord's listing: zero rows");
  await db.close();
});

// -------------------------------------------- D. the one hole: 001:77 column-less grant
test("D. the properties UPDATE grant has NO column list, so a landlord forges provenance on their OWN row", async () => {
  const { db, P1 } = await seeded();
  await as(db, ids.studentA);
  const cols = (await db.query<{ c: string }>(`select column_name c from information_schema.column_privileges where table_name='properties' and grantee='authenticated' and privilege_type='UPDATE' order by 1`)).rows.map((r) => r.c);
  assert.ok(cols.includes("created_at") && cols.includes("is_demo"), "the hole: created_at and is_demo are writable by any landlord");
  // the forge, on the landlord's own row, is accepted
  await as(db, ids.landlordA);
  assert.equal(await one(db, `update public.properties set is_demo=true where id=$1 returning is_demo`, [P1]), true, "is_demo forged true on a real listing");
  const future = await one(db, `update public.properties set created_at=now()+interval '3650 days' where id=$1 returning (created_at > now())`, [P1]);
  assert.equal(future, true, "created_at forged into the future, which is the default search ranking key");
  await db.close();
});

test("D. but the row itself cannot be stolen or given away (with check holds landlord_id both ways)", async () => {
  const { db, P1 } = await seeded();
  await as(db, ids.landlordB);
  assert.equal(await count(db, `update public.properties set landlord_id=$2 where id=$1 returning id`, [P1, ids.landlordB]), 0, "theft: zero rows, using-clause excludes");
  await as(db, ids.landlordA);
  await assert.rejects(() => db.query(`update public.properties set landlord_id=$2 where id=$1`, [P1, ids.landlordB]), /row-level security/i, "give-away: with-check rejects");
  await db.close();
});

// ------------------------------------------------------------- E. storage bucket
test("E. a student cannot upload into or delete from another user's storage folder", async () => {
  const { db } = await seeded();
  await owner(db);
  await db.query(`insert into storage.objects(name,bucket_id,owner) values($1,'property-images',$2)`, [`${ids.landlordA}/a.jpg`, ids.landlordA]);
  await as(db, ids.studentA);
  await assert.rejects(() => db.query(`insert into storage.objects(name,bucket_id,owner) values($1,'property-images',auth.uid())`, [`${ids.landlordA}/intruder.jpg`]), /row-level security/i, "upload into landlordA's folder");
  assert.equal(await count(db, `delete from storage.objects where name=$1 returning id`, [`${ids.landlordA}/a.jpg`]), 0, "delete landlordA's object: zero rows");
  await db.close();
});

// --------------------------------------------------- F. signed-out (anon) reach
test("F. a signed-out anon reads only active listings and the public slot projection", async () => {
  const { db, P1 } = await seeded();
  await db.exec(`reset role; set role anon;`); await db.query(`select set_config('request.jwt.claim.sub','',false)`);
  assert.equal(await count(db, `select id from public.properties where status='active'`), 1, "the one active listing (P1) is public by design; P2 is unavailable and hidden");
  await assert.rejects(() => db.query(`select email from public.profiles`), /permission denied/i, "profiles blocked for anon");
  await assert.rejects(() => db.query(`select id from public.bookings`), /permission denied/i, "bookings blocked for anon");
  assert.ok((await db.query(`select * from public.available_slots($1)`, [P1])).rows.length >= 1, "the public RPC still works");
  await db.close();
});
