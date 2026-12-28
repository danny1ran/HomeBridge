// 009_landlord_identity.sql: the student learns who she is being sent to meet,
// under the same clause and the same clock that govern what he learns of her.
//
// Every assertion here is written twice where it can be: once against 001 to
// 008 in its open state, so the absence four rounds left is on the record, and
// once against 001 to 009 in its closed state. The point of the second half of
// this file is the MIRROR: the two gates are asserted to agree on the same
// booking in every one of the six states, so the pair cannot drift apart
// without a test failing.
//
// The database is shaped like a Supabase project and not like a bare
// PostgreSQL, including the default privileges block, because without it a
// test of the EXECUTE grants passes while the real project is wide open.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const ids = {
  landlord: "70000000-0000-4000-8000-000000000001",
  student: "70000000-0000-4000-8000-000000000002",
  bystander: "70000000-0000-4000-8000-000000000003",
};
const LANDLORD_NAME = "Fictional Owner Tran";
const STUDENT_NAME = "Mai Fictional Nguyen";
const THROUGH_008 = [
  "001_homebridge.sql",
  "002_integrity.sql",
  "003_coordinates.sql",
  "004_booking_snapshot.sql",
  "005_notifications.sql",
  "006_pin_required.sql",
  "007_contact_retention.sql",
  "008_contact_window.sql",
];
const THROUGH_009 = [...THROUGH_008, "009_landlord_identity.sql"];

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
const asAnon = (db: PGlite) => as(db, "", "anon");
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
  const names: Record<string, string> = {
    landlord: LANDLORD_NAME,
    student: STUDENT_NAME,
    bystander: "Someone Else Entirely",
  };
  for (const [key, id] of Object.entries(ids))
    await db.query(`insert into auth.users values($1,$2,$3)`, [
      id,
      `${key}@example.invalid`,
      JSON.stringify({
        full_name: names[key],
        role: key === "landlord" ? "landlord" : "student",
      }),
    ]);
  return db;
}

async function seedProperty(
  db: PGlite,
  title = "Room above the fictional bakery",
) {
  await as(db, ids.landlord);
  return (await scalar(
    db,
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
     values($1,$2,'A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
    [ids.landlord, title],
  )) as string;
}

/**
 * One booking in whichever of the six states the case needs. Lifted from
 * tests/contact-window.test.ts so the two files exercise the same clock: the
 * slot is created in the future, because manage_slot() refuses any other kind,
 * and is then dated into the past with a direct UPDATE as the owning role.
 * That is the clock moving, not a privilege the product grants anybody. Each
 * call must use a different `at`, because 002's exclusion constraint refuses
 * two live slots whose ranges overlap on one property.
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

test("the absence, on 001 to 008, so the thing this closes is on the record", async (t) => {
  const db = await freshDatabase(THROUGH_008);
  const property = await seedProperty(db);
  const { id } = await booking(db, property, { at: -10 });

  await t.test("he reads her name, she reads no name of his", async () => {
    assert.equal((await seen(db, ids.landlord, id)).student_name, STUDENT_NAME);
    const hers = await seen(db, ids.student, id);
    // Not null: absent. The projection has no such key at all.
    assert.equal("landlord_name" in hers, false);
    assert.equal("landlord_email" in hers, false);
  });

  await t.test("and there is nowhere else for her to look", async () => {
    await as(db, ids.student);
    assert.deepEqual(
      (
        await db.query(
          `select full_name,email from public.profiles where id=$1`,
          [ids.landlord],
        )
      ).rows,
      [],
    );
    await assert.rejects(
      db.query(`select * from public.listing_owner($1)`, [property]),
      /listing_owner/,
      "the public tier does not exist before 009 either",
    );
  });
  await db.close();
});

test("009: his identity, to her, through the window", async (t) => {
  const db = await freshDatabase(THROUGH_009);
  const property = await seedProperty(db);

  await t.test(
    "a viewing still to come gives her his name and email",
    async () => {
      const { id } = await booking(db, property, { at: -10 });
      const row = await seen(db, ids.student, id);
      assert.equal(row.status, "confirmed");
      assert.equal(row.landlord_name, LANDLORD_NAME);
      assert.equal(row.landlord_email, "landlord@example.invalid");
      assert.equal(row.landlord_contact_withdrawn, false);
      assert.equal(row.landlord_contact_withdrawn_reason, null);
      assert.ok(row.landlord_contact_until, "a window end is given up front");
    },
  );

  await t.test(
    "still there two and four days after it ended, completed or not",
    async () => {
      for (const complete of [false, true]) {
        const { id } = await booking(db, property, {
          at: complete ? 2 : 4,
          complete,
        });
        const row = await seen(db, ids.student, id);
        assert.equal(row.status, complete ? "completed" : "confirmed");
        assert.equal(row.landlord_name, LANDLORD_NAME);
        assert.equal(row.landlord_contact_withdrawn, false);
      }
    },
  );

  await t.test(
    "90 days past its slot and never completed, withheld",
    async () => {
      const { id } = await booking(db, property, { at: 90 });
      const row = await seen(db, ids.student, id);
      // The status is the point, exactly as in 008: nothing moved it out of
      // confirmed, and not pressing Complete buys her nothing either.
      assert.equal(row.status, "confirmed");
      assert.equal(row.landlord_name, null);
      assert.equal(row.landlord_email, null);
      assert.equal(row.landlord_contact_withdrawn, true);
      assert.equal(row.landlord_contact_withdrawn_reason, "retention_elapsed");
      assert.equal(row.landlord_contact_until, null);
    },
  );

  await t.test("the boundary falls on the 30th day, not near it", async () => {
    const inside = await booking(db, property, { at: 29, complete: true });
    const outside = await booking(db, property, { at: 31, complete: true });
    assert.equal(
      (await seen(db, ids.student, inside.id)).landlord_name,
      LANDLORD_NAME,
    );
    assert.equal((await seen(db, ids.student, outside.id)).landlord_name, null);
  });

  await t.test(
    "cancellation withdraws him at once, and says which",
    async () => {
      const { id } = await booking(db, property, { at: -40, cancel: true });
      const row = await seen(db, ids.student, id);
      assert.equal(row.landlord_name, null);
      assert.equal(row.landlord_email, null);
      assert.equal(row.landlord_contact_withdrawn, true);
      assert.equal(row.landlord_contact_withdrawn_reason, "cancelled");
      assert.equal(row.landlord_contact_until, null);
    },
  );

  await t.test("he keeps his own copy in every state", async () => {
    const cases: { at: number; complete?: boolean; cancel?: boolean }[] = [
      { at: -11 },
      { at: 92 },
      { at: 96, complete: true },
      { at: -21, cancel: true },
    ];
    for (const opts of cases) {
      const { id } = await booking(db, property, opts);
      const row = await seen(db, ids.landlord, id);
      assert.equal(row.landlord_name, LANDLORD_NAME);
      assert.equal(row.landlord_email, "landlord@example.invalid");
    }
  });
  await db.close();
});

test("009: the mirror holds in all six states", async (t) => {
  // The claim this round rests on is not "she can see a name" but "the two
  // sides are governed by one clause". Asserted directly: on the same booking,
  // the student's gate and the landlord's gate agree on withdrawn, on reason
  // and on until, and each party reads their own identity whatever the gates
  // say.
  const db = await freshDatabase(THROUGH_009);
  const property = await seedProperty(db);
  const states: [
    string,
    { at: number; complete?: boolean; cancel?: boolean },
  ][] = [
    ["confirmed, still to come", { at: -10 }],
    ["confirmed, ended inside the window", { at: 3 }],
    ["confirmed, ended long ago, never completed", { at: 90 }],
    ["completed, inside the window", { at: 5, complete: true }],
    ["completed, long past the window", { at: 95, complete: true }],
    ["cancelled", { at: -20, cancel: true }],
  ];
  for (const [label, opts] of states)
    await t.test(label, async () => {
      const { id } = await booking(db, property, opts);
      for (const viewer of [ids.student, ids.landlord]) {
        const row = await seen(db, viewer, id);
        assert.equal(
          row.landlord_contact_withdrawn,
          row.student_contact_withdrawn,
          "the two gates must agree on whether contact is withdrawn",
        );
        assert.equal(
          row.landlord_contact_withdrawn_reason,
          row.student_contact_withdrawn_reason,
          "and on why",
        );
        assert.equal(
          row.landlord_contact_until,
          row.student_contact_until,
          "and on when the window closes",
        );
      }
      // Each party always reads their own, whatever the gates say.
      assert.equal(
        (await seen(db, ids.student, id)).student_name,
        STUDENT_NAME,
      );
      assert.equal(
        (await seen(db, ids.landlord, id)).landlord_name,
        LANDLORD_NAME,
      );
      // And the other's identity is readable exactly when the gate says so.
      const hers = await seen(db, ids.student, id);
      const his = await seen(db, ids.landlord, id);
      assert.equal(
        hers.landlord_name === null,
        hers.landlord_contact_withdrawn === true,
      );
      assert.equal(
        his.student_name === null,
        his.student_contact_withdrawn === true,
      );
    });
  await db.close();
});

test("009: the public tier before booking", async (t) => {
  const db = await freshDatabase(THROUGH_009);
  const active = await seedProperty(db);

  await t.test(
    "a visitor who has not signed in reads a first word, a month and a count",
    async () => {
      await asAnon(db);
      const rows = (
        await db.query<Record<string, unknown>>(
          `select * from public.listing_owner($1)`,
          [active],
        )
      ).rows;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].given_name, "Fictional");
      assert.ok(rows[0].member_since, "an account month is given");
      assert.equal(rows[0].active_listings, 1);
      // What it must never carry. Asserted on the key set and not on a value,
      // because a null email today is one ALTER away from a real one.
      assert.deepEqual(Object.keys(rows[0]).sort(), [
        "active_listings",
        "given_name",
        "member_since",
      ]);
    },
  );

  await t.test("the surname is not in it", async () => {
    await asAnon(db);
    const name = await scalar(
      db,
      `select given_name from public.listing_owner($1)`,
      [active],
    );
    assert.equal(name, "Fictional");
    assert.equal(LANDLORD_NAME.includes(name as string), true);
    assert.notEqual(name, LANDLORD_NAME);
  });

  await t.test(
    "the count follows the listings, and counts only active ones",
    async () => {
      const second = await seedProperty(
        db,
        "Second fictional room, same owner",
      );
      await asAnon(db);
      assert.equal(
        await scalar(
          db,
          `select active_listings from public.listing_owner($1)`,
          [active],
        ),
        2,
      );
      await as(db, ids.landlord);
      await db.query(
        `update public.properties set status='unavailable' where id=$1`,
        [second],
      );
      await asAnon(db);
      assert.equal(
        await scalar(
          db,
          `select active_listings from public.listing_owner($1)`,
          [active],
        ),
        1,
      );
    },
  );

  await t.test(
    "a retired listing's owner is not walkable by a stranger",
    async () => {
      const retired = await seedProperty(
        db,
        "A fictional room taken off the site",
      );
      await as(db, ids.landlord);
      await db.query(
        `update public.properties set status='unavailable' where id=$1`,
        [retired],
      );
      // SECURITY DEFINER means row-level security does not run inside the
      // function, so this is the arm that had to be repeated by hand. A stranger
      // and a signed-in bystander both get nothing.
      await asAnon(db);
      assert.deepEqual(
        (await db.query(`select * from public.listing_owner($1)`, [retired]))
          .rows,
        [],
      );
      await as(db, ids.bystander);
      assert.deepEqual(
        (await db.query(`select * from public.listing_owner($1)`, [retired]))
          .rows,
        [],
      );
      // The owner still sees his own, and so does a student who booked there
      // before it was retired.
      await as(db, ids.landlord);
      assert.equal(
        (await db.query(`select * from public.listing_owner($1)`, [retired]))
          .rows.length,
        1,
      );
    },
  );

  await t.test(
    "a student who has booked keeps the public tier after the listing is retired",
    async () => {
      const property = await seedProperty(db, "A fictional room she booked at");
      await booking(db, property, { at: -15 });
      await as(db, ids.landlord);
      await db.query(
        `update public.properties set status='unavailable' where id=$1`,
        [property],
      );
      await as(db, ids.student);
      assert.equal(
        await scalar(db, `select given_name from public.listing_owner($1)`, [
          property,
        ]),
        "Fictional",
      );
      await as(db, ids.bystander);
      assert.deepEqual(
        (await db.query(`select * from public.listing_owner($1)`, [property]))
          .rows,
        [],
      );
    },
  );

  await t.test(
    "a nonexistent property is no rows and not an error",
    async () => {
      await asAnon(db);
      assert.deepEqual(
        (
          await db.query(`select * from public.listing_owner($1)`, [
            "70000000-0000-4000-8000-0000000000ff",
          ])
        ).rows,
        [],
      );
    },
  );
  await db.close();
});

test("009: the grants on what it added, read back from the catalogue", async (t) => {
  const db = await freshDatabase(THROUGH_009);

  await t.test(
    "listing_owner is reachable by anon, as the public tier needs",
    async () => {
      await asOwner(db);
      assert.equal(
        await scalar(
          db,
          `select has_function_privilege('anon','public.listing_owner(uuid)','execute')`,
        ),
        true,
      );
      assert.equal(
        await scalar(
          db,
          `select has_function_privilege('authenticated','public.listing_owner(uuid)','execute')`,
        ),
        true,
      );
    },
  );

  await t.test(
    "my_appointments is still shut to anon after the rewrite",
    async () => {
      // create or replace keeps the existing ACL, but 007's whole point was that
      // this is the kind of thing nobody checks, so it is checked.
      await asOwner(db);
      assert.equal(
        await scalar(
          db,
          `select has_function_privilege('anon','public.my_appointments()','execute')`,
        ),
        false,
      );
    },
  );

  await t.test("and an anon caller really cannot reach it", async () => {
    await asAnon(db);
    await assert.rejects(
      db.query(`select public.my_appointments()`),
      /permission denied/i,
    );
  });
  await db.close();
});

test("009: the ways round the new projection, checked rather than assumed", async (t) => {
  const db = await freshDatabase(THROUGH_009);
  const property = await seedProperty(db);

  await t.test(
    "she cannot read his profile row directly, window or no window",
    async () => {
      await booking(db, property, { at: -10 });
      await as(db, ids.student);
      assert.deepEqual(
        (
          await db.query(
            `select full_name,email from public.profiles where id=$1`,
            [ids.landlord],
          )
        ).rows,
        [],
      );
    },
  );

  await t.test(
    "a bystander with no booking reads nothing about either party",
    async () => {
      await as(db, ids.bystander);
      const rows = (await scalar(
        db,
        `select public.my_appointments()`,
      )) as unknown[];
      assert.deepEqual(rows, []);
    },
  );

  await t.test(
    "she cannot push the slot out to keep his details alive",
    async () => {
      const { slot } = await booking(db, property, { at: -60 });
      await as(db, ids.student);
      await assert.rejects(
        db.query(
          `select public.manage_slot($1,now()+interval '300 days',now()+interval '300 days 30 minutes','in-person',null,$2)`,
          [property, slot],
        ),
        /Not permitted/,
      );
    },
  );

  await t.test(
    "rebooking the same listing does not reopen a withdrawn window",
    async () => {
      // The gate is per booking and reads that booking's own slot, so a new
      // booking cannot resurrect the old one's details.
      const stale = await booking(db, property, { at: 120 });
      assert.equal((await seen(db, ids.student, stale.id)).landlord_name, null);
      const fresh = await booking(db, property, { at: -5 });
      assert.equal(
        (await seen(db, ids.student, fresh.id)).landlord_name,
        LANDLORD_NAME,
      );
      assert.equal(
        (await seen(db, ids.student, stale.id)).landlord_name,
        null,
        "the old booking is still withheld",
      );
    },
  );
  await db.close();
});
