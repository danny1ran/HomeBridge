/* RN-FOREIGN probe 2. Does the owner's own demo row satisfy the constraint his
 * own migration added, and what happens if it does not?
 *
 * The history is reproduced rather than asserted: 001 to 006 are applied, the
 * fifteen rows are inserted exactly as scripts/seed.ts inserted them (the
 * owner's version of that file stripped latitude and longitude before insert),
 * and then 007 to 020 are applied on top, which is the order the real database
 * saw. Nothing is written to any database that outlives this process: PGlite
 * is in memory.
 *
 * Run from the project root: npx tsx tests/foreign-pin-probe.mts
 */
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const ROWS = JSON.parse(
  readFileSync(
    new URL("../../../foreign-evidence/owner-fifteen.json", import.meta.url),
    "utf8",
  ),
) as Record<string, any>[];

const say = (...p: unknown[]) => console.log(...p);
const LANDLORD = "10000000-0000-4000-8000-000000000001";

/* The coordinates shared/demo.ts assigns to these same fifteen ids, read from
   that file rather than retyped, so section A2 sends what a seed run sends. */
const { demoProperties } = await import("../shared/demo.js");
const SAMPLE: Record<string, number | null> = {};
const SAMPLE_LNG: Record<string, number | null> = {};
for (const row of demoProperties as { id: string; latitude: number | null; longitude: number | null }[]) {
  SAMPLE[row.id] = row.latitude;
  SAMPLE_LNG[row.id] = row.longitude;
}

const db = new PGlite({ extensions: { btree_gist } });
await db.exec(`create role service_role bypassrls; create role anon; create role authenticated; create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,name text,bucket_id text); alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`);

const apply = async (files: string[]) => {
  for (const file of files)
    await db.exec(
      await readFile(
        new URL(`../supabase/migrations/${file}`, import.meta.url),
        "utf8",
      ),
    );
};
const EARLY = ["001_homebridge.sql", "002_integrity.sql", "003_coordinates.sql", "004_booking_snapshot.sql", "005_owner_ads.sql", "006_notifications.sql"];
const LATER = ["007_pin_required.sql", "008_contact_retention.sql", "009_contact_window.sql", "010_landlord_identity.sql", "011_account_log.sql", "012_safety_reports.sql", "013_pseudonymise.sql", "014_booking_messages.sql", "015_one_rule_one_place.sql", "016_bucket_ceilings.sql", "017_image_ceiling_atomic.sql", "018_photograph_before_row.sql", "019_withdrawn_public.sql", "020_photograph_sweep.sql"];

await apply(EARLY);
await db.query("insert into auth.users values($1,$2,$3)", [
  LANDLORD,
  "landlord@example.invalid",
  JSON.stringify({ full_name: "Demo Landlord One", role: "landlord" }),
]);

/** Seeded the way the FIFTEEN ROWS IN THE LOCAL DATABASE ACTUALLY SIT: active,
 *  is_demo, and with no coordinate. This is NOT what scripts/seed.ts sends
 *  today. That file destructures only `property_images`, and `shared/demo.ts`
 *  has assigned `latitude: samplePoints[i]?.[0] ?? null` onto every row since
 *  27 November 2026, so a seed run today sends a pin. Why the stored rows are
 *  null is unresolved and is recorded as unresolved in ROUND-FOREIGN.md: the
 *  probe this file grew out of asserted that seed.ts strips the coordinates,
 *  and that assertion is false. Section A2 below runs the real seed payload. */
async function seedAsOwnerDid(row: Record<string, any>) {
  return db.query(
    `insert into public.properties
      (id,landlord_id,title,description,city,province,university,address,monthly_rent,room_type,bedrooms,bathrooms,amenities,available_from,status,is_demo,created_at)
     values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
    [row.id, LANDLORD, row.title, row.description, row.city, row.province, row.university, row.address, row.monthly_rent, row.room_type, row.bedrooms, row.bathrooms, row.amenities, row.available_from, row.status, row.is_demo, row.created_at],
  );
}

await db.exec("reset role");
for (const row of ROWS) await seedAsOwnerDid(row);
const before = await db.query<{ n: number }>(
  "select count(*)::int n from public.properties where status='active' and latitude is null",
);
say("A. seeded as the owner's own seed.ts did, under 001-006:", before.rows[0].n, "active rows with no pin");

/** What scripts/seed.ts ACTUALLY sends today: property_images removed, nothing
 *  else, so latitude and longitude go with the row. */
async function seedAsSeedTsActuallyDoes(row: Record<string, any>) {
  return db.query(
    `insert into public.properties
      (id,landlord_id,title,description,city,province,university,address,monthly_rent,room_type,bedrooms,bathrooms,amenities,available_from,status,is_demo,created_at,latitude,longitude)
     values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
     on conflict (id) do update set latitude=excluded.latitude, longitude=excluded.longitude`,
    [row.id, LANDLORD, row.title, row.description, row.city, row.province, row.university, row.address, row.monthly_rent, row.room_type, row.bedrooms, row.bathrooms, row.amenities, row.available_from, row.status, row.is_demo, row.created_at, row.latitude ?? SAMPLE[row.id] ?? null, row.longitude ?? SAMPLE_LNG[row.id] ?? null],
  );
}

await apply(LATER);
say("B. 007 to 020 applied on top. properties_active_needs_pin now:", JSON.stringify((await db.query("select convalidated from pg_constraint where conname='properties_active_needs_pin'")).rows));
say("   rows still in violation of it:", (await db.query<{ n: number }>("select count(*)::int n from public.properties where status='active' and latitude is null")).rows[0].n, "of", ROWS.length);

const attempt = async (label: string, sql: string, params: unknown[] = []) => {
  try {
    await db.query(sql, params);
    say(`   ${label}: ACCEPTED`);
  } catch (err) {
    const e = err as { code?: string; message: string };
    say(`   ${label}: REFUSED  code=${e.code ?? "?"}  ${e.message}`);
  }
};

const one = ROWS[3].id;
say("\nC. what the owner, or a landlord holding one of these rows, can now do to it");
await attempt("insert a sixteenth row the same way", `insert into public.properties (id,landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,status,is_demo) values(gen_random_uuid(),$1,'A sixteenth sample room','A sufficiently detailed fictional listing description.','Hamilton','Fictional 16 Sample Lane',900,'Private room',1,1,current_date,'active',true)`, [LANDLORD]);
await attempt("change the rent (PATCH /api/properties/:id)", "update public.properties set monthly_rent=1200 where id=$1", [one]);
await attempt("add a Kijiji link", "update public.properties set kijiji_url='https://www.kijiji.ca/v-room-rental-roommate/hamilton/x/1234567890' where id=$1", [one]);
await attempt("change the title", "update public.properties set title='The Hamilton shared home, updated' where id=$1", [one]);
await attempt("take it off the market (status unavailable)", "update public.properties set status='unavailable' where id=$1", [one]);
await attempt("put it back on the market with no pin", "update public.properties set status='active' where id=$1", [one]);
await attempt("place a pin and keep it active", "update public.properties set latitude=43.255,longitude=-79.871,status='active' where id=$1", [one]);
await attempt("validate the constraint across the table", "alter table public.properties validate constraint properties_active_needs_pin");
say("   rows left in violation:", (await db.query<{ n: number }>("select count(*)::int n from public.properties where status='active' and latitude is null")).rows[0].n);

say("\nD. what a student's own actions do to such a row");
await db.query("insert into auth.users values($1,$2,$3)", ["10000000-0000-4000-8000-000000000003", "student@example.invalid", JSON.stringify({ full_name: "Demo Student", role: "student" })]);
/* ROWS[3] was pinned by C above, so use ROWS[4], which is still pinless and
 * still active, and go through the product's own RPCs rather than raw SQL. */
const PINLESS = ROWS[4].id;
say("   ROWS[4] is active with no pin:", JSON.stringify((await db.query("select status,latitude from public.properties where id=$1",[PINLESS])).rows));

await db.exec("reset role; set role authenticated;");
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [LANDLORD]);
let slotId: string | null = null;
try {
  const r = await db.query<{ create_slot: string }>(
    "select public.manage_slot($1,$2,$3,'in-person',null) create_slot",
    [PINLESS, new Date(Date.now() + 2 * 864e5).toISOString(), new Date(Date.now() + 2 * 864e5 + 18e5).toISOString()],
  );
  slotId = r.rows[0].create_slot;
  say("   landlord opens a viewing slot on it (manage_slot RPC): ACCEPTED", slotId);
} catch (err) {
  say("   landlord opens a viewing slot on it (manage_slot RPC): REFUSED", (err as Error).message);
}

if (slotId) {
  await db.exec("reset role");
  await db.query("insert into public.profiles(id,full_name,role) select id,raw_user_meta_data->>'full_name',(raw_user_meta_data->>'role') from auth.users where id=$1 on conflict do nothing", ["10000000-0000-4000-8000-000000000003"]).catch(() => {});
  await db.exec("set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", ["10000000-0000-4000-8000-000000000003"]);
  await attempt("student books a viewing of a pinless active listing (book_viewing RPC)", "select public.book_viewing($1)", [slotId]);
}
await db.exec("reset role");
say("   bookings stored:", (await db.query<{ n: number }>("select count(*)::int n from public.bookings")).rows[0].n);

say("\nE. and the row the owner would most want to change: his own, through the product's PATCH path");
await attempt("owner marks a pinless demo row unavailable then active again", "update public.properties set status='active' where id=$1 and status='active'", [PINLESS]);
await attempt("owner edits only the description of a pinless row", "update public.properties set description=description||' Updated.' where id=$1", [PINLESS]);
await attempt("owner deletes a pinless row", "delete from public.properties where id=$1", [ROWS[14].id]);
say("   rows remaining:", (await db.query<{ n: number }>("select count(*)::int n from public.properties")).rows[0].n);

say("\nF. AND THE QUESTION THE INHERITED PROBE GOT WRONG: what does scripts/seed.ts send TODAY?");
say("   shared/demo.ts rows carrying a coordinate:", Object.values(SAMPLE).filter((v) => typeof v === "number").length, "of", Object.keys(SAMPLE).length, "(the constant holds 25; the seed inserts the first 15)");
await db.exec("reset role");
let accepted = 0, refused = 0;
for (const row of ROWS) {
  try {
    await seedAsSeedTsActuallyDoes(row);
    accepted++;
  } catch {
    refused++;
  }
}
say("   re-seeding all fifteen with the payload seed.ts really sends, under 007 to 020: accepted", accepted, "refused", refused);
say("   active rows left with no pin:", (await db.query<{ n: number }>("select count(*)::int n from public.properties where status='active' and latitude is null")).rows[0].n);
await db.exec("reset role");
await attempt("and NOW the constraint validates across the table", "alter table public.properties validate constraint properties_active_needs_pin");
await attempt("and NOW the owner can edit a demo row's rent", "update public.properties set monthly_rent=1200 where id=$1", [ROWS[6].id]);

await db.close();