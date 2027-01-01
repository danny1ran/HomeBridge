// =============================================================================
// RN-PRY. The row level security policies, attacked rather than applied.
//
// Every earlier round that touched the migrations checked that they APPLY,
// that each runs in one transaction, and that the numbering is sane. None
// attacked a policy. The browser talks to PostgREST directly for most reads,
// so a policy is the only thing between one student and another student's
// row, and until this file nothing in this repository had tried to get past
// one.
//
// THE INSTRUMENT, FIRST, BECAUSE A GREEN ATTACK RUN PROVES NOTHING WITHOUT IT.
// RN-TXN's lesson was that PGlite wrapped a multi-statement db.exec in an
// implicit transaction and hid a whole defect class by construction. The
// equivalent question here is whether this harness enforces RLS at all, or
// connects as an owner for whom RLS is bypassed. Part A answers it two ways:
// it reads rolsuper and rolbypassrls off the role the attacks actually run
// as, and it breaks a policy on purpose and watches the attack succeed. An
// attack that fails is only evidence once a deliberately broken policy has
// been seen to let the same attack through.
//
// WHAT THIS HARNESS GETS WRONG, STATED RATHER THAN IMPLIED. The prelude every
// database test in this repository shares says
//
//   alter default privileges in schema public grant all on tables to postgres,
//    anon, authenticated, service_role;
//
// which is MORE permissive than a Supabase project, where 007 removed those
// defaults. For a table a migration revokes and re-grants by name the two
// agree. For one it does not, this harness hands `authenticated` everything.
// So an attack that SUCCEEDS here must have its grant traced back to a line
// in a migration before it is believed, and part D does that for the one
// finding in this file. An attack that FAILS here fails a fortiori.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const ids = {
  landlordA: "90000000-0000-4000-8000-000000000001",
  studentA: "90000000-0000-4000-8000-000000000002",
  studentB: "90000000-0000-4000-8000-000000000003",
  landlordB: "90000000-0000-4000-8000-000000000004",
};
const ALL = [
  "001_homebridge.sql", "002_integrity.sql", "003_coordinates.sql",
  "004_booking_snapshot.sql", "005_owner_ads.sql", "006_notifications.sql",
  "007_pin_required.sql", "008_contact_retention.sql", "009_contact_window.sql",
  "010_landlord_identity.sql", "011_account_log.sql", "012_safety_reports.sql",
  "013_pseudonymise.sql", "014_booking_messages.sql",
  "015_one_rule_one_place.sql", "016_bucket_ceilings.sql",
  "017_image_ceiling_atomic.sql", "018_photograph_before_row.sql",
  "019_withdrawn_public.sql",
];

async function freshDatabase() {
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
  for (const file of ALL)
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  const meta: Record<string, [string, string]> = {
    landlordA: ["Owner Alpha Fictional", "landlord"],
    studentA: ["Mai Fictional Alpha", "student"],
    studentB: ["Bao Fictional Beta", "student"],
    landlordB: ["Owner Beta Fictional", "landlord"],
  };
  for (const [key, id] of Object.entries(ids))
    await db.query(`insert into auth.users values($1,$2,$3)`, [
      id, `${key}@fictional.invalid`,
      JSON.stringify({ full_name: meta[key][0], role: meta[key][1] }),
    ]);
  return db;
}

// A signed-in browser: the role PostgREST uses, with the token's subject in
// the setting auth.uid() reads. Not an Express helper: the helpers are not
// what protects the row.
const as = async (db: PGlite, id: string, role = "authenticated") => {
  await db.exec(`reset role; set role ${role};`);
  await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [id]);
};
const asTableOwner = (db: PGlite) => db.exec(`reset role;`);
const scalar = async (db: PGlite, sql: string, params: unknown[] = []) =>
  Object.values((await db.query<Record<string, unknown>>(sql, params)).rows[0])[0];
const rowCount = async (db: PGlite, sql: string, params: unknown[] = []) =>
  (await db.query(sql, params)).rows.length;
const listing = async (db: PGlite, who: string, title: string) => {
  await as(db, who);
  return (await scalar(db,
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
     values($1,$2,'A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
    [who, title])) as string;
};

// =============================================================================
// A. THE INSTRUMENT. Nothing below part A means anything until these pass.
// =============================================================================
test("A. the harness enforces row level security, proved and not assumed", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());

  await t.test("the role the attacks run as is neither superuser nor BYPASSRLS", async () => {
    await as(db, ids.studentA);
    const who = (await db.query<Record<string, unknown>>(
      `select current_user as who,
        (select rolsuper from pg_roles where rolname=current_user) as super,
        (select rolbypassrls from pg_roles where rolname=current_user) as bypass,
        auth.uid()::text as uid`)).rows[0];
    assert.equal(who.who, "authenticated");
    assert.equal(who.super, false, "a superuser bypasses RLS by default and would prove nothing");
    assert.equal(who.bypass, false, "a BYPASSRLS role would prove nothing either");
    assert.equal(who.uid, ids.studentA);
  });

  // The negative control, and the reason every seed in this file goes through
  // as(). Forget the set role and the same query answers with everything.
  await t.test("NEGATIVE CONTROL: the same query as the table owner sees every row", async () => {
    await asTableOwner(db);
    const owner = (await db.query<Record<string, unknown>>(
      `select current_user as who,
        (select rolsuper from pg_roles where rolname=current_user) as super`)).rows[0];
    assert.equal(owner.super, true);
    await as(db, ids.studentA);
    await db.query(`insert into public.profiles(id,full_name,email,role) select id, raw_user_meta_data->>'full_name', email, raw_user_meta_data->>'role' from auth.users on conflict do nothing`)
      .catch(async () => {
        await asTableOwner(db);
        await db.query(`insert into public.profiles(id,full_name,email,role) select id, raw_user_meta_data->>'full_name', email, raw_user_meta_data->>'role' from auth.users on conflict do nothing`);
      });
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select id from public.profiles`), 1,
      "signed in as one student, one profile row");
    await asTableOwner(db);
    assert.equal(await rowCount(db, `select id from public.profiles`), 4,
      "as the table owner, all four: a test that forgot set role would pass on nothing");
  });

  // The positive control the round is not allowed to skip. Break a policy on
  // purpose, watch the attack land, put it back, compare the definition.
  await t.test("POSITIVE CONTROL: a deliberately broken policy lets the attack through", async () => {
    const definition = () => scalar(db,
      `select pg_get_expr(polqual,polrelid) from pg_policy where polname='profile_self_read'`);
    await asTableOwner(db);
    const original = await definition();
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select id,email from public.profiles`), 1);

    await asTableOwner(db);
    await db.exec(`alter policy profile_self_read on public.profiles using (true);`);
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select id,email from public.profiles`), 4,
      "with the predicate broken the attack reads every student's email");

    await asTableOwner(db);
    await db.exec(`alter policy profile_self_read on public.profiles using (id=auth.uid());`);
    assert.equal(await definition(), original, "the policy is byte for byte what it was");
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select id,email from public.profiles`), 1);
  });
});

// =============================================================================
// B. THE PROMISES, ATTACKED. Named first, then tried.
// =============================================================================
test("B. a signed-in student cannot reach what belongs to another", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  const P1 = await listing(db, ids.landlordA, "Room above the fictional bakery");
  const P2 = await listing(db, ids.landlordA, "Room that gets withdrawn");
  await as(db, ids.landlordA);
  const slot = (await scalar(db,
    `select public.manage_slot($1,now()+interval '3 days',now()+interval '3 days'+interval '30 minutes','virtual','https://meet.fictional.invalid/secret-room')`,
    [P1])) as string;
  const free = (await scalar(db,
    `select public.manage_slot($1,now()+interval '5 days',now()+interval '5 days'+interval '30 minutes','virtual','https://meet.fictional.invalid/unbooked-secret')`,
    [P1])) as string;
  await as(db, ids.studentB);
  const booking = (await scalar(db, `select public.book_viewing($1)`, [slot])) as string;
  await db.query(`select public.send_booking_message($1,$2)`,
    [booking, "My fictional phone number is 905-555-0100"]);
  await db.query(`insert into public.saved_properties(student_id,property_id) values($1,$2)`,
    [ids.studentB, P1]);
  await as(db, ids.landlordA);
  await db.query(`update public.properties set status='unavailable' where id=$1`, [P2]);

  // "My messages are mine."
  await t.test("another student's booking thread is not readable, by table or by RPC", async () => {
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select body from public.booking_messages`), 0);
    await assert.rejects(() => db.query(`select public.booking_thread($1)`, [booking]), /Not permitted/);
    await assert.rejects(() => db.query(`select public.send_booking_message($1,$2)`, [booking, "intruder"]), /Not permitted/);
    await assert.rejects(() => db.query(
      `insert into public.booking_messages(booking_id,sender_id,body) values($1,auth.uid(),'intruder')`, [booking]),
      /row-level security/);
  });

  // "A landlord cannot see who else asked", and its mirror.
  await t.test("another person's booking row, and the meeting URL on it, stay shut", async () => {
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select id,student_id from public.bookings`), 0);
    assert.equal(await rowCount(db, `select meeting_url from public.viewing_slots`), 0);
    assert.equal(await rowCount(db, `select meeting_url from public.viewing_slots where id=$1`, [free]), 0);
    // And the one projection that IS public does not carry the URL.
    const columns = Object.keys((await db.query(`select * from public.available_slots($1)`, [P1])).rows[0] ?? {});
    assert.deepEqual(columns, ["id", "start_time", "end_time", "viewing_type"]);
  });

  // "My address is not public." profiles is self-read only; a stranger's name
  // reaches the page through listing_owner(), which gives a given name alone.
  await t.test("no other profile row, and no email, reaches a signed-in student", async () => {
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select id,email from public.profiles where id<>auth.uid()`), 0);
    assert.equal(await rowCount(db, `select id from public.account_events`), 0);
    assert.equal(await rowCount(db, `select id,title,body from public.notifications`), 0);
  });

  // "A withdrawn room disappears."
  await t.test("a withdrawn listing, its owner panel and its photographs all go at once", async () => {
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select id from public.properties where id=$1`, [P2]), 0);
    assert.equal(await rowCount(db, `select * from public.listing_owner($1)`, [P2]), 0);
    await asTableOwner(db);
    await db.query(`insert into public.property_images(property_id,image_url) values($1,'https://fictional.invalid/x.jpg')`, [P2]);
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select image_url from public.property_images where property_id=$1`, [P2]), 0,
      "image_read's EXISTS runs under the reader's own policy on properties, so the photographs go with the row");
  });

  // "Another user's saved list."
  await t.test("a saved list cannot be read, added to in someone else's name, or emptied", async () => {
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select id from public.saved_properties`), 0);
    await assert.rejects(() => db.query(
      `insert into public.saved_properties(student_id,property_id) values($1,$2)`, [ids.studentB, P1]),
      /row-level security/);
    assert.equal(await rowCount(db, `delete from public.saved_properties where student_id=$1 returning id`, [ids.studentB]), 0);
  });

  // "A safety report about me." The schema has no subject column at all: a
  // report names a booking and a property, never a person, and only its
  // author may read it. The landlord it is written about cannot.
  await t.test("a safety report is readable by its author and by nobody else", async () => {
    await as(db, ids.studentB);
    await db.query(
      `insert into public.safety_reports(author_id,booking_id,property_id,kind,body)
       values(auth.uid(),$1,$2,'frightened_or_pressured','A fictional account of what happened at the viewing.')`,
      [booking, P1]);
    assert.equal(await rowCount(db, `select id from public.safety_reports`), 1);
    await as(db, ids.landlordA);
    assert.equal(await rowCount(db, `select id from public.safety_reports`), 0,
      "the owner of the property the report is about cannot read it");
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `select id from public.safety_reports`), 0);
  });

  await t.test("the role on a profile cannot be raised, because the grant is by column", async () => {
    await as(db, ids.studentA);
    await assert.rejects(() => db.query(`update public.profiles set role='landlord' where id=auth.uid()`),
      /permission denied/);
    assert.equal(await scalar(db, `select public.my_role()`), "student");
    const granted = (await db.query<Record<string, unknown>>(
      `select column_name from information_schema.column_privileges
        where table_name='profiles' and grantee='authenticated' and privilege_type='UPDATE'
        order by column_name`)).rows.map((r) => r.column_name);
    assert.deepEqual(granted, ["full_name", "preferred_timezone"],
      "two columns, and role is not one of them: the policy alone would have allowed this");
  });

  // The two halves of property_update refuse in two different ways, and the
  // difference matters when reading a green result. A row the USING clause
  // excludes is simply not there to update, so the statement succeeds and
  // touches NOTHING; it does not raise. Only a row USING admits, whose new
  // values the WITH CHECK then refuses, raises. A test that expected a
  // rejection from the first case would be measuring nothing, which is the
  // mistake this round made on its first pass and is recording here.
  await t.test("a stranger cannot edit, and cannot quietly take, a listing", async () => {
    await as(db, ids.studentA);
    assert.equal(await rowCount(db, `update public.properties set monthly_rent=1 where id=$1 returning id`, [P1]), 0,
      "no raise: the USING clause leaves the row invisible to the UPDATE");
    await as(db, ids.landlordB);
    assert.equal(await rowCount(db,
      `update public.properties set landlord_id=$2 where id=$1 returning id`, [P1, ids.landlordB]), 0);
    await asTableOwner(db);
    assert.equal(await scalar(db, `select landlord_id from public.properties where id=$1`, [P1]), ids.landlordA,
      "and the row is unchanged, checked as the table owner rather than taken on the row count");
  });
});

// =============================================================================
// C. THE FOUR MUTATIONS. Each watched going red, then put back and compared.
// =============================================================================
test("C. each check above is load bearing, proved by breaking the policy it rests on", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  const P1 = await listing(db, ids.landlordA, "Room above the fictional bakery");
  await as(db, ids.landlordA);
  const slot = (await scalar(db,
    `select public.manage_slot($1,now()+interval '3 days',now()+interval '3 days'+interval '30 minutes','virtual','https://meet.fictional.invalid/secret-room')`,
    [P1])) as string;
  await as(db, ids.studentB);
  const booking = (await scalar(db, `select public.book_viewing($1)`, [slot])) as string;
  await db.query(`select public.send_booking_message($1,$2)`, [booking, "A fictional message"]);
  await db.query(`insert into public.saved_properties(student_id,property_id) values($1,$2)`, [ids.studentB, P1]);

  const definition = (name: string) => scalar(db,
    `select coalesce(pg_get_expr(polqual,polrelid),'')||'|'||coalesce(pg_get_expr(polwithcheck,polrelid),'')
       from pg_policy where polname=$1`, [name]);

  // Mutate, watch the attack land, restore, compare the definition.
  const mutation = async (
    label: string, policy: string, breakIt: string, restore: string,
    attack: () => Promise<void>,
  ) => {
    await t.test(label, async () => {
      await asTableOwner(db);
      const before = await definition(policy);
      await attack();                       // green with the policy as written
      await asTableOwner(db);
      await db.exec(breakIt);
      await assert.rejects(async () => { await attack(); },
        "with the policy mutated the check must fail, or it was never measuring it");
      await asTableOwner(db);
      await db.exec(restore);
      assert.equal(await definition(policy), before,
        "restored from the definition taken before the edit, compared character for character");
      await attack();                       // green again
    });
  };

  await mutation(
    "booking_message_party_read: widen it and a stranger reads the thread",
    "booking_message_party_read",
    `alter policy booking_message_party_read on public.booking_messages using (true);`,
    `alter policy booking_message_party_read on public.booking_messages using (public.booking_party(booking_id) and public.booking_contact_open(booking_id));`,
    async () => {
      await as(db, ids.studentA);
      assert.equal(await rowCount(db, `select body from public.booking_messages`), 0);
    });

  await mutation(
    "profile_self_read: widen it and every student's email is readable",
    "profile_self_read",
    `alter policy profile_self_read on public.profiles using (true);`,
    `alter policy profile_self_read on public.profiles using (id=auth.uid());`,
    async () => {
      await as(db, ids.studentA);
      assert.equal(await rowCount(db, `select email from public.profiles where id<>auth.uid()`), 0);
    });

  await mutation(
    "saved_self: widen the WITH CHECK and one student writes another's saved list",
    "saved_self",
    `alter policy saved_self on public.saved_properties with check (true);`,
    `alter policy saved_self on public.saved_properties with check (student_id=auth.uid() and public.my_role()='student');`,
    async () => {
      await as(db, ids.studentA);
      await assert.rejects(() => db.query(
        `insert into public.saved_properties(student_id,property_id) values($1,$2)`, [ids.studentB, P1]),
        /row-level security/);
    });

  await mutation(
    "bookings_participant: widen it and a stranger counts who else asked",
    "bookings_participant",
    `alter policy bookings_participant on public.bookings using (true);`,
    `alter policy bookings_participant on public.bookings using (student_id=auth.uid() or public.owns_property(property_id));`,
    async () => {
      await as(db, ids.studentA);
      assert.equal(await rowCount(db, `select id,student_id from public.bookings`), 0);
    });
});

// =============================================================================
// D. THE ONE HOLE. A policy that says WHICH ROWS and not WHICH COLUMNS.
// =============================================================================
// 001 grants UPDATE on public.profiles BY COLUMN, two columns, and 006 grants
// UPDATE on public.notifications by column, one column. Both close the hole a
// row-only policy leaves. 001 grants UPDATE on public.properties with no
// column list at all, and property_update restricts the ROW to the landlord's
// own and the COLUMNS not at all. Two of that table's columns are provenance
// the browser trusts rather than content the landlord wrote:
//
//   created_at  is the default sort key of the public search results
//               (client/src/public-pages.tsx:164, the else-branch) and of the
//               signed-in list's "newest" (client/src/v7-pages.tsx:60).
//   is_demo     decides whether the map tells a student "Approximate sample
//               pin, not a real rental address." (client/src/property-map.tsx)
//               and whether the card carries the SAMPLE tag.
//
// THIS GRANT IS THE PRODUCT OWNER'S, in 001. It is reported with a
// reproduction and not rewritten here. These two tests assert the hole as it
// stands today, so that the day it is closed they go red and say why.
test("D. properties: the row is restricted and the columns are not", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  const honest = await listing(db, ids.landlordB, "An honest fictional room listed today");
  const cheat = await listing(db, ids.landlordA, "A stale fictional room from months ago");

  await t.test("the grant is table-wide, where the same file's grant on profiles is not", async () => {
    await as(db, ids.studentA);
    const byColumn = await rowCount(db,
      `select 1 from information_schema.column_privileges
        where table_name='properties' and grantee='authenticated' and privilege_type='UPDATE'
         and column_name not in (select column_name from information_schema.columns where table_name='properties')`);
    assert.equal(byColumn, 0);
    const tableWide = (await db.query<Record<string, unknown>>(
      `select privilege_type from information_schema.table_privileges
        where table_name='properties' and grantee='authenticated' order by privilege_type`)).rows.map((r) => r.privilege_type);
    assert.deepEqual(tableWide, ["INSERT", "SELECT", "UPDATE"],
      "UPDATE is held at table level, so every column of an own row is writable");
  });

  await t.test("a landlord writes created_at and takes the top of the default search order", async () => {
    await as(db, ids.landlordA);
    await db.query(`update public.properties set created_at=now()-interval '300 days' where id=$1`, [cheat]);
    await as(db, ids.studentA);
    const before = (await db.query<Record<string, unknown>>(
      `select title from public.properties order by created_at desc`)).rows.map((r) => r.title);
    assert.equal(before[0], "An honest fictional room listed today");

    await as(db, ids.landlordA);
    const written = await db.query(
      `update public.properties set created_at=now()+interval '3650 days' where id=$1 returning id`, [cheat]);
    assert.equal(written.rows.length, 1, "the policy permits the row and says nothing about the column");

    await as(db, ids.studentA);
    const after = (await db.query<Record<string, unknown>>(
      `select title from public.properties order by created_at desc`)).rows.map((r) => r.title);
    assert.equal(after[0], "A stale fictional room from months ago",
      "the stale listing now sorts first for every student, for the next ten years");
  });

  await t.test("a landlord writes is_demo and the map calls a real address a sample pin", async () => {
    await as(db, ids.landlordA);
    assert.equal(await scalar(db, `update public.properties set is_demo=true where id=$1 returning is_demo`, [cheat]), true);
    await as(db, ids.studentA);
    assert.equal(await scalar(db, `select is_demo from public.properties where id=$1`, [cheat]), true);
  });

  // The WITH CHECK does hold the one column that would be theft, so the hole
  // is bounded: a landlord rewrites their own row's provenance, never takes
  // another landlord's row.
  await t.test("landlord_id is held by the WITH CHECK, so the hole is provenance and not theft", async () => {
    await as(db, ids.landlordA);
    await assert.rejects(() => db.query(
      `update public.properties set landlord_id=$2 where id=$1`, [cheat, ids.landlordB]), /row-level security/);
    assert.equal(await scalar(db, `select landlord_id from public.properties where id=$1`, [cheat]), ids.landlordA);
  });
});
