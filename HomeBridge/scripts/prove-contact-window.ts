// Proof, runnable by anyone, that a landlord stops being shown a student's
// name and email 30 days after the viewing's slot ended, whether or not he
// ever pressed Complete.
//
//   pnpm --ignore-workspace exec tsx scripts/prove-contact-window.ts
//
// 007 withdrew the contact details on cancellation and left two holes it named
// itself: a confirmed booking whose slot ended months ago still handed them
// over, because nothing obliges a landlord to press Complete, and a completed
// viewing kept them with no end date. This plays both out against the real
// migration files, before and after 008_contact_window.sql, so the hole can be
// seen open and then seen closed.
//
// It builds a throwaway PostgreSQL in memory, gives it the default privileges a
// real Supabase project sets on the public schema, and runs every statement as
// one of the two people, through row-level security, with no privileged key
// anywhere. Nothing is mocked and no network is touched. Fictional people,
// fictional address.
//
// One thing is done as superuser and it is named here rather than buried: the
// slots are dated into the past with a direct UPDATE, because book_viewing()
// will only book a future slot. That simulates the clock moving, not a
// privilege the product grants anybody. Every read of the contact details goes
// through the product's own function, as the product's own roles.
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const landlord = "40000000-0000-4000-8000-000000000001";
const student = "40000000-0000-4000-8000-000000000002";
const STUDENT_NAME = "Mai Fictional Nguyen";
const STUDENT_EMAIL = "student@example.invalid";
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

const migrate = async (file: string) =>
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
  "005_notifications.sql",
  "006_pin_required.sql",
  "007_contact_retention.sql",
])
  await migrate(file);

for (const [id, name, role] of [
  [landlord, "Fictional Owner", "landlord"],
  [student, STUDENT_NAME, "student"],
])
  await db.query(`insert into auth.users values($1,$2,$3)`, [
    id,
    role === "student" ? STUDENT_EMAIL : "landlord@example.invalid",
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
const say = (s = "") => console.log(s);

await as(landlord);
const property = (await one(
  `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
   values($1,'Room above the fictional bakery','A sufficiently detailed fictional listing description for this proof','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
  [landlord],
)) as string;

// Six bookings, one per case. Each is booked on a future slot, because the
// product will not book any other kind, and then the slot is dated into the
// past where the case needs it.
const cases: {
  label: string;
  days: number;
  complete: boolean;
  cancel: boolean;
}[] = [
  {
    label: "confirmed, viewing is still to come",
    days: -10,
    complete: false,
    cancel: false,
  },
  {
    label: "confirmed, slot ended 2 days ago, never completed",
    days: 2,
    complete: false,
    cancel: false,
  },
  {
    label: "confirmed, slot ended 90 days ago, never completed",
    days: 90,
    complete: false,
    cancel: false,
  },
  {
    label: "completed, slot ended 5 days ago",
    days: 5,
    complete: true,
    cancel: false,
  },
  {
    label: "completed, slot ended 95 days ago",
    days: 95,
    complete: true,
    cancel: false,
  },
  {
    label: "cancelled before it happened",
    days: -10,
    complete: false,
    cancel: true,
  },
];
const ids: string[] = [];
let hour = 1;
for (const c of cases) {
  await as(landlord);
  const slot = (await one(
    `select public.manage_slot($1,now()+interval '${hour} days',now()+interval '${hour} days 30 minutes','in-person',null)`,
    [property],
  )) as string;
  hour += 1;
  await as(student);
  const booking = (await one(`select public.book_viewing($1)`, [
    slot,
  ])) as string;
  if (c.cancel) await db.query(`select public.cancel_booking($1)`, [booking]);
  if (c.days > 0) {
    // The clock moving, not a privilege the product grants.
    await db.exec(`reset role;`);
    await db.query(
      `update public.viewing_slots set start_time=now()-interval '${c.days} days 30 minutes', end_time=now()-interval '${c.days} days' where id=$1`,
      [slot],
    );
  }
  if (c.complete) {
    await as(landlord);
    await db.query(`select public.complete_booking($1)`, [booking]);
  }
  ids.push(booking);
}

const table = async (heading: string) => {
  say(heading);
  const rows = await appointments(landlord);
  const mine = await appointments(student);
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  const mineById = new Map(mine.map((r) => [r.id as string, r]));
  const out: Record<string, boolean>[] = [];
  cases.forEach((c, i) => {
    const row = byId.get(ids[i])!;
    const own = mineById.get(ids[i])!;
    const shown = row.student_name !== null;
    say(
      `  ${String(row.status).padEnd(9)} ${c.label.padEnd(48)} ` +
        `landlord reads name=${JSON.stringify(row.student_name)}`,
    );
    out.push({ shown, studentSeesOwn: own.student_name === STUDENT_NAME });
  });
  return out;
};

const before = await table(
  "=== On 001 to 007, as the last round shipped them ===",
);
say();
say(
  `  The two holes 007 named are open: a confirmed booking 90 days past its slot shows the name (${before[2].shown}),` +
    `\n  and so does a completed viewing 90 days past its slot (${before[4].shown}).`,
);

await db.exec(`reset role;`);
await migrate("008_contact_window.sql");
say();
const after = await table("=== After 008_contact_window.sql ===");

// Does the landlord have any other route to the same two facts? Three checked,
// not assumed: the profiles table directly, the notices in his inbox, and
// moving the slot's end_time to buy more time.
await as(landlord);
const profileRows = (
  await db.query(`select full_name,email from public.profiles where id=$1`, [
    student,
  ])
).rows;
await db.exec(`reset role;`);
const bodies = (
  await db.query<{ body: string }>(
    `select body from public.notifications where recipient_id=$1`,
    [landlord],
  )
).rows.map((r) => r.body);
await as(landlord);
const staleSlot = (
  await db.query<{ slot_id: string }>(
    `select slot_id from public.bookings where id=$1`,
    [ids[2]],
  )
).rows[0].slot_id;
const tryExtend = async (slot: string) => {
  try {
    await db.query(
      `select public.manage_slot($1,now()+interval '60 days',now()+interval '60 days 30 minutes','in-person',null,$2)`,
      [property, slot],
    );
    return "ACCEPTED, which would reopen the window";
  } catch (e) {
    return `refused: ${(e as Error).message}`;
  }
};
const extended = await tryExtend(staleSlot);
const futureSlot = (
  await db.query<{ slot_id: string }>(
    `select slot_id from public.bookings where id=$1`,
    [ids[0]],
  )
).rows[0].slot_id;
const extendedFuture = await tryExtend(futureSlot);

say();
say("=== The ways round it, checked rather than assumed ===");
say(
  `  landlord reads public.profiles for the student directly: ${JSON.stringify(profileRows)}`,
);
say(
  `  the student's name appears in any notice in his inbox:   ${bodies.some((b) => b.includes(STUDENT_NAME))}`,
);
say(`  landlord moves the stale slot's end_time forward:        ${extended}`);
say(
  `  landlord pushes a booked FUTURE slot further out:        ${extendedFuture}`,
);

const proven =
  before[2].shown === true &&
  before[4].shown === true &&
  after[0].shown === true &&
  after[1].shown === true &&
  after[2].shown === false &&
  after[3].shown === true &&
  after[4].shown === false &&
  after[5].shown === false &&
  after.every((a) => a.studentSeesOwn) &&
  profileRows.length === 0 &&
  !bodies.some((b) => b.includes(STUDENT_NAME)) &&
  extended.startsWith("refused") &&
  extendedFuture.startsWith("refused");

say();
say(
  proven
    ? "PROVEN: the landlord reads the student's name and email until 30 days after the slot ended and\nnot after, whether or not he pressed Complete; a cancellation still withdraws them at once; the\nstudent keeps her own copy in every case; and there is no second route to the same two facts."
    : "NOT PROVEN.",
);
await db.close();
process.exit(proven ? 0 : 1);
