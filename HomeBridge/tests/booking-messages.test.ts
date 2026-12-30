// 014_booking_messages.sql: the two people a booking puts together, talking
// about it, and the four ways that could have gone wrong.
//
// A message body is free text, which makes it the most dangerous thing anybody
// has added to this product. Twelve migrations decided who may read whose
// name; this one lets two people write each other's names, phone numbers and
// door codes into a column, by hand, on purpose, with no filter. So the happy
// path is the least interesting thing in this file and the attacks are the
// point:
//
//   A THIRD PARTY READING ANYTHING would make the whole thing worse than the
//   email addresses the product already hands out, because at least those two
//   people chose each other.
//
//   EITHER PARTY FORGING A NOTICE would be a write into the other person's
//   notice feed, in a table 005 grants INSERT on to nobody, and the only
//   SECURITY DEFINER function this file adds that can reach it is the one
//   under test.
//
//   EITHER PARTY EDITING THE OTHER'S WORDS, or their own, would make the
//   thread worthless as the record of what was arranged, which is the reason
//   it is attached to a booking at all.
//
//   A THREAD THAT OUTLIVED THE RETENTION GATE would be a hole straight through
//   007, 008 and 009, because the two people wrote each other's details into
//   it themselves. The gate is asserted as the SAME CHARACTERS as 009's, read
//   out of both files, and then exercised on both of its arms.
//
// Everything is asserted against a running database shaped like a Supabase
// project, including the default-privileges block, because without it a test
// of the grants passes while the real project hands anon a direct grant and
// the table is world-readable.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { after } from "node:test";
import { closeDom } from "./dom-harness";
import { renderPage, visibleText } from "./rendered-text";

/* The render harness opens one jsdom document lazily, the first time a page in
   this file is rendered, and the process cannot exit while it is open. */
after(() => closeDom());

const ids = {
  landlord: "a0000000-0000-4000-8000-000000000001",
  student: "a0000000-0000-4000-8000-000000000002",
  bystander: "a0000000-0000-4000-8000-000000000003",
};
const LANDLORD_NAME = "Fictional Owner Tran";
const STUDENT_NAME = "Mai Fictional Nguyen";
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

const migration = (file: string) =>
  readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");
const src = (file: string) =>
  readFile(new URL(`../client/src/${file}`, import.meta.url), "utf8");
/** Comment lines out, so an assertion cannot match a comment explaining why
    the thing it looks for is absent. Four rounds have now made that mistake
    and each one wrote it down; this file inherits the fix rather than the
    mistake. */
const uncommented = (s: string) =>
  s
    .split("\n")
    .filter((l) => !/^\s*(\/\/|--|\*|\/\*)/.test(l))
    .join("\n");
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
    (await db.query<Record<string, unknown>>(sql, params)).rows[0] ?? {},
  )[0];
const count = async (db: PGlite, sql: string, params: unknown[] = []) =>
  Number(await scalar(db, sql, params));
const refused = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
  } catch (e) {
    return (e as Error).message;
  }
  return "";
};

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

/** One booking, lifted unchanged from tests/report-and-withdraw.test.ts so the
    three files exercise the same clock. */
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

const send = (db: PGlite, bookingId: string, body: string) =>
  db.query(`select public.send_booking_message($1,$2) as r`, [bookingId, body]);
const thread = async (db: PGlite, bookingId: string) =>
  (await scalar(db, `select public.booking_thread($1)`, [bookingId])) as {
    open: boolean;
    swept: number;
    messages: { mine: boolean; sender_name: string; body: string }[];
  };

const LATE = "Running ten minutes late, sorry.";
const DOOR =
  "No problem. The door is round the back, buzz 4B, my number is 555-0100.";

// =============================================================================
// A. The shape, and the columns that are deliberately not there.
// =============================================================================
test("013: a message holds a booking, a sender, words and a clock", async (t) => {
  const db = await freshDatabase(THROUGH_013);

  await t.test("the columns are exactly these", async () => {
    await asOwner(db);
    const columns = (
      await db.query<{ column_name: string; data_type: string }>(
        `select column_name, data_type from information_schema.columns
          where table_schema='public' and table_name='booking_messages' order by 1`,
      )
    ).rows;
    assert.deepEqual(
      columns.map((c) => c.column_name),
      ["body", "booking_id", "created_at", "id", "sender_id"],
      "a recipient_id would be a second identity with its own clock to keep in step",
    );
    assert.deepEqual(
      columns.filter((c) => c.data_type === "text").map((c) => c.column_name),
      ["body"],
      "one free-text column, and it is the one the page warns about",
    );
  });

  await t.test(
    "there is no recipient column, not even by uuid, and the words say so",
    async () => {
      const file = await migration("014_booking_messages.sql");
      const sql = uncommented(file);
      for (const word of ["recipient_id", "reader_id", "to_id"])
        assert.equal(
          sql.includes(word + " uuid"),
          false,
          `${word} would copy a second identity into the row`,
        );
    },
  );

  await t.test(
    "the body cannot be empty and cannot be a megabyte",
    async () => {
      const property = await seedProperty(db);
      const { id } = await booking(db, property, { at: -3 });
      await as(db, ids.student);
      assert.match(
        await refused(() => send(db, id, "   ")),
        /Write something first/,
      );
      assert.match(
        await refused(() => send(db, id, "x".repeat(1001))),
        /at most 1000 characters/,
      );
      await send(db, id, LATE);
      assert.equal(
        await count(db, `select count(*) from public.booking_messages`),
        1,
      );
    },
  );
});

// =============================================================================
// B. THE GATE. The same characters as 009's, not a second copy that can drift.
// =============================================================================
test("013: the retention clause is 009's clause, to the character", async (t) => {
  const nine = await migration("010_landlord_identity.sql");
  const thirteen = await migration("014_booking_messages.sql");
  const CLAUSE =
    "b.status<>'cancelled' and s.end_time+interval '30 days'>now()";

  await t.test("009 still contains it", () => {
    assert.ok(
      nine.includes(CLAUSE),
      "if 009's wording changed, this file is the thing that has to change with it",
    );
  });

  await t.test(
    "013 contains exactly one copy of it, in booking_contact_open()",
    () => {
      const sql = uncommented(thirteen);
      const copies = sql.split(CLAUSE).length - 1;
      assert.equal(
        copies,
        1,
        "two copies of a retention rule is how a retention rule drifts",
      );
      const fn = sql.slice(
        sql.indexOf("create or replace function public.booking_contact_open"),
      );
      assert.ok(
        fn.slice(0, fn.indexOf("$$;")).includes(CLAUSE),
        "the one copy has to be inside the one function everything else calls",
      );
    },
  );

  await t.test(
    "and nothing else in the file re-derives 30 days or reads booking status",
    () => {
      const sql = uncommented(thirteen);
      // The pg_cron statement in part H is the one other place the arithmetic
      // appears and it is commented out on purpose: it is handed to the owner
      // to run, exactly as 012 handed him the auth-schema SQL, and it is not
      // executed by this file. uncommented() removes it, so this assertion is
      // about the SQL that actually runs.
      assert.equal(
        (sql.match(/interval '30 days'/g) || []).length,
        1,
        "the arithmetic lives in one place in this file",
      );
      for (const call of [
        "public.booking_contact_open(booking_id)",
        "public.booking_contact_open(p_booking)",
      ])
        assert.ok(sql.includes(call), `${call} is how the rest of it asks`);
    },
  );

  await t.test(
    "every policy and every function asks through that one function",
    async () => {
      const db = await freshDatabase(THROUGH_013);
      await asOwner(db);
      const policies = (
        await db.query<{ polname: string; qual: string; withcheck: string }>(
          `select p.polname, pg_get_expr(p.polqual,p.polrelid) as qual,
                  pg_get_expr(p.polwithcheck,p.polrelid) as withcheck
             from pg_policy p join pg_class c on c.oid=p.polrelid
             join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='public' and c.relname='booking_messages' order by 1`,
        )
      ).rows;
      assert.deepEqual(
        policies.map((p) => p.polname),
        ["booking_message_party_read", "booking_message_party_write"],
        "two policies, one each for the two commands that are granted at all",
      );
      assert.match(policies[0].qual, /booking_contact_open/);
      assert.match(policies[0].qual, /booking_party/);
      assert.match(policies[1].withcheck, /booking_contact_open/);
      assert.match(policies[1].withcheck, /booking_party/);
      assert.match(
        policies[1].withcheck,
        /sender_id = auth\.uid\(\)/,
        "signing a message with the other person's name is refused by the database and not by the server",
      );
    },
  );
});

// =============================================================================
// C. Who can read it. A third party reads nothing, by five routes.
// =============================================================================
test("013: a third party reads nothing, and anon is not even allowed to ask", async (t) => {
  const db = await freshDatabase(THROUGH_013);
  const property = await seedProperty(db);
  const { id } = await booking(db, property, { at: -3 });
  await as(db, ids.student);
  await send(db, id, LATE);
  await as(db, ids.landlord);
  await send(db, id, DOOR);

  await t.test("both parties read the whole thread, in order", async () => {
    await as(db, ids.student);
    const hers = await thread(db, id);
    assert.equal(hers.open, true);
    assert.deepEqual(
      hers.messages.map((m) => [m.sender_name, m.mine]),
      [
        [STUDENT_NAME, true],
        [LANDLORD_NAME, false],
      ],
    );
    await as(db, ids.landlord);
    const his = await thread(db, id);
    assert.deepEqual(
      his.messages.map((m) => [m.sender_name, m.mine]),
      [
        [STUDENT_NAME, false],
        [LANDLORD_NAME, true],
      ],
      "the same two rows, with `mine` the only thing that differs",
    );
  });

  await t.test(
    "a signed-in stranger gets nothing, by the table and by the function",
    async () => {
      await as(db, ids.bystander);
      assert.equal(
        await count(db, `select count(*) from public.booking_messages`),
        0,
        "the policy answers an empty set, not an error, which is what a stranger should learn",
      );
      assert.equal(
        await count(
          db,
          `select count(*) from public.booking_messages where booking_id=$1`,
          [id],
        ),
        0,
        "asking for the booking by id does not help",
      );
      assert.match(
        await refused(() => db.query(`select public.booking_thread($1)`, [id])),
        /Not permitted/,
      );
      assert.match(
        await refused(() => send(db, id, "Let me in")),
        /Not permitted/,
      );
    },
  );

  await t.test("anon cannot read the table at all", async () => {
    await asAnon(db);
    assert.match(
      await refused(() =>
        db.query(`select count(*) from public.booking_messages`),
      ),
      /permission denied for table booking_messages/,
    );
    assert.match(
      await refused(() => db.query(`select public.booking_thread($1)`, [id])),
      /permission denied for function booking_thread/,
    );
  });

  await t.test(
    "the grants are exactly select and insert, to authenticated only",
    async () => {
      await asOwner(db);
      const grants = (
        await db.query<{ grantee: string; privilege_type: string }>(
          `select grantee, privilege_type from information_schema.role_table_grants
            where table_schema='public' and table_name='booking_messages'
              and grantee in ('anon','authenticated') order by 1,2`,
        )
      ).rows;
      assert.deepEqual(
        grants.map((g) => `${g.grantee}:${g.privilege_type}`),
        ["authenticated:INSERT", "authenticated:SELECT"],
        "the revoke is BY NAME from anon and authenticated, because a Supabase project's default privileges hand a new table a direct grant to anon that a revoke from PUBLIC does not touch",
      );
    },
  );
});

// =============================================================================
// D. Neither party can edit the other's words, or their own.
// =============================================================================
test("013: append-only, including for the person who wrote it", async (t) => {
  const db = await freshDatabase(THROUGH_013);
  const property = await seedProperty(db);
  const { id } = await booking(db, property, { at: -3 });
  await as(db, ids.student);
  await send(db, id, LATE);
  const row = (await scalar(
    db,
    `select id from public.booking_messages limit 1`,
  )) as string;

  for (const [who, actor] of [
    ["the person who wrote it", ids.student],
    ["the person it was written to", ids.landlord],
  ] as const) {
    await t.test(`${who} cannot change it`, async () => {
      await as(db, actor);
      assert.match(
        await refused(() =>
          db.query(
            `update public.booking_messages set body='I said no such thing'`,
          ),
        ),
        /permission denied for table booking_messages/,
      );
      assert.match(
        await refused(() =>
          db.query(`update public.booking_messages set body='x' where id=$1`, [
            row,
          ]),
        ),
        /permission denied for table booking_messages/,
      );
    });
    await t.test(`${who} cannot remove it`, async () => {
      await as(db, actor);
      assert.match(
        await refused(() =>
          db.query(`delete from public.booking_messages where id=$1`, [row]),
        ),
        /permission denied for table booking_messages/,
      );
    });
  }

  await t.test(
    "nobody can sign a message with the other person's name",
    async () => {
      await as(db, ids.landlord);
      assert.match(
        await refused(() =>
          db.query(
            `insert into public.booking_messages(booking_id,sender_id,body) values($1,$2,$3)`,
            [id, ids.student, "I agree to everything"],
          ),
        ),
        /row-level security/,
        "the WITH CHECK refuses it, so a request that skips the server gets the same answer",
      );
      // And his own, through PostgREST rather than the function, is allowed:
      // the policy is the boundary, the function is where the notice comes
      // from. 013 part F says exactly this.
      await db.query(
        `insert into public.booking_messages(booking_id,sender_id,body) values($1,$2,$3)`,
        [id, ids.landlord, "Direct, and with no notice attached"],
      );
      assert.equal(
        await count(db, `select count(*) from public.booking_messages`),
        2,
      );
    },
  );

  await t.test("the words are still exactly what was typed", async () => {
    await as(db, ids.student);
    const t2 = await thread(db, id);
    assert.equal(t2.messages[0].body, LATE);
  });
});

// =============================================================================
// E. It is not a notification forgery route. 005 grants INSERT to nobody.
// =============================================================================
test("013: a message cannot be turned into a forged notice", async (t) => {
  const db = await freshDatabase(THROUGH_013);
  const file = await migration("014_booking_messages.sql");
  const sql = uncommented(file);

  await t.test("the migration never inserts into notifications itself", () => {
    assert.equal(
      /insert\s+into\s+public\.notifications/i.test(sql),
      false,
      "the only way to that table is add_notice(), whose EXECUTE is revoked from public",
    );
  });

  await t.test(
    "and the one add_notice call passes no part of the message",
    () => {
      // The FIRST add_notice in this file is cancel_booking's, inherited from
      // 010 unchanged, so the one under test has to be picked by its kind and
      // not by position. Corrected during the round; ROUND-SPEAK.md section 5.
      const all = [...sql.matchAll(/perform public\.add_notice\([^;]*/g)].map(
        (m) => m[0],
      );
      const args = all.filter((a) => a.includes("'message_received'"));
      assert.equal(
        args.length,
        1,
        "exactly one notice kind is new in this file, and it is written in exactly one place",
      );
      assert.equal(
        /p_body|\bclean\b/.test(args[0]),
        false,
        "a notice carrying the body would put free text in a table this file's retention clause cannot reach, and would let either party write into the other's feed",
      );
      assert.ok(
        args[0].includes("RabbitNest does not put the message in this notice"),
        "and the notice says so to its reader",
      );
    },
  );

  await t.test(
    "INSERT on notifications is still granted to nobody after 013 has run",
    async () => {
      await asOwner(db);
      const grants = (
        await db.query<{ grantee: string; privilege_type: string }>(
          `select grantee, privilege_type from information_schema.role_table_grants
            where table_schema='public' and table_name='notifications'
              and grantee in ('anon','authenticated') order by 1,2`,
        )
      ).rows;
      assert.deepEqual(
        grants.map((g) => `${g.grantee}:${g.privilege_type}`),
        ["authenticated:SELECT"],
        "005's whole defence, untouched: no INSERT and no DELETE, to anyone",
      );
      // 005's UPDATE is a column grant on read_at alone, which
      // role_table_grants does not list at all: an earlier draft of this test
      // expected it here and was wrong about where it lives, not about what it
      // is. Asserted in the right catalog, which is the stronger claim, because
      // it says there is no second column anybody may write.
      const columns = (
        await db.query<{ column_name: string; privilege_type: string }>(
          `select column_name, privilege_type from information_schema.column_privileges
            where table_schema='public' and table_name='notifications'
              and grantee in ('anon','authenticated')
              and privilege_type <> 'SELECT' order by 1,2`,
        )
      ).rows;
      assert.deepEqual(
        columns.map((c) => `${c.column_name}:${c.privilege_type}`),
        ["read_at:UPDATE"],
        "the only thing a client may write to a notice is whether they have read it. SELECT is filtered out because column_privileges expands the table grant across every column, which says nothing new",
      );
    },
  );

  await t.test("so neither party can write one by hand", async () => {
    const property = await seedProperty(db);
    const { id } = await booking(db, property, { at: -3 });
    for (const actor of [ids.student, ids.landlord]) {
      await as(db, actor);
      assert.match(
        await refused(() =>
          db.query(
            `insert into public.notifications(recipient_id,actor_id,booking_id,kind,title,body)
             values($1,$2,$3,'message_received','A message about a viewing','Call me on 555-0100')`,
            [actor === ids.student ? ids.landlord : ids.student, actor, id],
          ),
        ),
        /permission denied for table notifications/,
      );
    }
  });

  await t.test(
    "the real notice names the listing and nothing else",
    async () => {
      const property = await seedProperty(db, "Second fictional room");
      const { id } = await booking(db, property, { at: -4 });
      await as(db, ids.student);
      await send(db, id, DOOR);
      await asOwner(db);
      const notice = (
        await db.query<{ kind: string; title: string; body: string }>(
          `select kind,title,body from public.notifications
            where recipient_id=$1 and kind='message_received' order by created_at desc limit 1`,
          [ids.landlord],
        )
      ).rows[0];
      assert.equal(notice.title, "A message about a viewing");
      assert.equal(
        notice.body.includes("555-0100"),
        false,
        "the body the student typed carries a phone number and the notice carries none of it",
      );
      assert.equal(notice.body.includes("round the back"), false);
      assert.match(notice.body, /Second fictional room/);
    },
  );

  await t.test("and nobody is told about their own message", async () => {
    const property = await seedProperty(db, "Third fictional room");
    const { id } = await booking(db, property, { at: -5 });
    const before = await (async () => {
      await asOwner(db);
      return count(
        db,
        `select count(*) from public.notifications where recipient_id=$1`,
        [ids.student],
      );
    })();
    await as(db, ids.student);
    await send(db, id, LATE);
    await asOwner(db);
    assert.equal(
      await count(
        db,
        `select count(*) from public.notifications where recipient_id=$1`,
        [ids.student],
      ),
      before,
      "add_notice() returns early when the recipient is the actor; 005's rule, inherited",
    );
  });
});

// =============================================================================
// F. THE RETENTION GATE, on both of its arms.
// =============================================================================
test("013: a thread does not outlive the details the two people wrote into it", async (t) => {
  await t.test(
    "cancelling removes it at once, in the function that withdraws",
    async () => {
      const db = await freshDatabase(THROUGH_013);
      const property = await seedProperty(db);
      const { id } = await booking(db, property, { at: -3 });
      await as(db, ids.student);
      await send(db, id, LATE);
      await as(db, ids.landlord);
      await send(db, id, DOOR);
      await asOwner(db);
      assert.equal(
        await count(
          db,
          `select count(*) from public.booking_messages where booking_id=$1`,
          [id],
        ),
        2,
      );
      const logBefore = await count(
        db,
        `select count(*) from public.account_events`,
      );
      await as(db, ids.student);
      await db.query(`select public.cancel_booking($1)`, [id]);
      await asOwner(db);
      assert.equal(
        await count(
          db,
          `select count(*) from public.booking_messages where booking_id=$1`,
          [id],
        ),
        0,
        "both sides of it, including the side belonging to the person who did not cancel",
      );
      // And the cancellation still did everything 010 made it do. A retention
      // delete that quietly broke the account log would destroy the evidence
      // that the withdrawals of 007 to 010 ever happened.
      assert.equal(
        await count(db, `select count(*) from public.account_events`),
        logBefore + 4,
        "booking_cancelled twice and contact_withdrawn twice, exactly as 010 wrote them",
      );
      assert.equal(
        await count(
          db,
          `select count(*) from public.account_events where kind='contact_withdrawn' and reason='cancelled'`,
        ),
        2,
      );
      assert.equal(
        (await count(db, `select count(*) from public.notifications`)) > 0,
        true,
        "and the notice she was sent about the cancellation is where it was",
      );
      await as(db, ids.student);
      const closed = await thread(db, id);
      assert.equal(closed.open, false);
      assert.deepEqual(closed.messages, []);
      assert.match(
        await refused(() => send(db, id, "Are you there")),
        /This conversation is closed/,
      );
    },
  );

  await t.test(
    "30 days after the slot ends it is unreadable, then swept",
    // The inner steps take the inner context and not the outer one. An earlier
    // draft of this file called the outer t.test from in here, which starts a
    // sibling after its parent has moved on; node's runner reported "test did
    // not finish before its parent and was cancelled" and the whole suite hung
    // for ten minutes. ROUND-SPEAK.md section 5 reports it.
    async (inner) => {
      const db = await freshDatabase(THROUGH_013);
      const property = await seedProperty(db);
      // Written while the viewing is still to come, then the slot is moved
      // back 31 days, which is what 008's own tests do: the clock is the
      // slot's end and nothing in this product executes at the instant it
      // passes.
      const { id, slot } = await booking(db, property, { at: -3 });
      await as(db, ids.student);
      await send(db, id, LATE);
      await as(db, ids.landlord);
      await send(db, id, DOOR);

      await asOwner(db);
      await db.query(
        `update public.viewing_slots set start_time=now()-interval '31 days'-interval '30 minutes', end_time=now()-interval '31 days' where id=$1`,
        [slot],
      );
      assert.equal(
        await count(
          db,
          `select count(*) from public.booking_messages where booking_id=$1`,
          [id],
        ),
        2,
        "the rows are still there the instant the window closes, because nothing ran",
      );

      await inner.test("but no client can read one", async () => {
        for (const actor of [ids.student, ids.landlord, ids.bystander]) {
          await as(db, actor);
          assert.equal(
            await count(
              db,
              `select count(*) from public.booking_messages where booking_id=$1`,
              [id],
            ),
            0,
            "the SELECT policy shuts the same instant the names do",
          );
        }
      });

      await inner.test("and neither party can write another", async () => {
        await as(db, ids.student);
        assert.match(
          await refused(() => send(db, id, "Still there?")),
          /This conversation is closed/,
        );
        assert.match(
          await refused(() =>
            db.query(
              `insert into public.booking_messages(booking_id,sender_id,body) values($1,$2,'through the back door')`,
              [id, ids.student],
            ),
          ),
          /row-level security/,
          "including straight through PostgREST, which is why the gate is in the policy and not only in the function",
        );
      });

      await inner.test(
        "and the next visit by either party removes them",
        async () => {
          await as(db, ids.landlord);
          const answer = await thread(db, id);
          assert.equal(answer.open, false);
          assert.equal(answer.swept, 2, "both rows, counted by the sweep");
          await asOwner(db);
          assert.equal(
            await count(
              db,
              `select count(*) from public.booking_messages where booking_id=$1`,
              [id],
            ),
            0,
            "removed, not hidden: the two people's own copies of each other's details are gone",
          );
        },
      );

      await inner.test(
        "the booking, the slot, the notices and the log are untouched by the sweep",
        async () => {
          await asOwner(db);
          assert.equal(
            await count(
              db,
              `select count(*) from public.bookings where id=$1`,
              [id],
            ),
            1,
          );
          assert.equal(
            await count(
              db,
              `select count(*) from public.viewing_slots where id=$1`,
              [slot],
            ),
            1,
          );
          assert.equal(
            (await count(db, `select count(*) from public.notifications`)) > 0,
            true,
          );
          assert.equal(
            (await count(db, `select count(*) from public.account_events`)) > 0,
            true,
          );
        },
      );
    },
  );

  await t.test(
    "a sweep cannot reach a thread the sweeper is not a party to",
    async () => {
      const db = await freshDatabase(THROUGH_013);
      const property = await seedProperty(db);
      const live = await booking(db, property, { at: -3 });
      await as(db, ids.student);
      await send(db, live.id, LATE);
      // A second, closed booking belonging to the same two people, so the
      // sweep has something to find, and a live one it must leave alone.
      const dead = await booking(db, property, { at: -9 });
      await send(db, dead.id, "This one is about to close");
      await asOwner(db);
      await db.query(
        `update public.viewing_slots set start_time=now()-interval '40 days'-interval '30 minutes', end_time=now()-interval '40 days' where id=$1`,
        [dead.slot],
      );
      // The bystander sweeps. He is a party to neither.
      await as(db, ids.bystander);
      assert.equal(
        Number(await scalar(db, `select public.sweep_my_closed_threads()`)),
        0,
        "scoped to the caller's own bookings, which is why an unprivileged caller may set it going at all",
      );
      await asOwner(db);
      assert.equal(
        await count(db, `select count(*) from public.booking_messages`),
        2,
      );
      // The student sweeps. She is a party to both, and only the closed one
      // goes.
      await as(db, ids.student);
      assert.equal(
        Number(await scalar(db, `select public.sweep_my_closed_threads()`)),
        1,
      );
      await asOwner(db);
      assert.deepEqual(
        (
          await db.query<{ booking_id: string }>(
            `select booking_id from public.booking_messages`,
          )
        ).rows.map((r) => r.booking_id),
        [live.id],
        "the live thread is untouched",
      );
    },
  );
});

// =============================================================================
// G. Pseudonymisation. A thread is a new place a withdrawn person's words live.
// =============================================================================
test("013: what happens to a thread when a party takes their name back", async (t) => {
  const db = await freshDatabase(THROUGH_013);
  const property = await seedProperty(db);
  const { id } = await booking(db, property, { at: -3 });
  await as(db, ids.student);
  await send(db, id, LATE);
  await as(db, ids.landlord);
  await send(db, id, DOOR);

  await t.test("012 still runs with a thread in place", async () => {
    await as(db, ids.student);
    const answer = (await scalar(
      db,
      `select public.pseudonymise_my_account()`,
    )) as { already: boolean; after: { full_name: string } };
    assert.equal(answer.already, false);
    assert.equal(answer.after.full_name, "Withdrawn account");
  });

  await t.test(
    "her name in the thread becomes the placeholder, with nothing rewritten",
    async () => {
      await as(db, ids.landlord);
      const his = await thread(db, id);
      assert.deepEqual(
        his.messages.map((m) => m.sender_name),
        ["Withdrawn account", LANDLORD_NAME],
        "the name is read live from profiles, so 012 reached it without touching a message row",
      );
      assert.equal(
        his.messages[0].body,
        LATE,
        "and her words are exactly what she typed: a product that goes back and edits what somebody was told is doing something worse than keeping it",
      );
    },
  );

  await t.test(
    "and they still go when the gate closes, because the gate reads the booking",
    async () => {
      await as(db, ids.student);
      await db.query(`select public.cancel_booking($1)`, [id]);
      await asOwner(db);
      assert.equal(
        await count(
          db,
          `select count(*) from public.booking_messages where booking_id=$1`,
          [id],
        ),
        0,
        "pseudonymising changes nothing about retention in either direction",
      );
    },
  );

  await t.test(
    "account_events is exactly what 010 and 012 left it, after 013",
    async () => {
      await asOwner(db);
      const columns = (
        await db.query<{ column_name: string }>(
          `select column_name from information_schema.columns
            where table_schema='public' and table_name='account_events' order by 1`,
        )
      ).rows.map((c) => c.column_name);
      assert.deepEqual(columns, [
        "actor_role",
        "booking_id",
        "id",
        "kind",
        "occurred_at",
        "property_id",
        "reason",
        "subject_id",
      ]);
      const kinds = (await scalar(
        db,
        `select pg_get_constraintdef(c.oid) from pg_constraint c
          join pg_class t on t.oid=c.conrelid join pg_namespace n on n.oid=t.relnamespace
          where n.nspname='public' and t.relname='account_events' and c.conname='account_events_kind_check'`,
      )) as string;
      for (const kind of [
        "booking_created",
        "booking_cancelled",
        "booking_completed",
        "contact_withdrawn",
        "listing_retired",
        "account_pseudonymised",
      ])
        assert.ok(kinds.includes(kind));
      assert.equal(
        kinds.includes("message"),
        false,
        "013 adds no kind to the account log and writes no row to it",
      );
      const sql = uncommented(await migration("014_booking_messages.sql"));
      // CORRECTED, mine, during the round: this first asserted that
      // log_account_event does not appear in 013 at all, which is false and
      // should have been obvious, because part E restates 010's
      // cancel_booking() in full and that function writes four log rows. The
      // right claim is narrower and is actually the one that matters: every
      // log_account_event call in 013 is one of 010's, character for
      // character, and 013 adds none of its own.
      const calls = [
        ...sql.matchAll(/perform public\.log_account_event\([^;]*/g),
      ].map((m) => m[0].replace(/\s+/g, " ").trim());
      const tenth = uncommented(await migration("011_account_log.sql"));
      const cancelIn = (file: string) => {
        const at = file.indexOf(
          "create or replace function public.cancel_booking",
        );
        return file.slice(at, file.indexOf("$$;", at));
      };
      const theirs = [
        ...cancelIn(tenth).matchAll(
          /perform public\.log_account_event\([^;]*/g,
        ),
      ].map((m) => m[0].replace(/\s+/g, " ").trim());
      assert.deepEqual(
        calls,
        theirs,
        "013 writes to the account log only what 010 already wrote, in the function it inherited",
      );
      assert.equal(
        /account_events/.test(sql),
        false,
        "013 never names the account log table in a statement it runs",
      );
    },
  );
});

// =============================================================================
// H. The cap, which bounds volume and not harm.
// =============================================================================
test("013: one person cannot put an unbounded number of messages on one booking", async (t) => {
  const db = await freshDatabase(THROUGH_013);
  const property = await seedProperty(db);
  const { id } = await booking(db, property, { at: -3 });
  await as(db, ids.student);
  await asOwner(db);
  // 99 straight in, so the test is about the boundary and not about 100 round
  // trips. The hundredth goes through the function and the hundred and first
  // is the one that must be refused.
  await db.query(
    `insert into public.booking_messages(booking_id,sender_id,body)
      select $1,$2,'Filler '||g from generate_series(1,99) g`,
    [id, ids.student],
  );
  await as(db, ids.student);

  await t.test("the hundredth is allowed", async () => {
    await send(db, id, "The hundredth");
    assert.equal(
      Number(await scalar(db, `select public.thread_sent_count($1)`, [id])),
      100,
    );
  });

  await t.test("the hundred and first is refused by the function", async () => {
    assert.match(
      await refused(() => send(db, id, "One too many")),
      /100 messages about this viewing/,
    );
  });

  await t.test(
    "and by the policy, so skipping the server does not help",
    async () => {
      assert.match(
        await refused(() =>
          db.query(
            `insert into public.booking_messages(booking_id,sender_id,body) values($1,$2,'Straight through PostgREST')`,
            [id, ids.student],
          ),
        ),
        /row-level security/,
      );
    },
  );

  await t.test("the other party's own hundred are unaffected", async () => {
    await as(db, ids.landlord);
    assert.equal(
      Number(await scalar(db, `select public.thread_sent_count($1)`, [id])),
      0,
      "the cap is per sender per booking, not per booking",
    );
    await send(db, id, "Mine is the first");
  });
});

// =============================================================================
// I. The pages. What a person is told, before they type.
// =============================================================================
test("013: the page says what the product does not do, above the box", async (t) => {
  const page = await src("thread-page.tsx");

  // THE REPAIR. A sub-test sat here asserting that thread-page.tsx CONTAINS
  // the no-filter sentence and that the characters "does not read, check or
  // filter" appear in the file before the characters "<form". Both are reads
  // of source text, and the second is weaker than it looks: it compares two
  // positions in a file, so a sentence rendered in a branch the form is not in
  // satisfies it, and reflowing the component can satisfy or break it without
  // changing a word anybody reads.
  //
  // It is now asserted on the rendered page, with the thread open, in
  // tests/thread-page-rendered.test.ts: the sentence is in front of a reader,
  // the box exists, and the bold element carrying the sentence comes before
  // the box in document order. Removed here rather than kept beside it,
  // because two reds for one fault is how RN-FOCUS was sent chasing a focus
  // bug that did not exist.

  await t.test("and so is every other bad-news sentence", () => {
    for (const claim of [
      "Neither of you can edit or take back a message",
      "The notice does not contain the message",
      "Nothing is emailed",
      "30 days after it ends",
      "they are removed",
    ])
      assert.ok(page.includes(claim), `missing: ${claim}`);
  });

  await t.test("it invents no address and promises no reply", () => {
    assert.equal(/mailto:/i.test(page), false);
    assert.equal(
      /within \d|response time|we aim to|get back to you|as soon as possible|business days/i.test(
        page,
      ),
      false,
    );
  });

  await t.test(
    "it does not pretend to be a report channel, and links to the one that is",
    () => {
      assert.match(page, /This is not a way to report anybody/);
      assert.match(page, /\/report\?booking=/);
    },
  );

  await t.test("and there are no em dashes in it", () => {
    assert.equal(page.includes("\u2014"), false);
  });

  await t.test(
    "the report page says the opposite thing, so the two boxes cannot be confused",
    async () => {
      const whole = await src("report-page.tsx");
      // uncommented(), because that page's own head comment contains the
      // string "no mailto: here" while explaining that there is none. This is
      // the fifth round to meet that trap and the fourth to write it down;
      // ROUND-SPEAK.md section 5 reports that I walked into it anyway.
      const report = uncommented(whole);
      assert.match(report, /This is not a message to anybody/);
      // Everything an earlier change pinned about that page still holds.
      assert.ok(report.indexOf("Nobody reads it") < report.indexOf("<form"));
      assert.equal(/mailto:/i.test(report), false);
    },
  );

  await t.test(
    "the demo at /messages no longer announces a feature the product has",
    async () => {
      const demo = await src("messages-page.tsx");
      assert.equal(
        demo.includes("Messages coming soon"),
        false,
        "a product that announces a feature it already shipped is the same defect as one that denies having it",
      );
      assert.match(demo, /This conversation is a demo/);
    },
  );

  await t.test(
    "and /privacy no longer says there is no messaging inside RabbitNest",
    async () => {
      // THE REPAIR. This read privacy-page.tsx as text and matched the
      // sentence across a possible newline, which is the tell: the pattern had
      // `\s*\n?\s*` in it because the pin was tracking where PRETTIER had put
      // the line break, not what a reader is told. Reflow the file and it goes
      // red; move the sentence into a shared component and it goes red; write
      // the sentence inside a branch that never renders and it stays green.
      //
      // The subject is now the rendered page: /privacy mounted with the
      // product's own providers and its own stylesheet, with anything
      // aria-hidden or undrawn left out. The whitespace question disappears
      // because the text is flattened after React has produced it.
      const view = await renderPage("privacy-page.tsx", "Privacy");
      try {
        const said = visibleText(view);
        assert.equal(
          said.includes("no messaging inside RabbitNest"),
          false,
          "it said exactly this until 013 existed, which is the same correction 011 forced on 'there is no way to report a person'",
        );
        assert.ok(
          said.includes(
            "does not read, check or filter what either of you writes",
          ),
          "the no-filter fact is not on the rendered privacy page",
        );
        // The page names the migration the promise comes from, so a reader can
        // check it. That is rendered text too, not a file reference.
        assert.ok(said.includes("014_booking_messages.sql"), said.slice(0, 200));
      } finally {
        view.cleanup();
      }
    },
  );

  await t.test(
    "the appointment card offers the thread only while the window is open",
    async () => {
      const card = await src("account-pages.tsx");
      assert.match(card, /landlord_contact_withdrawn === false/);
      assert.match(card, /\/bookings\/\$\{a\.id\}\/messages/);
      assert.ok(
        card.indexOf("landlord_contact_withdrawn === false") <
          card.indexOf("Messages about this viewing"),
        "the guard is the same field the two names are shown under, read rather than recomputed",
      );
    },
  );

  await t.test("DashboardNav still has seven items and not eight", async () => {
    const components = await src("components.tsx");
    const nav = components.slice(components.indexOf("DashboardNav"));
    assert.equal(
      /bookings\/[^"']*\/messages/.test(nav.slice(0, 3000)),
      false,
      "the strip already overflows 331px at 375px with seven; measured by an earlier change and not re-measured here",
    );
  });
});
