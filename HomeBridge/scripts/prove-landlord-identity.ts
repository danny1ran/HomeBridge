// Proof, runnable by anyone, that a student can learn the name of the person
// whose address she is being sent to, and that the two sides of that are
// governed by one clause and one clock.
//
//   pnpm --ignore-workspace exec tsx scripts/prove-landlord-identity.ts
//
// It builds a throwaway PostgreSQL in memory, gives it the default privileges
// a real Supabase project sets on the public schema, runs 001 to 008, shows
// the asymmetry four rounds left open, applies 010_landlord_identity.sql and
// shows it closed. Every read goes through the product's own functions, as the
// product's own roles, under row-level security, with no privileged key
// anywhere. Nothing is mocked and no network is touched. Fictional people,
// fictional address. It exits non-zero if the proof fails.
//
// One thing is done as superuser and it is named here rather than buried: a
// slot is dated into the past with a direct UPDATE, because book_viewing()
// will only book a future one. That is the clock moving, not a privilege the
// product grants anybody.
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const landlord = "90000000-0000-4000-8000-000000000001";
const student = "90000000-0000-4000-8000-000000000002";
const LANDLORD_NAME = "Thanh Fictional Tran";
const STUDENT_NAME = "Mai Fictional Nguyen";
const db = new PGlite({ extensions: { btree_gist } });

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

const apply = async (file: string) =>
  db.exec(
    await readFile(
      new URL(`../supabase/migrations/${file}`, import.meta.url),
      "utf8",
    ),
  );
for (const file of [
  "001_homebridge.sql",
  "002_integrity.sql",
  "003_coordinates.sql",
  "004_booking_snapshot.sql",
  "006_notifications.sql",
  "007_pin_required.sql",
  "008_contact_retention.sql",
  "009_contact_window.sql",
])
  await apply(file);

for (const [id, name, role] of [
  [landlord, LANDLORD_NAME, "landlord"],
  [student, STUDENT_NAME, "student"],
] as const)
  await db.query(`insert into auth.users values($1,$2,$3)`, [
    id,
    `${role}@example.invalid`,
    JSON.stringify({ full_name: name, role }),
  ]);

const as = async (id: string, role = "authenticated") => {
  await db.exec(`reset role; set role ${role};`);
  await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [id]);
};
const asOwner = () => db.exec(`reset role;`);
const scalar = async (sql: string, params: unknown[] = []) =>
  Object.values(
    (await db.query<Record<string, unknown>>(sql, params)).rows[0],
  )[0];

await as(landlord);
const property = (await scalar(
  `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
   values($1,'Room above the fictional bakery','A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
  [landlord],
)) as string;

async function booking(opts: {
  at: number;
  complete?: boolean;
  cancel?: boolean;
}) {
  await as(landlord);
  const ahead = Math.abs(opts.at) + 1;
  const slot = (await scalar(
    `select public.manage_slot($1,now()+($2||' days')::interval,now()+($2||' days')::interval+interval '30 minutes','in-person',null)`,
    [property, ahead],
  )) as string;
  await as(student);
  const id = (await scalar(`select public.book_viewing($1)`, [slot])) as string;
  if (opts.cancel) await db.query(`select public.cancel_booking($1)`, [id]);
  if (opts.at > 0) {
    await asOwner();
    await db.query(
      `update public.viewing_slots set start_time=now()-($2||' days')::interval-interval '30 minutes', end_time=now()-($2||' days')::interval where id=$1`,
      [slot, opts.at],
    );
  }
  if (opts.complete) {
    await as(landlord);
    await db.query(`select public.complete_booking($1)`, [id]);
  }
  return id;
}
const row = async (viewer: string, id: string) => {
  await as(viewer);
  const rows = (await scalar(`select public.my_appointments()`)) as Record<
    string,
    unknown
  >[];
  return rows.find((r) => r.id === id) ?? {};
};
const say = (v: unknown) => (v === undefined ? "absent" : JSON.stringify(v));

const cases: [string, { at: number; complete?: boolean; cancel?: boolean }][] =
  [
    ["the viewing is still to come", { at: -10 }],
    ["it ended 3 days ago, never completed", { at: 3 }],
    ["it ended 90 days ago, never completed", { at: 90 }],
    ["completed, 5 days ago", { at: 5, complete: true }],
    ["completed, 95 days ago", { at: 95, complete: true }],
    ["cancelled before it happened", { at: -20, cancel: true }],
  ];
const made: [string, string][] = [];
for (const [label, opts] of cases) made.push([label, await booking(opts)]);

let failures = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) {
    failures++;
    console.log(`  FAILED: ${what}`);
  }
};

console.log("\n=== On 001 to 008, as four rounds left them ===");
for (const [label, id] of made) {
  const his = await row(landlord, id);
  const hers = await row(student, id);
  console.log(
    `  ${label.padEnd(38)} he reads her name=${say(his.student_name)}  she reads his=${say(hers.landlord_name)}`,
  );
  check(hers.landlord_name === undefined, `${label}: no landlord field at all`);
}

// Back to the owning role: the reads above left the session as one of the two
// people, and a migration run as `authenticated` is denied the schema.
await asOwner();
await apply("010_landlord_identity.sql");
console.log("\n010_landlord_identity.sql applied");

console.log("\n=== After 010_landlord_identity.sql ===");
for (const [label, id] of made) {
  const his = await row(landlord, id);
  const hers = await row(student, id);
  console.log(
    `  ${label.padEnd(38)} she reads his name=${say(hers.landlord_name)}  reason=${say(hers.landlord_contact_withdrawn_reason)}`,
  );
  // The claim is not that she can see a name. It is that one clause governs
  // both sides, so the two must agree in every state, for both readers.
  for (const r of [his, hers]) {
    check(
      r.landlord_contact_withdrawn === r.student_contact_withdrawn,
      `${label}: the two gates agree on withdrawn`,
    );
    check(
      r.landlord_contact_withdrawn_reason ===
        r.student_contact_withdrawn_reason,
      `${label}: the two gates agree on why`,
    );
    check(
      r.landlord_contact_until === r.student_contact_until,
      `${label}: the two gates agree on when`,
    );
  }
  check(hers.student_name === STUDENT_NAME, `${label}: her own name is hers`);
  check(his.landlord_name === LANDLORD_NAME, `${label}: his own name is his`);
}

console.log("\n=== The public tier, to a visitor who has not signed in ===");
await as("", "anon");
const pub = (
  await db.query<Record<string, unknown>>(
    `select * from public.listing_owner($1)`,
    [property],
  )
).rows;
console.log(`  ${JSON.stringify(pub[0])}`);
check(pub[0]?.given_name === "Thanh", "a first word, and only a first word");
check(
  !JSON.stringify(pub[0]).includes("Tran"),
  "no surname in the public tier",
);
check(!JSON.stringify(pub[0]).includes("@"), "no email in the public tier");

await as(landlord);
await db.query(
  `update public.properties set status='unavailable' where id=$1`,
  [property],
);
await as("", "anon");
const retired = (
  await db.query(`select * from public.listing_owner($1)`, [property])
).rows;
console.log(
  `  the same listing once retired, to a stranger: ${JSON.stringify(retired)}`,
);
check(retired.length === 0, "a retired listing's owner is not walkable");

console.log(
  failures
    ? `\n${failures} CHECK(S) FAILED.`
    : "\nPROVEN: one clause, one clock, both directions.",
);
await db.close();
process.exit(failures ? 1 : 0);
