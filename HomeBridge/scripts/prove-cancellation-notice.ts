// Proof, runnable by anyone, that a cancellation is no longer silent.
//
//   pnpm --ignore-workspace exec tsx scripts/prove-cancellation-notice.ts
//
// It builds a throwaway PostgreSQL in memory, runs the real migration files in
// order, and plays out the case the scorecard describes: a student books a
// viewing, the landlord calls it off, and the student is the one who has to
// find out. Every statement runs as one of the two people, through row-level
// security, with no privileged key anywhere. Nothing is mocked and no network
// is touched. Fictional people, fictional address.
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const landlord = "10000000-0000-4000-8000-000000000001";
const student = "10000000-0000-4000-8000-000000000003";
const db = new PGlite({ extensions: { btree_gist } });

// The parts Supabase provides, reduced to what the migrations actually use.
await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,name text,bucket_id text); alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`);
for (const file of [
  "001_homebridge.sql",
  "002_integrity.sql",
  "003_coordinates.sql",
  "004_booking_snapshot.sql",
  "006_notifications.sql",
])
  await db.exec(
    await readFile(
      new URL(`../supabase/migrations/${file}`, import.meta.url),
      "utf8",
    ),
  );
for (const [id, name, role] of [
  [landlord, "Dana Fictional", "landlord"],
  [student, "Mai Fictional", "student"],
])
  await db.query("insert into auth.users values($1,$2,$3)", [
    id,
    `${role}@example.invalid`,
    JSON.stringify({ full_name: name, role }),
  ]);

const as = async (id: string) => {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
};
const scalar = async (sql: string, params: unknown[] = []) =>
  Object.values(
    (await db.query<Record<string, unknown>>(sql, params)).rows[0],
  )[0] as string;
const inbox = async () =>
  (
    await db.query<{ title: string; body: string; created_at: string }>(
      "select title, body, created_at from public.notifications order by created_at",
    )
  ).rows;
const show = (label: string, rows: { title: string; body: string }[]) => {
  console.log(`\n${label}: ${rows.length} notice(s)`);
  for (const row of rows) console.log(`  - ${row.title}\n    ${row.body}`);
};

await as(landlord);
const home = await scalar(
  `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from)
   values($1,'Room above the fictional bakery','A sufficiently detailed fictional listing description','Hamilton','9 Fictional Larkspur Lane',880,'Private room',1,1,current_date)
   returning id`,
  [landlord],
);
const slot = await scalar(
  `select public.manage_slot($1,now()+interval '11 days',now()+interval '11 days'+interval '30 minutes','in-person',null)`,
  [home],
);
console.log(
  "Dana publishes a viewing of 9 Fictional Larkspur Lane, 11 days out.",
);

await as(student);
const booking = await scalar("select public.book_viewing($1)", [slot]);
console.log("Mai books it.");
show("Mai's notices after booking", await inbox());
await as(landlord);
show("Dana's notices after booking", await inbox());

console.log("\nDana cancels. Mai is not in the room and clicks nothing.");
await db.query("select public.cancel_booking($1)", [booking]);
await as(student);
const after = await inbox();
show("Mai's notices after the cancellation", after);

const cancelled = after.filter((row) => /cancelled/i.test(row.title));
const unread = Number(
  await scalar(
    "select count(*) from public.notifications where read_at is null",
  ),
);
console.log(
  `\nBooking status in Mai's record: ${await scalar("select status from public.bookings where id=$1", [booking])}`,
);
console.log(`Unread count the header would show Mai: ${unread}`);
if (cancelled.length !== 1 || unread < 1) {
  console.error("\nFAILED: the cancellation was still silent.");
  process.exitCode = 1;
} else {
  console.log("\nPROVEN: Mai was told, without being in the room.");
}
await db.close();
