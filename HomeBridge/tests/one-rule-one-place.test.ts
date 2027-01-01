// 015_one_rule_one_place.sql: three rules that were written down twice are
// written down once, and this file is the thing that fails if any of them goes
// back to being written down twice.
//
// The round before this one pinned its copy of the retention clause with a
// test that read two FILES and compared a substring. That is better than a
// comment asking the reader to be careful, and it has a hole: it can only see
// the files it was told to read, so the day somebody adds a fourth copy in a
// fifteenth migration it passes. Everything here reads the CATALOG of a
// database with every migration applied instead: pg_get_functiondef() for
// every function in the public schema, and pg_get_expr() for the policies. A
// fourth copy anywhere fails the first test in part B.
//
// Three of the four groups also do the same thing twice over: they assert the
// shape, and then they MOVE the single definition and assert that every
// surface moved with it. A shared expression that is really shared changes
// everywhere at once; two copies that merely agree today do not.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const ids = {
  landlord: "80000000-0000-4000-8000-000000000001",
  student: "80000000-0000-4000-8000-000000000002",
  bystander: "80000000-0000-4000-8000-000000000003",
  other: "80000000-0000-4000-8000-000000000004",
};
const THROUGH_013 = [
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
];
const THROUGH_014 = [...THROUGH_013, "015_one_rule_one_place.sql"];

const migration = (file: string) =>
  readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");
const apply = async (db: PGlite, file: string) =>
  db.exec(await migration(file));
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

/**
 * A database shaped like a Supabase project, including the default privileges,
 * because without them every EXECUTE assertion here passes while a real
 * project hands the function to anon. storage.objects is a stand-in with the
 * three columns this product's policies read, and authenticated is granted
 * INSERT on it so that a refusal in these tests is the POLICY refusing and not
 * a missing grant.
 */
async function freshDatabase(through: string[]) {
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
  for (const file of through) await apply(db, file);
  const names: Record<string, string> = {
    landlord: "Fictional Owner Tran",
    student: "Mai Fictional Nguyen",
    bystander: "Someone Else Entirely",
    other: "Second Fictional Owner",
  };
  for (const [key, id] of Object.entries(ids))
    await db.query(`insert into auth.users values($1,$2,$3)`, [
      id,
      `${key}@example.invalid`,
      JSON.stringify({
        full_name: names[key],
        role: key === "student" || key === "bystander" ? "student" : "landlord",
      }),
    ]);
  return db;
}

async function seedProperty(
  db: PGlite,
  owner = ids.landlord,
  title = "Room above the fictional bakery",
  status = "active",
) {
  await as(db, owner);
  const id = (await scalar(
    db,
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
     values($1,$2,'A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
    [owner, title],
  )) as string;
  if (status !== "active") {
    await asOwner(db);
    await db.query(`update public.properties set status=$2 where id=$1`, [
      id,
      status,
    ]);
    await as(db, owner);
  }
  return id;
}

/** Lifted from tests/landlord-identity.test.ts so both files move one clock. */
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

const functionsHolding = async (db: PGlite, needle: string) =>
  (
    await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public' and p.prokind='f'
         and p.prolang <> (select oid from pg_language where lanname='c')
         and pg_get_functiondef(p.oid) like '%'||$1||'%' order by 1`,
      [needle],
    )
  ).rows.map((r) => r.proname);
const definitionOf = async (db: PGlite, name: string) =>
  (await scalar(
    db,
    `select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname=$1`,
    [name],
  )) as string;
const policyExpression = async (db: PGlite, name: string) =>
  (await scalar(
    db,
    `select coalesce(pg_get_expr(polqual,polrelid),pg_get_expr(polwithcheck,polrelid))
      from pg_policy where polname=$1`,
    [name],
  )) as string;

// =============================================================================
// A. One visibility rule, and a test that fails the moment the two disagree.
// =============================================================================
test("A. the listing visibility rule exists in one place", async (t) => {
  const db = await freshDatabase(THROUGH_014);

  await t.test("the policy and the function both call it", async () => {
    assert.equal(
      await policyExpression(db, "property_read"),
      "property_visible(status, landlord_id, id)",
    );
    const owner = await definitionOf(db, "listing_owner");
    assert.match(
      owner,
      /public\.property_visible\(p\.status,p\.landlord_id,p\.id\)/,
    );
  });

  await t.test(
    "and neither of them still spells the three arms out",
    async () => {
      const owner = await definitionOf(db, "listing_owner");
      // The count of a landlord's live listings is a different rule and stays
      // where 009 put it; what must be gone is the three-arm gate.
      assert.equal(/has_booking/.test(owner), false);
      assert.equal(/p\.status\s*=\s*'active'/.test(owner), false);
      assert.equal(/landlord_id\s*=\s*auth\.uid\(\)/.test(owner), false);
      assert.equal(
        /auth\.uid\(\)/.test(await policyExpression(db, "property_read")),
        false,
      );
      // The expression itself is somewhere, and there is one of it.
      assert.deepEqual(
        await functionsHolding(db, "public.has_booking(p_property)"),
        ["property_visible"],
      );
    },
  );

  await t.test(
    "009's reason for the copy is quoted in 014 rather than contradicted",
    async () => {
      const sql = await migration("015_one_rule_one_place.sql");
      assert.match(sql, /SECURITY DEFINER/);
      assert.match(sql, /infinite recursion in a policy/);
      // The pin that used to sit here read 015's own `--` comment and asserted
      // the sentence "no way to reference a policy's expression". It guarded
      // nothing a person or a process can reach, and it was not even the only
      // guard on those bytes: tests/migration-digests.json freezes 001 to 018
      // by sha256, so ANY byte change to a comment in 015 already fails "and
      // 001 to 017 are untouched". Measured as probe M1 in
      // make-it-work/pins2-evidence: rewording exactly those words turned the
      // digest red and this comment pin red together. Two reds for one change,
      // and this one's name pointed at the wrong thing. Removed, not replaced.
    },
  );

  await t.test(
    "the two agree on every case: active, own, retired, booked, third party",
    async () => {
      const active = await seedProperty(db, ids.landlord);
      const retired = await seedProperty(
        db,
        ids.landlord,
        "A fictional room taken off the market",
        "archived",
      );
      const theirs = await seedProperty(
        db,
        ids.other,
        "A room belonging to somebody else",
      );
      const theirsRetired = await seedProperty(
        db,
        ids.other,
        "Somebody else's retired room",
        "archived",
      );
      // Booked AND then taken off the market, so that the third arm is the
      // only thing that can make it visible to the student. Without it the
      // cases below would all be answerable from status alone.
      const bookedThenArchived = await seedProperty(
        db,
        ids.landlord,
        "A fictional room she has already booked",
      );
      await booking(db, bookedThenArchived, { at: -3 });
      await asOwner(db);
      await db.query(
        `update public.properties set status='archived' where id=$1`,
        [bookedThenArchived],
      );

      const canSelect = async (viewer: string, id: string, role?: string) => {
        await as(db, viewer, role);
        return (
          (await scalar(
            db,
            `select count(*)::int from public.properties where id=$1`,
            [id],
          )) === 1
        );
      };
      const ownerVisible = async (
        viewer: string,
        id: string,
        role?: string,
      ) => {
        await as(db, viewer, role);
        return (
          (await scalar(
            db,
            `select count(*)::int from public.listing_owner($1)`,
            [id],
          )) === 1
        );
      };
      const cases: [string, string, string | undefined][] = [
        [ids.landlord, active, undefined],
        [ids.landlord, retired, undefined],
        [ids.landlord, theirs, undefined],
        [ids.landlord, theirsRetired, undefined],
        [ids.student, active, undefined],
        [ids.student, retired, undefined],
        [ids.student, bookedThenArchived, undefined],
        [ids.bystander, active, undefined],
        [ids.bystander, retired, undefined],
        [ids.bystander, bookedThenArchived, undefined],
        [ids.landlord, bookedThenArchived, undefined],
        ["", bookedThenArchived, "anon"],
        [ids.other, theirsRetired, undefined],
        ["", active, "anon"],
        ["", retired, "anon"],
      ];
      for (const [viewer, id, role] of cases) {
        const policy = await canSelect(viewer, id, role);
        const fn = await ownerVisible(viewer, id, role);
        assert.equal(
          fn,
          policy,
          `the policy says ${policy} and listing_owner says ${fn} for ${viewer || "anon"} on ${id}`,
        );
      }
      // Not a tautology: the cases are not all the same answer.
      assert.equal(await canSelect(ids.bystander, retired), false);
      assert.equal(await canSelect(ids.landlord, retired), true);
      assert.equal(await ownerVisible(ids.student, bookedThenArchived), true);
      assert.equal(
        await ownerVisible(ids.bystander, bookedThenArchived),
        false,
      );
    },
  );

  await t.test(
    "MOVING the one definition moves both surfaces at once",
    async () => {
      const retired = await seedProperty(
        db,
        ids.landlord,
        "A room for the drift test",
        "archived",
      );
      await as(db, ids.bystander);
      const before = {
        policy: await scalar(
          db,
          `select count(*)::int from public.properties where id=$1`,
          [retired],
        ),
        fn: await scalar(
          db,
          `select count(*)::int from public.listing_owner($1)`,
          [retired],
        ),
      };
      assert.deepEqual(before, { policy: 0, fn: 0 });
      // One function body, changed once, in the only place the rule lives.
      await asOwner(db);
      await db.exec(
        `create or replace function public.property_visible(p_status text, p_landlord uuid, p_property uuid)
          returns boolean language sql stable set search_path = '' as $$ select true $$;`,
      );
      await as(db, ids.bystander);
      assert.deepEqual(
        {
          policy: await scalar(
            db,
            `select count(*)::int from public.properties where id=$1`,
            [retired],
          ),
          fn: await scalar(
            db,
            `select count(*)::int from public.listing_owner($1)`,
            [retired],
          ),
        },
        { policy: 1, fn: 1 },
        "both the policy and the SECURITY DEFINER function must follow the one definition",
      );
      await asOwner(db);
      await apply(db, "015_one_rule_one_place.sql");
      await as(db, ids.bystander);
      assert.equal(
        await scalar(db, `select count(*)::int from public.listing_owner($1)`, [
          retired,
        ]),
        0,
        "and re-applying 014 must put the rule back",
      );
    },
  );
  await db.close();
});

// =============================================================================
// B. One retention rule. The number 30 exists once in the whole schema.
// =============================================================================
test("B. the 30-day retention rule exists in one place", async (t) => {
  const db = await freshDatabase(THROUGH_014);

  await t.test(
    "exactly one function in the public schema holds the arithmetic",
    async () => {
      assert.deepEqual(await functionsHolding(db, "interval '30 days'"), [
        "contact_until",
      ]);
    },
  );

  await t.test("the three that held a copy hold a call instead", async () => {
    for (const name of [
      "my_appointments",
      "my_account_events",
      "booking_contact_open",
    ]) {
      const def = await definitionOf(db, name);
      assert.equal(
        /interval '30 days'/.test(def),
        false,
        `${name} still derives the window itself`,
      );
      assert.match(
        def,
        /public\.contact_(open|until)\(/,
        `${name} does not call the one gate`,
      );
    }
  });

  await t.test("and 009's argument against a helper is honoured", async () => {
    // 009 refuses a helper that takes a SIDE. contact_open() does not know
    // which side is asking, and the two halves that differ are still written
    // out side by side, which is the thing 009 asked for.
    const def = await definitionOf(db, "my_appointments");
    assert.match(
      def,
      /b\.student_id=auth\.uid\(\) or public\.contact_open\(b\.status,s\.end_time\)/,
    );
    assert.match(
      def,
      /p\.landlord_id=auth\.uid\(\) or public\.contact_open\(b\.status,s\.end_time\)/,
    );
    assert.equal(/contact_open\([^)]*auth\.uid/.test(def), false);
    const sql = await migration("015_one_rule_one_place.sql");
    assert.match(sql, /009 refuses a helper/);
  });

  await t.test(
    "nothing but the owner's own functions may call the gate",
    async () => {
      for (const sig of [
        "public.contact_until(timestamptz)",
        "public.contact_open(text,timestamptz)",
      ])
        for (const role of ["anon", "authenticated"])
          assert.equal(
            await scalar(db, `select has_function_privilege($1,$2,'execute')`, [
              role,
              sig,
            ]),
            false,
            `${role} may execute ${sig}`,
          );
      // And the three that do the asking are reachable exactly as before.
      assert.equal(
        await scalar(
          db,
          `select has_function_privilege('authenticated','public.my_appointments()','execute')`,
        ),
        true,
      );
      assert.equal(
        await scalar(
          db,
          `select has_function_privilege('anon','public.property_visible(text,uuid,uuid)','execute')`,
        ),
        true,
      );
    },
  );
  await db.close();
});

test("B. and it answers exactly what three files answered before it", async (t) => {
  // The strongest claim this round makes about part B: the behaviour did not
  // change. Proven by reading every projection in all six booking states on a
  // database through 013, applying 014 to THAT SAME DATABASE, and comparing
  // the two character for character.
  const db = await freshDatabase(THROUGH_013);
  const property = await seedProperty(db);
  const states: [
    string,
    { at: number; complete?: boolean; cancel?: boolean },
  ][] = [
    ["upcoming", { at: -4 }],
    ["ended yesterday", { at: 1 }],
    ["ended yesterday, completed", { at: 2, complete: true }],
    ["ended 29 days ago", { at: 29 }],
    ["ended 31 days ago", { at: 31 }],
    ["cancelled", { at: -40, cancel: true }],
    ["cancelled and long past", { at: 60, cancel: true }],
  ];
  const made: Record<string, string> = {};
  for (const [label, opts] of states)
    made[label] = (await booking(db, property, opts)).id;
  const archived = await seedProperty(
    db,
    ids.landlord,
    "A fictional room taken off the market",
    "archived",
  );

  const snapshot = async () => {
    const out: Record<string, unknown> = {};
    for (const viewer of ["landlord", "student"] as const) {
      await as(db, ids[viewer]);
      out[`${viewer}:appointments`] = await scalar(
        db,
        `select public.my_appointments()`,
      );
      out[`${viewer}:events`] = await scalar(
        db,
        `select public.my_account_events()`,
      );
    }
    await as(db, ids.student);
    for (const [label, id] of Object.entries(made))
      out[`gate:${label}`] = await scalar(
        db,
        `select public.booking_contact_open($1)`,
        [id],
      );
    // listing_owner() is restated by 014 as well, so its three columns are
    // snapshotted beside the gates: the round must not quietly change what a
    // student reads about the person she is being sent to meet.
    for (const [viewer, role] of [
      [ids.student, undefined],
      [ids.bystander, undefined],
      [ids.landlord, undefined],
      ["", "anon"],
    ] as const) {
      await as(db, viewer, role);
      out[`owner:${viewer || "anon"}`] = (
        await db.query(`select * from public.listing_owner($1)`, [property])
      ).rows;
      out[`owner:${viewer || "anon"}:archived`] = (
        await db.query(`select * from public.listing_owner($1)`, [archived])
      ).rows;
    }
    return JSON.stringify(out, null, 1);
  };

  const before = await snapshot();
  await asOwner(db);
  await apply(db, "015_one_rule_one_place.sql");
  const after = await snapshot();

  await t.test("every projection is identical", () => {
    assert.equal(after, before);
  });
  await t.test("and the snapshot is not empty or all alike", () => {
    assert.match(before, /"student_name": "Mai Fictional Nguyen"/);
    assert.match(before, /"student_name": null/);
    assert.match(before, /retention_elapsed/);
    assert.match(before, /"gate:upcoming": true/);
    assert.match(before, /"gate:ended 31 days ago": false/);
    assert.match(before, /"gate:cancelled": false/);
    assert.match(before, /"gate:ended 29 days ago": true/);
    assert.match(before, /"owner:anon:archived": \[\]/);
    assert.match(before, /"given_name": "Fictional"/);
  });

  await t.test(
    "and MOVING the one definition moves all three surfaces together",
    async () => {
      await asOwner(db);
      await db.exec(
        `create or replace function public.contact_until(p_end timestamptz) returns timestamptz
          language sql stable set search_path = '' as $$ select p_end+interval '1 day' $$;`,
      );
      await as(db, ids.landlord);
      const appts = (await scalar(
        db,
        `select public.my_appointments()`,
      )) as Record<string, unknown>[];
      const at29 = appts.find((r) => r.id === made["ended 29 days ago"])!;
      assert.equal(
        at29.student_name,
        null,
        "my_appointments must follow the one definition",
      );
      assert.equal(at29.student_contact_withdrawn_reason, "retention_elapsed");
      const events = (await scalar(
        db,
        `select public.my_account_events()`,
      )) as Record<string, unknown>[];
      assert.equal(
        events.filter(
          (e) =>
            e.recorded === false && e.booking_id === made["ended 29 days ago"],
        ).length,
        1,
        "my_account_events must follow the one definition",
      );
      assert.equal(
        await scalar(db, `select public.booking_contact_open($1)`, [
          made["ended 29 days ago"],
        ]),
        false,
        "the thread gate must follow the one definition",
      );
      await asOwner(db);
      await apply(db, "015_one_rule_one_place.sql");
      await as(db, ids.landlord);
      assert.equal(
        await scalar(db, `select public.booking_contact_open($1)`, [
          made["ended 29 days ago"],
        ]),
        true,
        "and re-applying 014 must put the window back",
      );
    },
  );
  await db.close();
});

// =============================================================================
// C. The bucket, which was the security hole of the three.
// =============================================================================
test("C. the bucket takes an object only under a listing you own", async (t) => {
  const db = await freshDatabase(THROUGH_014);
  const mine = await seedProperty(db);
  const theirs = await seedProperty(
    db,
    ids.other,
    "A room belonging to somebody else",
  );
  const u = () => crypto.randomUUID();
  const upload = async (who: string, name: string, role?: string) => {
    await as(db, who, role);
    try {
      await db.query(
        `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
        [name],
      );
      return true;
    } catch {
      return false;
    }
  };

  await t.test("the policy asks one function", async () => {
    assert.equal(
      await policyExpression(db, "property_image_upload"),
      "((bucket_id = 'property-images'::text) AND (my_role() = 'landlord'::text) AND listing_image_writable(name))",
    );
  });

  await t.test("what it accepts and what it refuses", async () => {
    assert.equal(
      await upload(ids.landlord, `${ids.landlord}/${mine}/${u()}.png`),
      true,
      "a landlord's own listing, named the way the product names it",
    );
    for (const [label, name] of [
      ["a folder that is no listing", `${ids.landlord}/scratch/${u()}.png`],
      ["another owner's listing id", `${ids.landlord}/${theirs}/${u()}.png`],
      ["a listing that does not exist", `${ids.landlord}/${u()}/${u()}.png`],
      ["a name of the uploader's choosing", `${ids.landlord}/${mine}/mine.png`],
      ["a text file", `${ids.landlord}/${mine}/${u()}.txt`],
      ["an extra folder deep", `${ids.landlord}/${mine}/${u()}/${u()}.png`],
      ["the top of the bucket", `${u()}.png`],
      ["somebody else's folder", `${ids.other}/${theirs}/${u()}.png`],
    ] as const)
      assert.equal(await upload(ids.landlord, name), false, label);
    assert.equal(
      await upload(ids.student, `${ids.student}/${mine}/${u()}.png`),
      false,
      "a student, as 001 already refused",
    );
    assert.equal(
      await upload("", `${ids.landlord}/${mine}/${u()}.png`, "anon"),
      false,
      "anon, as 001 already refused",
    );
  });

  await t.test("and it is bounded: twenty-four to a listing", async () => {
    let accepted = 1;
    for (let i = 0; i < 40; i++)
      if (await upload(ids.landlord, `${ids.landlord}/${mine}/${u()}.png`))
        accepted++;
    assert.equal(accepted, 24);
    // Per listing and not per account, which is the honest limit of it.
    const second = await seedProperty(
      db,
      ids.landlord,
      "A second fictional room",
    );
    assert.equal(
      await upload(ids.landlord, `${ids.landlord}/${second}/${u()}.png`),
      true,
    );
  });

  await t.test(
    "the helper answers about the caller and nobody else",
    async () => {
      await as(db, ids.other);
      assert.equal(
        await scalar(db, `select public.listing_image_writable($1)`, [
          `${ids.landlord}/${mine}/${crypto.randomUUID()}.png`,
        ]),
        false,
      );
      for (const role of ["anon"])
        assert.equal(
          await scalar(db, `select has_function_privilege($1,$2,'execute')`, [
            role,
            "public.listing_image_writable(text)",
          ]),
          false,
          `${role} may execute the helper`,
        );
    },
  );

  await t.test(
    "nothing here weakened what 001 and 008 already did",
    async () => {
      const policies = (
        await db.query<{ polname: string }>(
          `select polname from pg_policy p join pg_class c on c.oid=p.polrelid
            join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='storage' and c.relname='objects' order by 1`,
        )
      ).rows.map((r) => r.polname);
      assert.deepEqual(policies, [
        "property_image_read",
        "property_image_remove",
        "property_image_upload",
      ]);
      // 008's select policy is what makes removing a photo work at all, and
      // this file must not be the thing that takes it away again.
      assert.match(
        await policyExpression(db, "property_image_read"),
        /foldername/,
      );
    },
  );

  await t.test(
    "the file says what it did NOT close, including the design that would",
    async () => {
      const sql = await migration("015_one_rule_one_place.sql");
      assert.match(sql, /It does not shut it/);
      assert.match(sql, /reserved_at/);
      // Two pins are gone from here, both of them reads of 015's own prose:
      // "CANNOT: require that the object be attached" and "THE PREMISE THAT
      // THIS NEEDS A SERVICE-ROLE KEY". Same reason as the one above: the
      // digest manifest already fails on any byte change to 015 (probe M1),
      // so these could only ever fire second, under a name that described a
      // sentence rather than a rule. The two that remain above are left
      // because they are shorter than the measured population and because
      // `reserved_at` names a column, not a sentence; they are the same hazard
      // at a smaller size and a later round should decide whether a migration
      // deserves prose pins at all.
      //
      // What the second of them was really about IS still asserted, below and
      // at runtime: the role appears once, in 010's own revoke loop.
      assert.deepEqual(sql.match(/service_role/g), ["service_role"]);
    },
  );
  await db.close();
});

// =============================================================================
// D. What 014 did not and must not do.
// =============================================================================
test("D. 014 adds nothing and takes nothing away", async (t) => {
  const sql = await migration("015_one_rule_one_place.sql");

  await t.test("no table, no column, no grant to anon on a table", () => {
    assert.equal(/create table/i.test(sql), false);
    assert.equal(/alter table/i.test(sql.replace(/^--.*$/gm, "")), false);
    assert.equal(/\binsert into\b/i.test(sql.replace(/^--.*$/gm, "")), false);
    assert.equal(/grant .* on table/i.test(sql), false);
  });

  await t.test("and the schema after it has what it had before", async () => {
    const before = await freshDatabase(THROUGH_013);
    const after = await freshDatabase(THROUGH_014);
    const shape = async (db: PGlite) =>
      JSON.stringify(
        (
          await db.query(
            `select table_name, column_name, data_type from information_schema.columns
              where table_schema='public' order by 1,2`,
          )
        ).rows,
      );
    assert.equal(await shape(after), await shape(before));
    const tableGrants = async (db: PGlite) =>
      JSON.stringify(
        (
          await db.query(
            `select grantee, table_name, privilege_type from information_schema.role_table_grants
              where table_schema='public' and grantee in ('anon','authenticated') order by 1,2,3`,
          )
        ).rows,
      );
    assert.equal(await tableGrants(after), await tableGrants(before));
    await before.close();
    await after.close();
  });

  await t.test("the load-bearing sentence is not in this file at all", () => {
    assert.equal(/who they say they are/.test(sql), false);
    assert.equal(/\u2014/.test(sql), false, "no em dashes");
    for (const word of ["erased", "destroyed", "wiped", "forgotten"])
      assert.equal(new RegExp(word, "i").test(sql), false, word);
  });
});
