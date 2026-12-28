// Proof, runnable by anyone, that cancelling a viewing takes the student's
// name and email back from the landlord.
//
//   pnpm --ignore-workspace exec tsx scripts/prove-contact-retention.ts
//
// It builds a throwaway PostgreSQL in memory, gives it the default privileges
// a real Supabase project sets on the public schema, runs the real migration
// files in order, and plays out the case: a student books a viewing, thinks
// better of it, cancels, and the landlord's own session is then refused her
// details. Every statement runs as one of the two people, through row-level
// security, with no privileged key anywhere. Nothing is mocked and no network
// is touched. Fictional people, fictional address.
//
// The same thing was done against a real Supabase over HTTP; see
// make-it-work/ROUND-TRUST.md. This file is the part that needs no Docker.
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const landlord = "30000000-0000-4000-8000-000000000001";
const student = "30000000-0000-4000-8000-000000000002";
const STUDENT_NAME = "Mai Fictional Nguyen";
const db = new PGlite({ extensions: { btree_gist } });

// The parts Supabase provides, reduced to what the migrations use. The last
// three lines are the ones that matter for the EXECUTE grants: a Supabase
// project really does hand anon every privilege on anything postgres creates
// in this schema, which is why 001's revokes never worked.
await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated,service_role;
 grant execute on function auth.uid() to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,name text,bucket_id text); alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;`);

const migrate = async (file: string) =>
  db.exec(
    await readFile(
      new URL(`../supabase/migrations/${file}`, import.meta.url),
      "utf8",
    ),
  );
const BEFORE = [
  "001_homebridge.sql",
  "002_integrity.sql",
  "003_coordinates.sql",
  "004_booking_snapshot.sql",
  "005_notifications.sql",
  "006_pin_required.sql",
];
for (const file of BEFORE) await migrate(file);

for (const [id, name, role] of [
  [landlord, "Fictional Owner", "landlord"],
  [student, STUDENT_NAME, "student"],
])
  await db.query(`insert into auth.users values($1,$2,$3)`, [
    id,
    `${role}@example.invalid`,
    JSON.stringify({ full_name: name, role }),
  ]);

const as = async (id: string, role = "authenticated") => {
  await db.exec(`reset role; set role ${role};`);
  await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [id]);
};
const one = async (sql: string, params: unknown[] = []) =>
  Object.values(
    (await db.query<Record<string, unknown>>(sql, params)).rows[0],
  )[0];
const appointments = async (viewer: string) => {
  await as(viewer);
  return (await one(`select public.my_appointments()`)) as Record<
    string,
    unknown
  >[];
};
const inbox = async () => {
  await db.exec(`reset role;`);
  return (
    await db.query<{ body: string }>(
      `select body from public.notifications where recipient_id=$1 order by created_at`,
      [landlord],
    )
  ).rows.map((r) => r.body);
};
const anonCanExecute = async (signature: string) => {
  await db.exec(`reset role;`);
  return (await one(`select has_function_privilege('anon',$1,'EXECUTE')`, [
    signature,
  ])) as boolean;
};
const say = (s = "") => console.log(s);

await as(landlord);
const property = (await one(
  `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
   values($1,'Room above the fictional bakery','A sufficiently detailed fictional listing description for this proof','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
  [landlord],
)) as string;
const slot = (await one(
  `select public.manage_slot($1,now()+interval '3 days',now()+interval '3 days 30 minutes','in-person',null)`,
  [property],
)) as string;
await as(student);
const booking = (await one(`select public.book_viewing($1)`, [slot])) as string;
await db.query(`select public.cancel_booking($1)`, [booking]);

say("=== On 001 to 006, as the owner merged them ===");
{
  const [row] = await appointments(landlord);
  say(`  the booking is ${row.status}`);
  say(
    `  the landlord reads student_name  = ${JSON.stringify(row.student_name)}`,
  );
  say(
    `  the landlord reads student_email = ${JSON.stringify(row.student_email)}`,
  );
  say(`  and the inbox still says:`);
  for (const body of await inbox()) say(`    ${body}`);
  say(
    `  anon holds EXECUTE on book_viewing: ${await anonCanExecute("public.book_viewing(uuid)")}`,
  );
}

await db.exec(`reset role;`);
await migrate("007_contact_retention.sql");

say();
say("=== After 007_contact_retention.sql ===");
const [after] = await appointments(landlord);
say(
  `  the landlord reads student_name  = ${JSON.stringify(after.student_name)}`,
);
say(
  `  the landlord reads student_email = ${JSON.stringify(after.student_email)}`,
);
say(`  student_contact_withdrawn        = ${after.student_contact_withdrawn}`);
say(`  and the inbox now says:`);
const bodies = await inbox();
for (const body of bodies) say(`    ${body}`);
const [mine] = await appointments(student);
say(
  `  the student still reads her own  = ${JSON.stringify(mine.student_name)}`,
);
say(
  `  anon holds EXECUTE on book_viewing: ${await anonCanExecute("public.book_viewing(uuid)")}`,
);

const proven =
  after.student_name === null &&
  after.student_email === null &&
  after.student_contact_withdrawn === true &&
  mine.student_name === STUDENT_NAME &&
  bodies.every((b) => !b.includes(STUDENT_NAME)) &&
  (await anonCanExecute("public.book_viewing(uuid)")) === false;
say();
say(
  proven
    ? "PROVEN: cancelling a viewing withdraws the student's name and email from the landlord,\nin the appointments page and in the inbox, and she keeps her own copy."
    : "NOT PROVEN.",
);
await db.close();
process.exit(proven ? 0 : 1);
