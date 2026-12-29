// 011_account_log.sql: the withdrawals five migrations built become provable,
// and the product finally states its rules in words a reader can check.
//
// Two halves, matching the two halves of the round.
//
//   The log. Every assertion is written against a running database shaped like
//   a Supabase project, including the default-privileges block, because
//   without it a test of the grants passes while the real project is wide open.
//   The attacks matter more than the happy path here: a log that the wrong
//   person can read, or that its subject can edit, is worse than no log.
//
//   The page. The claims in client/src/privacy-page.tsx are read out of the
//   file and compared with the migrations, so a sentence cannot drift away
//   from the clause it describes without this file failing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const ids = {
  landlord: "a0000000-0000-4000-8000-000000000001",
  student: "a0000000-0000-4000-8000-000000000002",
  bystander: "a0000000-0000-4000-8000-000000000003",
};
const LANDLORD_NAME = "Fictional Owner Tran";
const STUDENT_NAME = "Mai Fictional Nguyen";
const THROUGH_009 = [
  "001_homebridge.sql",
  "002_integrity.sql",
  "003_coordinates.sql",
  "004_booking_snapshot.sql",
  "006_notifications.sql",
  "007_pin_required.sql",
  "008_contact_retention.sql",
  "009_contact_window.sql",
  "010_landlord_identity.sql",
];
const THROUGH_010 = [...THROUGH_009, "011_account_log.sql"];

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

async function seedProperty(db: PGlite, title = "Room above the bakery") {
  await as(db, ids.landlord);
  return (await scalar(
    db,
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
     values($1,$2,'A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
    [ids.landlord, title],
  )) as string;
}

/**
 * One booking in whichever state the case needs. Lifted unchanged from
 * tests/landlord-identity.test.ts so the two files exercise the same clock:
 * the slot is created in the future, because manage_slot() refuses any other
 * kind, then dated into the past with a direct UPDATE as the owning role. That
 * is the clock moving, not a privilege the product grants anybody.
 */
async function booking(
  db: PGlite,
  property: string,
  opts: { at: number; complete?: boolean; cancel?: boolean; by?: string },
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
  if (opts.cancel) {
    await as(db, opts.by ?? ids.student);
    await db.query(`select public.cancel_booking($1)`, [id]);
  }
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

type Event = {
  kind: string;
  reason: string | null;
  actor_role: string;
  booking_id: string | null;
  property_id: string | null;
  recorded: boolean;
  occurred_at: string;
};
const eventsFor = async (db: PGlite, viewer: string) => {
  await as(db, viewer);
  return (await scalar(db, `select public.my_account_events()`)) as Event[];
};

// =============================================================================
// The absence, so the thing this closes is on the record.
// =============================================================================
test("on 001 to 009 there is no record of any of it", async (t) => {
  const db = await freshDatabase(THROUGH_009);
  const property = await seedProperty(db);
  await booking(db, property, { at: -4, cancel: true });

  await t.test("no table and no reader", async () => {
    await asOwner(db);
    assert.equal(
      await scalar(
        db,
        `select to_regclass('public.account_events') is null::boolean`,
      ),
      true,
    );
    await as(db, ids.student);
    await assert.rejects(
      db.query(`select public.my_account_events()`),
      /my_account_events/,
    );
  });

  await t.test(
    "and the withdrawal 007 performed left nothing behind to prove it",
    async () => {
      // The booking row records that it was cancelled, which is the event. It
      // does not record that two sets of contact details stopped being
      // readable, which is the thing 007 shipped and the thing a person would
      // want to check.
      await asOwner(db);
      const columns = (
        await db.query<{ column_name: string }>(
          `select column_name from information_schema.columns
            where table_schema='public' and table_name='bookings'`,
        )
      ).rows.map((r) => r.column_name);
      assert.equal(
        columns.some((c) => c.includes("withdraw")),
        false,
      );
    },
  );
  await db.close();
});

// =============================================================================
// The shape of the log: the trap, closed structurally.
// =============================================================================
test("010: the log cannot hold what was withdrawn", async (t) => {
  const db = await freshDatabase(THROUGH_010);

  await t.test("there is no free-text column, at all", async () => {
    await asOwner(db);
    const columns = (
      await db.query<{ column_name: string; data_type: string }>(
        `select column_name, data_type from information_schema.columns
          where table_schema='public' and table_name='account_events' order by 1`,
      )
    ).rows;
    assert.deepEqual(
      columns.map((c) => c.column_name),
      [
        "actor_role",
        "booking_id",
        "id",
        "kind",
        "occurred_at",
        "property_id",
        "reason",
        "subject_id",
      ],
    );
    // Every text column is one of the three enumerations, and each of the
    // three carries a CHECK constraint naming its permitted values. A later
    // migration that adds a body column has to delete this assertion first.
    const text = columns
      .filter((c) => c.data_type === "text")
      .map((c) => c.column_name);
    assert.deepEqual(text, ["actor_role", "kind", "reason"]);
    const checks = (
      await db.query<{ def: string }>(
        `select pg_get_constraintdef(c.oid) as def from pg_constraint c
          join pg_class t on t.oid = c.conrelid
          where t.relname='account_events' and c.contype='c'`,
      )
    ).rows
      .map((r) => r.def)
      .join(" ");
    for (const column of text)
      assert.match(
        checks,
        new RegExp(column),
        `${column} must be constrained to a list of values`,
      );
  });

  await t.test(
    "and it never names the other person, not even by id",
    async () => {
      const source = (await migration("011_account_log.sql"))
        .split("\n")
        .filter((l) => !/^\s*--/.test(l))
        .join("\n");
      // bookings.student_id is readable by the landlord with no window at all,
      // which 008 reported as a remaining absence. A counterparty column here
      // would re-open it for any round that closes it.
      assert.equal(/counterparty_id/.test(source), false);
      await asOwner(db);
      const refs = (
        await db.query<{ column_name: string }>(
          `select column_name from information_schema.columns
          where table_schema='public' and table_name='account_events'
           and data_type='uuid'`,
        )
      ).rows.map((r) => r.column_name);
      assert.deepEqual(refs.sort(), [
        "booking_id",
        "id",
        "property_id",
        "subject_id",
      ]);
    },
  );
  await db.close();
});

// =============================================================================
// The attacks. A log the wrong person can read, or its subject can edit, is
// worse than no log.
// =============================================================================
test("010: the log refuses to be edited", async (t) => {
  const db = await freshDatabase(THROUGH_010);
  const property = await seedProperty(db);
  const { id } = await booking(db, property, { at: -6 });
  await asOwner(db);
  const row = (await scalar(
    db,
    `select id from public.account_events where booking_id=$1 limit 1`,
    [id],
  )) as string;

  await t.test("a signed-in person cannot insert one", async () => {
    await as(db, ids.student);
    await assert.rejects(
      db.query(
        `insert into public.account_events(subject_id,kind,actor_role) values($1,'booking_created','subject')`,
        [ids.student],
      ),
      /permission denied/,
    );
  });

  await t.test("cannot rewrite one that is inconvenient", async () => {
    await as(db, ids.landlord);
    await assert.rejects(
      db.query(
        `update public.account_events set kind='booking_cancelled' where id=$1`,
        [row],
      ),
      /permission denied/,
    );
  });

  await t.test("cannot erase one", async () => {
    await as(db, ids.student);
    await assert.rejects(
      db.query(`delete from public.account_events where id=$1`, [row]),
      /permission denied/,
    );
  });

  await t.test(
    "and cannot call the writer to forge its own history",
    async () => {
      for (const who of [ids.student, ids.landlord])
        await assert.rejects(
          (async () => {
            await as(db, who);
            return db.query(
              `select public.log_account_event($1,'booking_completed','subject',null,null)`,
              [who],
            );
          })(),
          /permission denied for function log_account_event/,
        );
      await asAnon(db);
      await assert.rejects(
        db.query(
          `select public.log_account_event($1,'booking_completed','subject',null,null)`,
          [ids.student],
        ),
        /permission denied for function log_account_event/,
      );
    },
  );

  await t.test("the grants say exactly that and nothing more", async () => {
    await asOwner(db);
    const grants = (
      await db.query<{ grantee: string; privilege_type: string }>(
        `select grantee, privilege_type from information_schema.role_table_grants
          where table_schema='public' and table_name='account_events'
           and grantee in ('anon','authenticated') order by 1,2`,
      )
    ).rows;
    assert.deepEqual(grants, [
      { grantee: "authenticated", privilege_type: "SELECT" },
    ]);
  });
  await db.close();
});

test("010: the log refuses to be read by the wrong person", async (t) => {
  const db = await freshDatabase(THROUGH_010);
  const property = await seedProperty(db);
  const { id } = await booking(db, property, { at: -6 });

  await t.test("a signed-in bystander reads nothing, either way", async () => {
    await as(db, ids.bystander);
    assert.deepEqual(
      (
        await db.query(
          `select * from public.account_events where booking_id=$1`,
          [id],
        )
      ).rows,
      [],
    );
    assert.deepEqual(await eventsFor(db, ids.bystander), []);
  });

  await t.test("a visitor who has not signed in is refused", async () => {
    await asAnon(db);
    await assert.rejects(
      db.query(`select * from public.account_events`),
      /permission denied for table account_events/,
    );
    await assert.rejects(
      db.query(`select public.my_account_events()`),
      /permission denied for function my_account_events/,
    );
  });

  await t.test(
    "the two parties each read their own row and not the other's",
    async () => {
      await as(db, ids.student);
      const hers = (
        await db.query<{ subject_id: string }>(
          `select subject_id from public.account_events where booking_id=$1`,
          [id],
        )
      ).rows;
      assert.deepEqual(hers, [{ subject_id: ids.student }]);
      await as(db, ids.landlord);
      const his = (
        await db.query<{ subject_id: string }>(
          `select subject_id from public.account_events where booking_id=$1`,
          [id],
        )
      ).rows;
      assert.deepEqual(his, [{ subject_id: ids.landlord }]);
    },
  );

  await t.test(
    "and neither reader's own record contains a name or an email",
    async () => {
      for (const who of [ids.student, ids.landlord]) {
        const text = JSON.stringify(await eventsFor(db, who));
        assert.equal(text.includes(STUDENT_NAME), false);
        assert.equal(text.includes(LANDLORD_NAME), false);
        assert.equal(text.includes("@"), false);
      }
    },
  );
  await db.close();
});

// =============================================================================
// What it records.
// =============================================================================
test("010: the events that matter, each to the person it concerns", async (t) => {
  const db = await freshDatabase(THROUGH_010);
  const property = await seedProperty(db);

  await t.test(
    "a booking is one row each, cause read from each side",
    async () => {
      const { id } = await booking(db, property, { at: -3 });
      const hers = (await eventsFor(db, ids.student)).filter(
        (e) => e.booking_id === id,
      );
      const his = (await eventsFor(db, ids.landlord)).filter(
        (e) => e.booking_id === id,
      );
      assert.deepEqual(
        hers.map((e) => [e.kind, e.actor_role, e.recorded]),
        [["booking_created", "subject", true]],
      );
      assert.deepEqual(
        his.map((e) => [e.kind, e.actor_role, e.recorded]),
        [["booking_created", "counterparty", true]],
      );
    },
  );

  await t.test(
    "a cancellation is two facts, and the withdrawal is the second",
    async () => {
      const { id } = await booking(db, property, { at: -8, cancel: true });
      const hers = (await eventsFor(db, ids.student))
        .filter((e) => e.booking_id === id)
        .map((e) => [e.kind, e.reason, e.actor_role]);
      assert.deepEqual(hers.sort(), [
        ["booking_cancelled", null, "subject"],
        ["booking_created", null, "subject"],
        ["contact_withdrawn", "cancelled", "rabbitnest"],
      ]);
      const his = (await eventsFor(db, ids.landlord))
        .filter((e) => e.booking_id === id)
        .map((e) => [e.kind, e.reason, e.actor_role]);
      assert.deepEqual(his.sort(), [
        ["booking_cancelled", null, "counterparty"],
        ["booking_created", null, "counterparty"],
        ["contact_withdrawn", "cancelled", "rabbitnest"],
      ]);
    },
  );

  await t.test("when HE cancels, the roles swap and nothing else", async () => {
    const { id } = await booking(db, property, {
      at: -12,
      cancel: true,
      by: ids.landlord,
    });
    const his = (await eventsFor(db, ids.landlord)).find(
      (e) => e.booking_id === id && e.kind === "booking_cancelled",
    )!;
    const hers = (await eventsFor(db, ids.student)).find(
      (e) => e.booking_id === id && e.kind === "booking_cancelled",
    )!;
    assert.equal(his.actor_role, "subject");
    assert.equal(hers.actor_role, "counterparty");
    // The withdrawal is the product's doing whoever pressed the button.
    for (const who of [ids.student, ids.landlord])
      assert.equal(
        (await eventsFor(db, who)).find(
          (e) => e.booking_id === id && e.kind === "contact_withdrawn",
        )!.actor_role,
        "rabbitnest",
      );
  });

  await t.test("a completion is logged to both", async () => {
    const { id } = await booking(db, property, { at: 2, complete: true });
    assert.equal(
      (await eventsFor(db, ids.landlord)).some(
        (e) =>
          e.booking_id === id &&
          e.kind === "booking_completed" &&
          e.actor_role === "subject",
      ),
      true,
    );
    assert.equal(
      (await eventsFor(db, ids.student)).some(
        (e) =>
          e.booking_id === id &&
          e.kind === "booking_completed" &&
          e.actor_role === "counterparty",
      ),
      true,
    );
  });

  await t.test(
    "a retired listing is logged to its owner and to everyone due to visit",
    async () => {
      const other = await seedProperty(db, "The other fictional room");
      const { id } = await booking(db, other, { at: -20 });
      await as(db, ids.landlord);
      await db.query(
        `update public.properties set status='unavailable' where id=$1`,
        [other],
      );
      const his = (await eventsFor(db, ids.landlord)).filter(
        (e) => e.kind === "listing_retired" && e.property_id === other,
      );
      assert.deepEqual(
        his.map((e) => [e.actor_role, e.booking_id]),
        [["subject", null]],
      );
      const hers = (await eventsFor(db, ids.student)).filter(
        (e) => e.kind === "listing_retired" && e.property_id === other,
      );
      assert.deepEqual(
        hers.map((e) => [e.actor_role, e.booking_id]),
        [["counterparty", id]],
      );
    },
  );
  await db.close();
});

test("010: the clock's withdrawal is derived, and says so", async (t) => {
  const db = await freshDatabase(THROUGH_010);
  const property = await seedProperty(db);

  await t.test(
    "a booking whose window has closed carries the event for both",
    async () => {
      const { id, slot } = await booking(db, property, { at: 40 });
      await asOwner(db);
      const end = Number(
        await scalar(
          db,
          `select extract(epoch from end_time + interval '30 days') from public.viewing_slots where id=$1`,
          [slot],
        ),
      );
      for (const who of [ids.student, ids.landlord]) {
        const event = (await eventsFor(db, who)).find(
          (e) => e.booking_id === id && e.kind === "contact_withdrawn",
        )!;
        assert.equal(event.reason, "retention_elapsed");
        assert.equal(event.actor_role, "rabbitnest");
        // Not stored: computed from the slot, and labelled as such so nobody
        // is misled about which kind of row they are reading.
        assert.equal(event.recorded, false);
        assert.equal(
          Math.round(new Date(event.occurred_at).getTime() / 1000),
          Math.round(end),
        );
      }
      // And it really is not in the table.
      await asOwner(db);
      assert.equal(
        await scalar(
          db,
          `select count(*)::int from public.account_events where booking_id=$1 and kind='contact_withdrawn'`,
          [id],
        ),
        0,
      );
    },
  );

  await t.test("a booking still inside its window carries none", async () => {
    const { id } = await booking(db, property, { at: 5 });
    for (const who of [ids.student, ids.landlord])
      assert.equal(
        (await eventsFor(db, who)).some(
          (e) => e.booking_id === id && e.kind === "contact_withdrawn",
        ),
        false,
      );
  });

  await t.test(
    "a cancelled booking carries the stored one and not a second derived one",
    async () => {
      const { id } = await booking(db, property, { at: 60, cancel: true });
      for (const who of [ids.student, ids.landlord]) {
        const withdrawals = (await eventsFor(db, who)).filter(
          (e) => e.booking_id === id && e.kind === "contact_withdrawn",
        );
        assert.equal(withdrawals.length, 1);
        // 'cancelled' wins when both hold, exactly as 008 and 009 decided.
        assert.equal(withdrawals[0].reason, "cancelled");
        assert.equal(withdrawals[0].recorded, true);
      }
    },
  );

  await t.test(
    "the derived event agrees with the gate it describes, in both directions",
    async () => {
      // The point of the whole derivation: the record and the behaviour read
      // the same arithmetic, so they cannot disagree. Checked on one booking
      // either side of the line.
      // Its own listing: 002's exclusion constraint refuses two live slots
      // whose ranges overlap on one property, and the offsets below collided
      // with the subtests above when this shared the property with them.
      const mine = await seedProperty(db, "A third fictional room entirely");
      for (const [at, withdrawn] of [
        [7, false],
        [44, true],
      ] as const) {
        const { id } = await booking(db, mine, { at: at + 100 });
        await asOwner(db);
        await db.query(
          `update public.viewing_slots set start_time=now()-($2||' days')::interval-interval '30 minutes', end_time=now()-($2||' days')::interval where id=(select slot_id from public.bookings where id=$1)`,
          [id, at],
        );
        for (const who of [ids.student, ids.landlord]) {
          await as(db, who);
          const appointment = (
            (await scalar(db, `select public.my_appointments()`)) as Record<
              string,
              unknown
            >[]
          ).find((r) => r.id === id)!;
          assert.equal(appointment.student_contact_withdrawn, withdrawn);
          assert.equal(appointment.landlord_contact_withdrawn, withdrawn);
          assert.equal(
            (await eventsFor(db, who)).some(
              (e) => e.booking_id === id && e.kind === "contact_withdrawn",
            ),
            withdrawn,
          );
        }
      }
    },
  );
  await db.close();
});

test("010 can be applied twice, because the one person who can apply it has never replied", async () => {
  const db = await freshDatabase(THROUGH_010);
  await asOwner(db);
  await apply(db, "011_account_log.sql");
  const property = await seedProperty(db);
  const { id } = await booking(db, property, { at: -3 });
  assert.equal(
    (await eventsFor(db, ids.student)).filter((e) => e.booking_id === id)
      .length,
    1,
    "applying it twice must not double the triggers or the rows",
  );
  await db.close();
});

// =============================================================================
// The page. Every claim in it, against the migration that keeps it.
// =============================================================================
test("the privacy page says what the database does", async (t) => {
  const page = await readFile(
    new URL("../client/src/privacy-page.tsx", import.meta.url),
    "utf8",
  );
  // The file's own comments explain what the page must not say, and an earlier
  // version of this test read them as if the page said it. Comments out first.
  const prose = page
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join("\n")
    .replace(/\{"\s*"\}/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ");

  await t.test("the window it states is the window in the code", async () => {
    const stated = [...prose.matchAll(/(\d+)\s*days/g)].map((m) => m[1]);
    assert.notEqual(stated.length, 0, "the page must state the window");
    assert.deepEqual([...new Set(stated)], ["30"]);
    for (const file of [
      "009_contact_window.sql",
      "010_landlord_identity.sql",
      "011_account_log.sql",
    ])
      assert.match(await migration(file), /interval '30 days'/);
  });

  await t.test(
    "it names both reasons a withdrawal happens, and no third one",
    async () => {
      const check = (await migration("011_account_log.sql")).match(
        /reason text check \(reason in \(([^)]*)\)\)/,
      )!;
      assert.deepEqual(
        check[1].split(",").map((s) => s.trim().replace(/'/g, "")),
        ["cancelled", "retention_elapsed"],
      );
      // In the page's own words, not the database's.
      assert.match(prose, /cancel/i);
      assert.match(prose, /30 days after the viewing/i);
    },
  );

  await t.test(
    "it says the product verifies nobody, which 009 also says twice",
    async () => {
      assert.match(prose, /does not check|has not checked|verif/i);
      assert.match(prose, /RabbitNest does not check who anyone is/);
    },
  );

  await t.test(
    "it says an account cannot be erased, and does not promise it can",
    async () => {
      assert.match(prose, /cannot delete your account/i);
      // The words that would be a lie. "Erase" and "delete" may appear only in
      // a sentence that denies them, so the page must not contain the phrases
      // a boilerplate policy would.
      assert.equal(
        /right to erasure|we will delete your data/i.test(prose),
        false,
      );
    },
  );

  await t.test("it does not cite the Act, deliberately", async () => {
    assert.equal(/PIPEDA|Personal Information Protection/i.test(page), false);
    // And the migrations still do, where the argument belongs.
    assert.match(await migration("011_account_log.sql"), /PIPEDA/);
  });

  await t.test(
    "it promises no contact address, because there is none",
    async () => {
      assert.equal(/mailto:/.test(page), false);
      // CHANGED BY ROUND an earlier change, and named here rather than quietly
      // edited. The policy round asserted the page says "no way to report",
      // which was true when it wrote it and is now false: 012_safety_reports.sql
      // built the one thing a product with no operator can honestly offer, and
      // a page still saying there is no way to report would be as wrong as a
      // page promising a response. What the assertion protects is the thing
      // that must not drift, which is harder than the old one: the page must
      // still print no address, must say nobody reads a report, and must not
      // promise a reply or a time by which one comes.
      assert.match(prose, /Nobody reads it/);
      assert.match(prose, /No reply will come/);
      assert.equal(
        /respond within|response time|we aim to|get back to you|as soon as possible/i.test(
          prose,
        ),
        false,
        "a response time is the one promise this product can never keep",
      );
      assert.equal(/\b(hours|business days)\b/i.test(prose), false);
    },
  );

  await t.test(
    "and every section cites the migration that keeps it",
    async () => {
      const cited = [...page.matchAll(/(\d\d\d)_[a-z_]+\.sql/g)].map(
        (m) => m[1],
      );
      // 011 and 012 added by round an earlier change: the two sections this round
      // rewrote are the report channel and the pseudonymisation procedure, and
      // each now cites the file that keeps it.
      //
      // 013 added by round an earlier change, which gave the page a section it did not
      // have and corrected a bullet that had become false. The page said
      // "There is no messaging inside RabbitNest"; 014_booking_messages.sql
      // made that untrue in the same way 011 made "there is no way to report a
      // person" untrue, and the correction is the same shape: the section says,
      // before it says anything reassuring, that the product does not read,
      // check or filter what either party writes. The assertion is widened
      // rather than relaxed, and the widening is named here with its reason,
      // which is the standard an earlier change set when it had to change one of
      // an earlier change assertions.
      assert.deepEqual(
        [...new Set(cited)].sort(),
        ["001", "006", "008", "009", "010", "011", "012", "013", "014"],
        "a claim with no migration behind it is a promise the code does not keep",
      );
    },
  );

  await t.test("there are no em dashes in it", async () => {
    assert.equal(page.includes("\u2014"), false);
  });
  await db_noop();
});
const db_noop = async () => {};
