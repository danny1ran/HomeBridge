// 008_contact_window.sql: the landlord reads the student's name and email while
// the viewing is coming up and for 30 days after its slot ended, and never
// after, whether or not he ever pressed Complete.
//
// 007 closed the cancellation case and named two holes it left open. Both are
// asserted here in their open state against 001 to 007 and in their closed
// state against 001 to 008, so a regression in either direction fails.
//
// The database these run against is shaped like a Supabase project, not like a
// bare PostgreSQL: the default privileges block matters, because without it a
// test of the EXECUTE grants passes while the real project is wide open. That
// is how the ineffective revokes in 001 survived several rounds of review.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const ids = {
  landlord: "50000000-0000-4000-8000-000000000001",
  student: "50000000-0000-4000-8000-000000000002",
};
const STUDENT_NAME = "Mai Fictional Nguyen";
const THROUGH_007 = [
  "001_homebridge.sql",
  "002_integrity.sql",
  "003_coordinates.sql",
  "004_booking_snapshot.sql",
  "005_notifications.sql",
  "006_pin_required.sql",
  "007_contact_retention.sql",
];
const THROUGH_008 = [...THROUGH_007, "008_contact_window.sql"];

const apply = async (db: PGlite, file: string) =>
  db.exec(
    await readFile(
      new URL(`../supabase/migrations/${file}`, import.meta.url),
      "utf8",
    ),
  );
const as = async (db: PGlite, id: string, role = "authenticated") => {
  await db.exec(`reset role; set role ${role};`);
  await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [id]);
};
const asOwner = (db: PGlite) => db.exec(`reset role;`);
const scalar = async (db: PGlite, sql: string, params: unknown[] = []) =>
  Object.values(
    (await db.query<Record<string, unknown>>(sql, params)).rows[0],
  )[0];

async function freshDatabase(through: string[]) {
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
  for (const file of through) await apply(db, file);
  for (const [key, id] of Object.entries(ids))
    await db.query(`insert into auth.users values($1,$2,$3)`, [
      id,
      `${key}@example.invalid`,
      JSON.stringify({
        full_name: key === "student" ? STUDENT_NAME : "Fictional Owner",
        role: key,
      }),
    ]);
  return db;
}
async function seedProperty(db: PGlite) {
  await as(db, ids.landlord);
  return (await scalar(
    db,
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
     values($1,'Room above the fictional bakery','A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
    [ids.landlord],
  )) as string;
}

/**
 * One booking, in whichever of the six states the case needs.
 *
 * The slot is always created in the future, because manage_slot() refuses any
 * other kind and book_viewing() refuses to book one that has started, and is
 * then dated into the past with a direct UPDATE as the owning role. That is
 * the clock moving, not a privilege the product grants anybody: every read of
 * the contact details below goes through my_appointments() as one of the two
 * people, under row-level security.
 *
 * `at` is how many days ago the slot ended; a negative value leaves it in the
 * future. Each call must use a different `at`, because 002's exclusion
 * constraint refuses two live slots whose ranges overlap on one property.
 */
async function booking(
  db: PGlite,
  property: string,
  opts: { at: number; complete?: boolean; cancel?: boolean },
) {
  await as(db, ids.landlord);
  const future = Math.abs(opts.at) + 1;
  const slot = (await scalar(
    db,
    `select public.manage_slot($1,now()+($2||' days')::interval,now()+($2||' days')::interval+interval '30 minutes','in-person',null)`,
    [property, future],
  )) as string;
  await as(db, ids.student);
  const id = (await scalar(db, `select public.book_viewing($1)`, [
    slot,
  ])) as string;
  if (opts.cancel) await db.query(`select public.cancel_booking($1)`, [id]);
  if (opts.at > 0) {
    await asOwner(db);
    await db.query(
      `update public.viewing_slots set start_time=now()-($2||' days')::interval-interval '30 minutes', end_time=now()-($2||' days')::interval where id=$1`,
      [slot, opts.at],
    );
  }
  if (opts.complete) {
    await as(db, ids.landlord);
    await db.query(`select public.complete_booking($1)`, [id]);
  }
  return { id, slot };
}
const seen = async (db: PGlite, viewer: string, id: string) => {
  await as(db, viewer);
  const rows = (await scalar(db, `select public.my_appointments()`)) as Record<
    string,
    unknown
  >[];
  return rows.find((r) => r.id === id)!;
};

test("008: the window, from the landlord's side", async (t) => {
  const db = await freshDatabase(THROUGH_008);
  const property = await seedProperty(db);

  await t.test(
    "a viewing still to come shows the contact details",
    async () => {
      const { id } = await booking(db, property, { at: -10 });
      const row = await seen(db, ids.landlord, id);
      assert.equal(row.status, "confirmed");
      assert.equal(row.student_name, STUDENT_NAME);
      assert.equal(row.student_email, "student@example.invalid");
      assert.equal(row.student_contact_withdrawn, false);
      assert.equal(row.student_contact_withdrawn_reason, null);
      assert.ok(row.student_contact_until, "a window end is given up front");
    },
  );

  await t.test(
    "a viewing that ended two days ago still shows them, completed or not",
    async () => {
      for (const complete of [false, true]) {
        const { id } = await booking(db, property, {
          at: complete ? 2 : 4,
          complete,
        });
        const row = await seen(db, ids.landlord, id);
        assert.equal(row.status, complete ? "completed" : "confirmed");
        assert.equal(row.student_name, STUDENT_NAME);
        assert.equal(row.student_contact_withdrawn, false);
      }
    },
  );

  await t.test(
    "THE HOLE 007 LEFT: a confirmed viewing 90 days past its slot, never completed, is withheld",
    async () => {
      const { id } = await booking(db, property, { at: 90 });
      const row = await seen(db, ids.landlord, id);
      // The status is the point: nothing moved it out of confirmed, because
      // nothing obliges the landlord to press Complete. The window does not
      // care.
      assert.equal(row.status, "confirmed");
      assert.equal(row.student_name, null);
      assert.equal(row.student_email, null);
      assert.equal(row.student_contact_withdrawn, true);
      assert.equal(row.student_contact_withdrawn_reason, "retention_elapsed");
      assert.equal(row.student_contact_until, null);
    },
  );

  await t.test(
    "a completed viewing 95 days past its slot is withheld too",
    async () => {
      const { id } = await booking(db, property, { at: 95, complete: true });
      const row = await seen(db, ids.landlord, id);
      assert.equal(row.status, "completed");
      assert.equal(row.student_name, null);
      assert.equal(row.student_contact_withdrawn_reason, "retention_elapsed");
    },
  );

  await t.test("the boundary falls on the 30th day, not near it", async () => {
    // 29 days: in. 31 days: out. Both completed, so neither can be explained
    // by the status.
    const inside = await booking(db, property, { at: 29, complete: true });
    const outside = await booking(db, property, { at: 31, complete: true });
    assert.equal(
      (await seen(db, ids.landlord, inside.id)).student_name,
      STUDENT_NAME,
    );
    assert.equal((await seen(db, ids.landlord, outside.id)).student_name, null);
  });

  await t.test(
    "a cancellation still withdraws them at once, and says so as a cancellation",
    async () => {
      const { id } = await booking(db, property, { at: -40, cancel: true });
      const row = await seen(db, ids.landlord, id);
      assert.equal(row.student_name, null);
      assert.equal(row.student_contact_withdrawn, true);
      // Not 'retention_elapsed': the slot is still in the future, and in any
      // case cancellation is the one the student acted on.
      assert.equal(row.student_contact_withdrawn_reason, "cancelled");
      assert.equal(row.student_contact_until, null);
    },
  );

  await t.test("cancelled wins over elapsed when both are true", async () => {
    const { id } = await booking(db, property, { at: -50, cancel: true });
    await asOwner(db);
    await db.query(
      `update public.viewing_slots set start_time=now()-interval '200 days 30 minutes', end_time=now()-interval '200 days'
         where id=(select slot_id from public.bookings where id=$1)`,
      [id],
    );
    const row = await seen(db, ids.landlord, id);
    assert.equal(row.student_contact_withdrawn_reason, "cancelled");
  });

  await db.close();
});

test("008: the student keeps her own copy in every state", async (t) => {
  const db = await freshDatabase(THROUGH_008);
  const property = await seedProperty(db);
  const cases: [
    string,
    { at: number; complete?: boolean; cancel?: boolean },
  ][] = [
    ["still to come", { at: -10 }],
    ["ended, never completed, long past the window", { at: 90 }],
    ["completed, long past the window", { at: 95, complete: true }],
    ["cancelled", { at: -20, cancel: true }],
  ];
  for (const [label, opts] of cases)
    await t.test(`she reads her own name and email: ${label}`, async () => {
      const { id } = await booking(db, property, opts);
      const row = await seen(db, ids.student, id);
      assert.equal(row.student_name, STUDENT_NAME);
      assert.equal(row.student_email, "student@example.invalid");
      // withdrawn describes the landlord's access and not hers, so she sees it
      // true while still reading her own name above.
      if (opts.cancel || opts.at > 30)
        assert.equal(row.student_contact_withdrawn, true);
    });
  await db.close();
});

test("008: the ways round the window, checked rather than assumed", async (t) => {
  const db = await freshDatabase(THROUGH_008);
  const property = await seedProperty(db);

  await t.test(
    "the landlord cannot read the student's profile row directly, window or no window",
    async () => {
      await booking(db, property, { at: -10 });
      await as(db, ids.landlord);
      const rows = (
        await db.query(
          `select full_name,email from public.profiles where id=$1`,
          [ids.student],
        )
      ).rows;
      assert.deepEqual(rows, []);
    },
  );

  await t.test(
    "the landlord cannot push a booked slot's end_time out to buy more window",
    async () => {
      const { slot } = await booking(db, property, { at: -60 });
      await as(db, ids.landlord);
      await assert.rejects(
        db.query(
          `select public.manage_slot($1,now()+interval '300 days',now()+interval '300 days 30 minutes','in-person',null,$2)`,
          [property, slot],
        ),
        /Cannot edit a reserved or past slot/,
      );
    },
  );

  await t.test(
    "a notice in the landlord's inbox never carries the student's name",
    async () => {
      await booking(db, property, { at: 70 });
      await asOwner(db);
      const bodies = (
        await db.query<{ body: string }>(
          `select body from public.notifications where recipient_id=$1`,
          [ids.landlord],
        )
      ).rows.map((r) => r.body);
      assert.ok(bodies.length > 0, "there is something to check");
      for (const body of bodies) assert.ok(!body.includes(STUDENT_NAME), body);
    },
  );

  await t.test(
    "008 adds no function, so it needs no EXECUTE grant",
    async () => {
      await asOwner(db);
      const anon = (await scalar(
        db,
        `select has_function_privilege('anon','public.my_appointments()','EXECUTE')`,
      )) as boolean;
      const authed = (await scalar(
        db,
        `select has_function_privilege('authenticated','public.my_appointments()','EXECUTE')`,
      )) as boolean;
      // create or replace keeps the existing ACL. If that ever stopped being
      // true, 008 would silently hand the function back to anon.
      assert.equal(anon, false);
      assert.equal(authed, true);
    },
  );

  await db.close();
});

test("008 is what closes it: on 001 to 007 both holes are open", async (t) => {
  const db = await freshDatabase(THROUGH_007);
  const property = await seedProperty(db);

  await t.test(
    "a confirmed viewing 90 days past its slot still hands over the contact details",
    async () => {
      const { id } = await booking(db, property, { at: 90 });
      const row = await seen(db, ids.landlord, id);
      assert.equal(row.student_name, STUDENT_NAME);
      assert.equal(row.student_contact_withdrawn, false);
      assert.equal(row.student_contact_withdrawn_reason, undefined);
    },
  );

  await t.test(
    "and so does a completed one 95 days past its slot",
    async () => {
      const { id } = await booking(db, property, { at: 95, complete: true });
      assert.equal(
        (await seen(db, ids.landlord, id)).student_name,
        STUDENT_NAME,
      );
    },
  );

  await t.test("applying 008 closes both of them in place", async () => {
    const stale = await booking(db, property, { at: 120 });
    assert.equal(
      (await seen(db, ids.landlord, stale.id)).student_name,
      STUDENT_NAME,
    );
    await asOwner(db);
    await apply(db, "008_contact_window.sql");
    assert.equal((await seen(db, ids.landlord, stale.id)).student_name, null);
  });

  await db.close();
});
