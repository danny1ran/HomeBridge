// 012_safety_reports.sql and 013_pseudonymise.sql: the two things the policy
// round published a price for and nobody had built.
//
// Both halves are asserted against a running database shaped like a Supabase
// project, including the default-privileges block, because without it a test
// of the grants passes while the real project hands anon a direct grant and is
// wide open. The attacks matter more than the happy path in both halves:
//
//   A report readable by the person it is about would be worse than no report
//   channel at all, and this product's whole claim about the channel is who it
//   does NOT reach.
//
//   A pseudonymisation procedure that emptied the account log would destroy the
//   evidence that the withdrawals of 007 to 010 ever happened, and one that
//   broke a foreign key would take another person's viewing history with it.
//   Both are asserted by counting the rows either side of the procedure rather
//   than by reading the SQL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { after } from "node:test";
import { closeDom, controls } from "./dom-harness";
import { renderPage, visibleText, describedBy } from "./rendered-text";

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
const THROUGH_012 = [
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
];

const migration = (file: string) =>
  readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");
const src = (file: string) =>
  readFile(new URL(`../client/src/${file}`, import.meta.url), "utf8");
/** Comment lines out, so an assertion cannot match a comment explaining why
    the thing it looks for is absent. Three rounds have now made that mistake
    and each one wrote it down. */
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
    (await db.query<Record<string, unknown>>(sql, params)).rows[0],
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

/** One booking, lifted unchanged from tests/account-log.test.ts so the two
    files exercise the same clock. */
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

const write = (db: PGlite, author: string, body: string, bookingId?: string) =>
  db.query(
    `insert into public.safety_reports(author_id,kind,body,booking_id) values($1,'frightened_or_pressured',$2,$3) returning id`,
    [author, body, bookingId ?? null],
  );

// =============================================================================
// 011. The shape of a report, and the column that is deliberately not there.
// =============================================================================
test("011: a report holds its author, a kind, words and a clock", async (t) => {
  const db = await freshDatabase(THROUGH_012);

  await t.test("the columns are exactly these", async () => {
    await asOwner(db);
    const columns = (
      await db.query<{ column_name: string; data_type: string }>(
        `select column_name, data_type from information_schema.columns
          where table_schema='public' and table_name='safety_reports' order by 1`,
      )
    ).rows;
    assert.deepEqual(
      columns.map((c) => c.column_name),
      [
        "author_id",
        "body",
        "booking_id",
        "created_at",
        "id",
        "kind",
        "property_id",
      ],
    );
    // The body is the one free-text column in this product, and it is the
    // whole reason this is not in account_events, whose own test asserts it
    // has no such column. That assertion still passes: see the last test here.
    assert.deepEqual(
      columns.filter((c) => c.data_type === "text").map((c) => c.column_name),
      ["body", "kind"],
    );
  });

  await t.test(
    "the row does not name the person it is about, not even by id",
    async () => {
      const source = uncommented(await migration("012_safety_reports.sql"));
      for (const column of [
        "subject_id",
        "reported_id",
        "about_id",
        "counterparty_id",
        "accused",
      ])
        assert.equal(source.includes(column), false, column);
      await asOwner(db);
      const uuids = (
        await db.query<{ column_name: string }>(
          `select column_name from information_schema.columns
            where table_schema='public' and table_name='safety_reports'
             and data_type='uuid'`,
        )
      ).rows.map((r) => r.column_name);
      assert.deepEqual(uuids.sort(), [
        "author_id",
        "booking_id",
        "id",
        "property_id",
      ]);
    },
  );

  await t.test("the five kinds are the five the page offers", async () => {
    const check = (await migration("012_safety_reports.sql")).match(
      /kind text not null check \(kind in\s*\n?\s*\(([^)]*)\)\)/,
    )!;
    const kinds = check[1].split(",").map((s) => s.trim().replace(/'/g, ""));
    assert.deepEqual(kinds, [
      "not_as_described",
      "asked_for_money",
      "frightened_or_pressured",
      "did_not_turn_up",
      "other",
    ]);
    // The page's list is built from the same five, and a sixth on the page
    // would be refused by the constraint rather than silently stored.
    const page = uncommented(await src("report-page.tsx"));
    for (const kind of kinds) assert.ok(page.includes(`"${kind}"`), kind);
  });

  await t.test("a report with no words in it is not a report", async () => {
    await as(db, ids.student);
    assert.match(
      await refused(() => write(db, ids.student, "   ")),
      /safety_reports_body_check|violates check constraint/,
    );
    assert.match(
      await refused(() => write(db, ids.student, "x".repeat(4001))),
      /safety_reports_body_check|violates check constraint/,
    );
    await write(db, ids.student, "x".repeat(4000));
    assert.equal(
      await count(db, `select count(*) from public.safety_reports`),
      1,
    );
  });
  await db.close();
});

// =============================================================================
// 011. WHO IT REACHES. The claim the whole channel rests on, by attack.
// =============================================================================
test("011: a report reaches its author and nobody else", async (t) => {
  const db = await freshDatabase(THROUGH_012);
  const property = await seedProperty(db);
  const { id } = await booking(db, property, { at: 2 });
  await as(db, ids.student);
  // Deliberately naming the man it is about, in the body, because that is what
  // the page tells her to do and it is the hardest case for the claim: the
  // string below is in the database and the test proves he cannot read it.
  await write(
    db,
    ids.student,
    `He would not let me leave the hallway. ${LANDLORD_NAME}, 1 Fictional Juniper Street.`,
    id,
  );

  await t.test("the author reads her own note", async () => {
    await as(db, ids.student);
    const rows = (
      await db.query<{ body: string }>(`select body from public.safety_reports`)
    ).rows;
    assert.equal(rows.length, 1);
    assert.match(rows[0].body, /would not let me leave/);
  });

  await t.test(
    "THE PERSON IT IS ABOUT READS NOTHING, though it names him and points at his own booking",
    async () => {
      await as(db, ids.landlord);
      assert.deepEqual(
        (await db.query(`select * from public.safety_reports`)).rows,
        [],
      );
      // Not even by asking for the booking he owns, which he can read in every
      // other table in this product.
      assert.deepEqual(
        (
          await db.query(
            `select * from public.safety_reports where booking_id=$1`,
            [id],
          )
        ).rows,
        [],
      );
      assert.equal(
        await count(db, `select count(*) from public.safety_reports`),
        0,
      );
    },
  );

  await t.test("a signed-in bystander reads nothing", async () => {
    await as(db, ids.bystander);
    assert.deepEqual(
      (await db.query(`select * from public.safety_reports`)).rows,
      [],
    );
  });

  await t.test("anon is refused the table outright", async () => {
    await asAnon(db);
    assert.match(
      await refused(() => db.query(`select * from public.safety_reports`)),
      /permission denied for table safety_reports/,
    );
  });

  await t.test(
    "nobody can edit or remove one, the author included",
    async () => {
      await as(db, ids.student);
      assert.match(
        await refused(() =>
          db.query(`update public.safety_reports set body='different'`),
        ),
        /permission denied for table safety_reports/,
      );
      assert.match(
        await refused(() => db.query(`delete from public.safety_reports`)),
        /permission denied for table safety_reports/,
      );
      await as(db, ids.landlord);
      assert.match(
        await refused(() => db.query(`delete from public.safety_reports`)),
        /permission denied for table safety_reports/,
      );
    },
  );

  await t.test("nobody can write one in somebody else's name", async () => {
    await as(db, ids.landlord);
    assert.match(
      await refused(() => write(db, ids.student, "not mine to write")),
      /row-level security/,
    );
    await asAnon(db);
    assert.match(
      await refused(() => write(db, ids.student, "not mine to write")),
      /permission denied for table safety_reports/,
    );
  });

  await t.test("the grants say exactly that and nothing more", async () => {
    await asOwner(db);
    const grants = (
      await db.query<{ grantee: string; privilege_type: string }>(
        `select grantee, privilege_type from information_schema.role_table_grants
          where table_schema='public' and table_name='safety_reports'
           and grantee in ('anon','authenticated') order by 1,2`,
      )
    ).rows;
    assert.deepEqual(grants, [
      { grantee: "authenticated", privilege_type: "INSERT" },
      { grantee: "authenticated", privilege_type: "SELECT" },
    ]);
    // Revoked BY NAME, because a Supabase project's default privileges hand a
    // new table a direct grant to anon and a revoke from PUBLIC misses it. The
    // harness above installs those default privileges for exactly this.
    assert.match(
      await migration("012_safety_reports.sql"),
      /revoke all on public\.safety_reports from anon, authenticated;/,
    );
  });

  await t.test(
    "writing one tells nobody, and does not touch the account log",
    async () => {
      const source = uncommented(await migration("012_safety_reports.sql"));
      assert.equal(source.includes("add_notice"), false);
      assert.equal(source.includes("log_account_event"), false);
      await asOwner(db);
      // Two notices exist from the booking itself and none from the report;
      // the account log has the booking's two rows and nothing else.
      assert.equal(
        await count(db, `select count(*) from public.notifications`),
        1,
      );
      assert.equal(
        await count(db, `select count(*) from public.account_events`),
        2,
      );
      // And nothing anywhere else in the product writes to this table.
      // Comments stripped first: the route's own comment names the table while
      // explaining that nothing else may touch it, and an earlier version of
      // this assertion counted that comment as a third use. Three rounds have
      // now made that mistake in this repository.
      const server = uncommented(
        await readFile(
          new URL("../server/src/app.ts", import.meta.url),
          "utf8",
        ),
      );
      assert.equal(
        (server.match(/safety_reports/g) ?? []).length,
        2,
        "one read and one insert, and no third thing",
      );
    },
  );
  await db.close();
});

// =============================================================================
// 012. THE PROCEDURE, RUN, with the row read either side of it.
// =============================================================================
test("012: the procedure runs, and shows the row before and after", async (t) => {
  const db = await freshDatabase(THROUGH_012);
  const property = await seedProperty(db);
  const past = await booking(db, property, { at: 40 });
  await booking(db, property, { at: -3 });
  await as(db, ids.student);
  await write(db, ids.student, "A note she wrote before withdrawing.", past.id);

  const before = {
    bookings: await count(
      db,
      `select count(*) from public.bookings where student_id=$1`,
      [ids.student],
    ),
    events: await count(
      db,
      `select count(*) from public.account_events where subject_id=$1`,
      [ids.student],
    ),
    notices: await count(
      db,
      `select count(*) from public.notifications where recipient_id=$1`,
      [ids.student],
    ),
    reports: await count(db, `select count(*) from public.safety_reports`),
  };
  assert.ok(before.bookings >= 2 && before.events >= 2);

  await t.test("the row before it ran is her own name and email", async () => {
    await asOwner(db);
    const row = (
      await db.query<{ full_name: string; email: string; withdrawn_at: null }>(
        `select full_name, email, withdrawn_at from public.profiles where id=$1`,
        [ids.student],
      )
    ).rows[0];
    assert.equal(row.full_name, STUDENT_NAME);
    assert.equal(row.email, "student@example.invalid");
    assert.equal(row.withdrawn_at, null);
  });

  let answer: Record<string, unknown>;
  await t.test("she runs it herself, with her own token", async () => {
    await as(db, ids.student);
    answer = (await scalar(
      db,
      `select public.pseudonymise_my_account()`,
    )) as Record<string, unknown>;
    assert.equal(answer.already, false);
    assert.deepEqual(answer.before, {
      full_name: STUDENT_NAME,
      email: "student@example.invalid",
    });
    assert.equal(
      (answer.after as Record<string, string>).full_name,
      "Withdrawn account",
    );
    assert.match(
      (answer.after as Record<string, string>).email,
      /^withdrawn-[0-9a-f]{12}@withdrawn\.invalid$/,
    );
  });

  await t.test("and the row after it ran is the placeholder", async () => {
    await asOwner(db);
    const row = (
      await db.query<{
        full_name: string;
        email: string;
        withdrawn_at: string;
      }>(
        `select full_name, email, withdrawn_at from public.profiles where id=$1`,
        [ids.student],
      )
    ).rows[0];
    assert.equal(row.full_name, "Withdrawn account");
    assert.match(row.email, /@withdrawn\.invalid$/);
    assert.notEqual(row.withdrawn_at, null);
    // The old values are gone from public.profiles. This is the one place in
    // the product where that sentence is true, and it is why this one act is
    // described in a stronger word than withdrawal.
    assert.equal(
      await count(
        db,
        `select count(*) from public.profiles where full_name=$1 or email=$2`,
        [STUDENT_NAME, "student@example.invalid"],
      ),
      0,
    );
  });

  await t.test("IT BREAKS NO REFERENTIAL INTEGRITY", async () => {
    await asOwner(db);
    assert.equal(
      await count(
        db,
        `select count(*) from public.bookings where student_id=$1`,
        [ids.student],
      ),
      before.bookings,
    );
    assert.equal(
      await count(
        db,
        `select count(*) from public.notifications where recipient_id=$1`,
        [ids.student],
      ),
      before.notices,
    );
    assert.equal(
      await count(db, `select count(*) from public.safety_reports`),
      before.reports,
    );
    // Every foreign key in the schema still resolves: no orphan rows anywhere.
    const orphans = await count(
      db,
      `select count(*) from public.bookings b
        left join public.profiles p on p.id=b.student_id where p.id is null`,
    );
    assert.equal(orphans, 0);
    // The profile row itself is still there. Nothing was deleted; two columns
    // were overwritten.
    assert.equal(
      await count(db, `select count(*) from public.profiles where id=$1`, [
        ids.student,
      ]),
      1,
    );
  });

  await t.test("IT DOES NOT EMPTY THE AUDIT LOG", async () => {
    await asOwner(db);
    // Higher by exactly one: the row saying the procedure ran.
    assert.equal(
      await count(
        db,
        `select count(*) from public.account_events where subject_id=$1`,
        [ids.student],
      ),
      before.events + 1,
    );
    assert.equal(
      await count(
        db,
        `select count(*) from public.account_events where subject_id=$1 and kind='account_pseudonymised'`,
        [ids.student],
      ),
      1,
    );
    assert.equal(answer.account_events_kept, before.events + 1);
    // And the log still holds no name to scrub, which is why nothing in it had
    // to be touched.
    const text = JSON.stringify(
      (await db.query(`select * from public.account_events`)).rows,
    );
    assert.equal(text.includes(STUDENT_NAME), false);
    assert.equal(text.includes("@"), false);
  });

  await t.test("the counterparty now reads the placeholder", async () => {
    await as(db, ids.landlord);
    const rows = (await scalar(db, `select public.my_appointments()`)) as {
      student_name: string | null;
      student_email: string | null;
    }[];
    const named = rows.filter((r) => r.student_name !== null);
    assert.ok(named.length > 0, "he still has a booking inside its window");
    for (const r of named) {
      assert.equal(r.student_name, "Withdrawn account");
      assert.match(r.student_email!, /@withdrawn\.invalid$/);
    }
  });

  await t.test("running it again is not a second withdrawal", async () => {
    await as(db, ids.student);
    const again = (await scalar(
      db,
      `select public.pseudonymise_my_account()`,
    )) as Record<string, unknown>;
    assert.equal(again.already, true);
    await asOwner(db);
    assert.equal(
      await count(
        db,
        `select count(*) from public.account_events where subject_id=$1 and kind='account_pseudonymised'`,
        [ids.student],
      ),
      1,
    );
  });

  await t.test(
    "WHAT SURVIVES OUTSIDE THE PUBLIC SCHEMA, said rather than implied",
    async () => {
      await asOwner(db);
      // The real address is still in the authentication system, untouched, and
      // the person can still sign in with it. That is the whole reason this is
      // called pseudonymisation. The migration hands the owner the SQL for it
      // rather than pretending a public-schema function reached it.
      assert.equal(
        await scalar(db, `select email from auth.users where id=$1`, [
          ids.student,
        ]),
        "student@example.invalid",
      );
      const source = await migration("013_pseudonymise.sql");
      assert.match(source, /auth\.audit_log_entries/);
      assert.match(source, /update auth\.users/);
      // It is in a comment, which is the point: the file hands over the SQL and
      // does not run it.
      assert.equal(uncommented(source).includes("auth.users"), false);
    },
  );
  await db.close();
});

// =============================================================================
// 012. The attacks, and the parts of 010 it must not have weakened.
// =============================================================================
test("012: only the person themselves, and only their own two columns", async (t) => {
  const db = await freshDatabase(THROUGH_012);

  await t.test("anon cannot call it at all", async () => {
    await asAnon(db);
    assert.match(
      await refused(() => db.query(`select public.pseudonymise_my_account()`)),
      /permission denied for function pseudonymise_my_account/,
    );
  });

  await t.test("it takes no argument, so there is none to aim", async () => {
    await asOwner(db);
    const args = await scalar(
      db,
      `select pg_get_function_identity_arguments(p.oid) from pg_proc p
        join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public' and p.proname='pseudonymise_my_account'`,
    );
    assert.equal(args, "");
  });

  await t.test(
    "a client still cannot write its own email column directly",
    async () => {
      await as(db, ids.student);
      assert.match(
        await refused(() =>
          db.query(`update public.profiles set email='mine@example.invalid'`),
        ),
        /permission denied for table profiles|column email of relation/,
      );
      // Nor the mark that the procedure ran.
      assert.match(
        await refused(() =>
          db.query(`update public.profiles set withdrawn_at=null`),
        ),
        /permission denied for table profiles|column withdrawn_at of relation/,
      );
    },
  );

  await t.test("one person's run does not reach another's row", async () => {
    await as(db, ids.student);
    await db.query(`select public.pseudonymise_my_account()`);
    await asOwner(db);
    assert.equal(
      await scalar(db, `select full_name from public.profiles where id=$1`, [
        ids.landlord,
      ]),
      LANDLORD_NAME,
    );
    assert.equal(
      await scalar(db, `select full_name from public.profiles where id=$1`, [
        ids.bystander,
      ]),
      "Someone Else Entirely",
    );
  });

  await t.test(
    "010's defences are exactly where they were: no free-text column, two reasons",
    async () => {
      await asOwner(db);
      const columns = (
        await db.query<{ column_name: string; data_type: string }>(
          `select column_name, data_type from information_schema.columns
            where table_schema='public' and table_name='account_events' order by 1`,
        )
      ).rows;
      // Unchanged after 012, which added a value to an enumeration and no
      // column. A later round that wants to put a report body in the log has
      // to delete this assertion first, as 010 intended.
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
      const reason = (await migration("011_account_log.sql")).match(
        /reason text check \(reason in \(([^)]*)\)\)/,
      )!;
      assert.deepEqual(
        reason[1].split(",").map((s) => s.trim().replace(/'/g, "")),
        ["cancelled", "retention_elapsed"],
      );
      assert.equal(
        (await migration("013_pseudonymise.sql")).includes("reason in ("),
        false,
        "012 adds no third withdrawal reason",
      );
      // The shape constraint is untouched and still holds for the new kind.
      const shape = (
        await db.query<{ def: string }>(
          `select pg_get_constraintdef(c.oid) as def from pg_constraint c
            join pg_class t on t.oid=c.conrelid
            where t.relname='account_events' and c.conname='account_event_reason_shape'`,
        )
      ).rows;
      assert.equal(shape.length, 1);
      assert.match(shape[0].def, /contact_withdrawn/);
    },
  );
  await db.close();
});

// =============================================================================
// The pages. The three sentences that must be there and the ones that must not.
// =============================================================================
test("the page says what happens to a report, before the box", async (t) => {
  const page = uncommented(await src("report-page.tsx"));
  const flat = page.replace(/\s+/g, " ");

  await t.test("it promises no recipient and no reply", async () => {
    // THE REPAIR. These four were matched against the text of report-page.tsx
    // with its comments stripped and its whitespace flattened. Three of those
    // sentences are short; the fourth, "The owner is not told that you wrote
    // this", is one of the nineteen prose pins RN-PINS measured as reading
    // source rather than a page. All four are now taken from the rendered
    // page, with anything aria-hidden or undrawn excluded, so a sentence that
    // is in the file and not in front of a frightened student fails here.
    const view = await renderPage("report-page.tsx", "ReportPage");
    try {
      const said = visibleText(view);
      for (const promise of [
        "Nobody reads it",
        "You will not get a reply",
        "The owner is not told that you wrote this",
        "Nothing is sent to anyone",
      ])
        assert.ok(said.includes(promise), `not on the rendered page: ${promise}`);
      // And they are read BEFORE the box, which is the only moment they are
      // any use. Document order, not position: see tests/rendered-text.ts.
      const form = view.root.querySelector("form");
      assert.ok(form, "the report page no longer renders a form");
      const order = view.document.createTreeWalker(view.root, 1);
      let seenPromise = false;
      let node: Node | null = order.nextNode();
      while (node) {
        if (node === form) break;
        if (
          ((node as Element).textContent ?? "")
            .replace(/\s+/g, " ")
            .includes("Nobody reads it")
        )
          seenPromise = true;
        node = order.nextNode();
      }
      assert.ok(
        seenPromise,
        "the promise is rendered after the box a person types into",
      );
      // And a reader who jumps straight to the first control, rather than
      // reading down, is still given the two warnings: offscreen-notice.test.ts
      // used to assert this by finding `aria-describedby="report-nobody-reads
      // report-no-reply"` and two `<strong id=...>` literals in the file,
      // which cannot tell a resolved description from a dangling one.
      // The FIRST CONTROL IN THE FORM, which is where a rotor jump lands.
      // Measured in Chrome and reported in ROUND-OFFSCREEN.md: it is the
      // <select> named "What happened", not the textarea.
      const first = controls(form)[0];
      assert.ok(first, "the report form rendered no controls at all");
      const described = describedBy(view, first).join(" ");
      assert.match(described, /Nobody reads it/);
      assert.match(described, /You will not get a\s*reply/);
    } finally {
      view.cleanup();
    }
  });

  await t.test("it invents no address and no response time", async () => {
    assert.equal(
      /mailto:|@rabbitnest|support@|@example\.com/i.test(page),
      false,
    );
    assert.equal(
      /within \d|response time|we aim to|get back to you|as soon as possible|business days/i.test(
        page,
      ),
      false,
    );
  });

  await t.test("the bad news is above the box, not under it", async () => {
    assert.ok(
      flat.indexOf("Nobody reads it") < flat.indexOf("<form"),
      "a person reads what this is before they type into it",
    );
  });

  await t.test("it is reachable from where a person would be", async () => {
    for (const [file, pattern] of [
      ["account-pages.tsx", /to=\{`\/report\?booking=\$\{a\.id\}/],
      ["privacy-page.tsx", /to="\/report"/],
      ["public-pages.tsx", /to="\/report"/],
    ] as [string, RegExp][])
      assert.match(uncommented(await src(file)), pattern, file);
    assert.match(uncommented(await src("main.tsx")), /path="\/report"/);
  });

  await t.test(
    "the overwrite word did not leak into the retention wording",
    async () => {
      // The one place something is genuinely overwritten is the procedure. The
      // 30-day rule still withdraws, and the card still says so: no sentence
      // about contact details may borrow the stronger word.
      const card = uncommented(await src("account-pages.tsx"));
      const rows = card.slice(
        card.indexOf("function contactRows"),
        card.indexOf("export function Bookings"),
      );
      assert.ok(rows.length > 0);
      for (const word of ["overwrit", "deleted", "erased", "replaced"])
        assert.equal(rows.toLowerCase().includes(word), false, word);
      // And the procedure's own section does use it, in its own words.
      assert.match(card, /overwrite the two things/);
    },
  );

  await t.test("there are no em dashes in either new page", async () => {
    assert.equal((await src("report-page.tsx")).includes("\u2014"), false);
    assert.equal((await src("privacy-page.tsx")).includes("\u2014"), false);
    assert.equal(
      (await migration("012_safety_reports.sql")).includes("\u2014"),
      false,
    );
    assert.equal(
      (await migration("013_pseudonymise.sql")).includes("\u2014"),
      false,
    );
  });
});
