// =============================================================================
// Round 019_withdrawn_public.sql, both parts, against the
// running schema rather than against its own comments.
//
// TWO DEFECTS, both of them downstream readers of the three columns 012 writes.
//
//   A. A student browsing with no token at all was introduced to an owner
//      whose given name was the word "Withdrawn", on the panel headed "What
//      RabbitNest knows about this owner", with no explanation anywhere near
//      it. That is listing_owner() taking the first word of a placeholder.
//      The before-arm below reproduces it through 017 and then asserts the
//      after, so the defect is on the record and not only its fix.
//
//   B. The appointment card recognised a withdrawn account by the FINGERPRINT
//      of 012's values, the email against "@withdrawn.invalid" and the name
//      against "Withdrawn account", and an earlier change shipped that knowing it was
//      unsound. Both directions of the unsoundness are measured here against
//      the grants rather than argued: a person may type a new name afterwards
//      and keep an undeliverable address, and a person may type that exact
//      name without having withdrawn anything.
//
// WHAT THESE CANNOT DO. There is no DOM harness in this repository, so what a
// card or a panel DRAWS is asserted against the source as the rest of the
// repository does it, and whether either is reached by a screen reader is not
// asserted at all. The database arms are the real measurement.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const ids = {
  landlord: "80000000-0000-4000-8000-000000000001",
  student: "80000000-0000-4000-8000-000000000002",
  bystander: "80000000-0000-4000-8000-000000000003",
};
const LANDLORD_NAME = "Fictional Owner Tran";
const STUDENT_NAME = "Mai Fictional Nguyen";
const THROUGH_018 = [
  "001_homebridge.sql",
  "002_integrity.sql",
  "003_coordinates.sql",
  "004_booking_snapshot.sql",
  "005_owner_ads.sql",
  "006_notifications.sql",
  "007_pin_required.sql",
  "008_contact_retention.sql",
  "009_contact_window.sql",
  "010_landlord_identity.sql",
  "011_account_log.sql",
  "012_safety_reports.sql",
  "013_pseudonymise.sql",
  "014_booking_messages.sql",
  "015_one_rule_one_place.sql",
  "016_bucket_ceilings.sql",
  "017_image_ceiling_atomic.sql",
  "018_photograph_before_row.sql",
];
const WITH_018 = [...THROUGH_018, "019_withdrawn_public.sql"];

const read = (file: string) =>
  readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");
const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");
const apply = async (db: PGlite, file: string) => db.exec(await read(file));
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
    landlord: LANDLORD_NAME,
    student: STUDENT_NAME,
    bystander: "Someone Else Entirely",
  };
  for (const [key, id] of Object.entries(ids))
    await db.query(`insert into auth.users values($1,$2,$3)`, [
      id,
      `${key}@fictional.invalid`,
      JSON.stringify({
        full_name: names[key],
        role: key === "landlord" ? "landlord" : "student",
      }),
    ]);
  return db;
}

const seedProperty = async (db: PGlite, title = "Room above the bakery") => {
  await as(db, ids.landlord);
  return (await scalar(
    db,
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
     values($1,$2,'A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
    [ids.landlord, title],
  )) as string;
};

// One booking, in whichever of the states the case needs. Lifted from
// tests/landlord-identity.test.ts so the two files exercise the same clock:
// manage_slot() refuses a slot in the past, so the slot is made in the future
// and then dated backwards as the owning role, which is the clock moving and
// not a privilege the product hands anybody.
async function booking(
  db: PGlite,
  property: string,
  opts: { at: number; cancel?: boolean } = { at: -10 },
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
  return id;
}

const withdraw = async (db: PGlite, who: string) => {
  await as(db, who);
  await db.query(`select public.pseudonymise_my_account()`);
};
const rename = async (db: PGlite, who: string, name: string) => {
  await as(db, who);
  await db.query(`update public.profiles set full_name=$2 where id=$1`, [
    who,
    name,
  ]);
};
const seen = async (db: PGlite, viewer: string, id: string) => {
  await as(db, viewer);
  const rows = (await scalar(db, `select public.my_appointments()`)) as Record<
    string,
    unknown
  >[];
  return rows.find((r) => r.id === id)!;
};

// =============================================================================
// A. The public owner card.
// =============================================================================
test("A. a stranger is not introduced to an owner called Withdrawn", async (t) => {
  await t.test(
    "through 017, with no token at all, she reads the placeholder's first word",
    async () => {
      const db = await freshDatabase(THROUGH_018);
      const property = await seedProperty(db);
      await withdraw(db, ids.landlord);
      await asAnon(db);
      assert.equal(
        await scalar(db, `select given_name from public.listing_owner($1)`, [
          property,
        ]),
        "Withdrawn",
        "the defect this round exists for",
      );
      await db.close();
    },
  );

  await t.test("with 018 the name is null and nothing else moves", async () => {
    const db = await freshDatabase(WITH_018);
    const property = await seedProperty(db);
    await asAnon(db);
    const before = (
      await db.query<Record<string, unknown>>(
        `select * from public.listing_owner($1)`,
        [property],
      )
    ).rows[0];
    assert.equal(before.given_name, "Fictional", "an ordinary owner is intact");
    await withdraw(db, ids.landlord);
    await asAnon(db);
    const after = (
      await db.query<Record<string, unknown>>(
        `select * from public.listing_owner($1)`,
        [property],
      )
    ).rows[0];
    assert.equal(after.given_name, null);
    // The other two rows a student reads are the same two rows.
    assert.deepEqual(after.member_since, before.member_since);
    assert.equal(after.active_listings, before.active_listings);
    assert.equal(after.active_listings, 1);
    // The public tier is still exactly three columns. 009's test asserts this
    // on the key set and not on a value because a null email today is one
    // ALTER away from a real one; the same reason holds for a fourth column
    // explaining an account's state to every anonymous reader.
    assert.deepEqual(Object.keys(after).sort(), [
      "active_listings",
      "given_name",
      "member_since",
    ]);
    await db.close();
  });

  await t.test(
    "the client already draws null, so 018 writes no new copy",
    async () => {
      // The reason part A answers null rather than explaining itself where it
      // is shown: the branch has been in the page since 009's round, and
      // nullif(split_part(...),'') could already return null for an empty
      // name, so this is a value the page has always had to draw.
      const page = await src("public-pages.tsx");
      assert.match(page, /\{owner\.given_name \|\| "No name given"\}/);
    },
  );

  await t.test(
    "it reads the name, so a person who renames themselves is shown it",
    async () => {
      // 012 part A: withdrawn_at records THAT THE PROCEDURE RAN, and 001
      // grants update(full_name) to authenticated on purpose, so a person may
      // type a new name afterwards. Keying part A on the column would hide a
      // name that person chose to publish. Keying it on the name is 012's own
      // rule, quoted in 018.
      const db = await freshDatabase(WITH_018);
      const property = await seedProperty(db);
      await withdraw(db, ids.landlord);
      await rename(db, ids.landlord, "Fictional Owner Tran");
      await asAnon(db);
      assert.equal(
        await scalar(db, `select given_name from public.listing_owner($1)`, [
          property,
        ]),
        "Fictional",
      );
      await db.close();
    },
  );

  await t.test("and who may read it at all has not changed", async () => {
    // 014 moved the three visibility arms into property_visible() and 018
    // restates the call rather than the arms. A retired listing's owner must
    // still be unwalkable by a stranger.
    const db = await freshDatabase(WITH_018);
    const retired = await seedProperty(db, "A room taken off the site");
    await as(db, ids.landlord);
    await db.query(
      `update public.properties set status='unavailable' where id=$1`,
      [retired],
    );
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
    await as(db, ids.landlord);
    assert.equal(
      (await db.query(`select * from public.listing_owner($1)`, [retired])).rows
        .length,
      1,
      "the owner still reads his own",
    );
    await db.close();
  });
});

// =============================================================================
// B. The appointment card's evidence.
// =============================================================================
test("B. the card is handed the fact and not a fingerprint of it", async (t) => {
  await t.test(
    "through 017 there is no such field, on either side",
    async () => {
      const db = await freshDatabase(THROUGH_018);
      const property = await seedProperty(db);
      const id = await booking(db, property);
      const hers = await seen(db, ids.student, id);
      // Absent, not null: the projection has no such key, which is why the
      // client's condition must stay false on a server that has not run 018.
      assert.equal("landlord_withdrawn_at" in hers, false);
      assert.equal("student_withdrawn_at" in hers, false);
      await db.close();
    },
  );

  await t.test(
    "with 018 each side reads the other's, and its own",
    async () => {
      const db = await freshDatabase(WITH_018);
      const property = await seedProperty(db);
      const id = await booking(db, property);
      assert.equal(
        (await seen(db, ids.student, id)).landlord_withdrawn_at,
        null,
        "nobody has withdrawn yet",
      );
      await withdraw(db, ids.landlord);
      const hers = await seen(db, ids.student, id);
      // typeof and not notEqual(..., null). Written as notEqual first, and
      // four of these then PASSED against a database with no 018 in it,
      // because an ABSENT key reads undefined and undefined !== null. The arm
      // above exists to say the key is absent there, so each of these has to
      // ask for a value rather than merely for not-null.
      assert.equal(typeof hers.landlord_withdrawn_at, "string");
      assert.equal(
        hers.landlord_email,
        "withdrawn-800000000000@withdrawn.invalid",
      );
      assert.equal(hers.student_withdrawn_at, null, "she has not withdrawn");
      // The mirror, which is 009's settled symmetry: the same clause with the
      // other id compared to auth.uid().
      await withdraw(db, ids.student);
      const his = await seen(db, ids.landlord, id);
      assert.equal(typeof his.student_withdrawn_at, "string");
      assert.equal(typeof his.landlord_withdrawn_at, "string", "his own");
      await db.close();
    },
  );

  await t.test(
    "it is shut by the same gate as the name beside it",
    async (s) => {
      // The field tells a reader nothing the two fields next to it were not
      // already telling her. When the contact window is shut the name is null,
      // the address is null, and so is this.
      const db = await freshDatabase(WITH_018);
      const property = await seedProperty(db);
      await withdraw(db, ids.landlord);

      await s.test("a cancelled booking", async () => {
        const id = await booking(db, property, { at: -4, cancel: true });
        const hers = await seen(db, ids.student, id);
        assert.equal(hers.landlord_name, null);
        assert.equal(hers.landlord_email, null);
        assert.equal(hers.landlord_withdrawn_at, null);
      });

      await s.test("and one whose 30 days ran out", async () => {
        const id = await booking(db, property, { at: 31 });
        const hers = await seen(db, ids.student, id);
        assert.equal(hers.landlord_name, null);
        assert.equal(hers.landlord_withdrawn_at, null);
      });

      await s.test("while a viewing still to come is open", async () => {
        const id = await booking(db, property, { at: -9 });
        const hers = await seen(db, ids.student, id);
        assert.equal(hers.landlord_name, "Withdrawn account");
        assert.equal(typeof hers.landlord_withdrawn_at, "string");
      });
      await db.close();
    },
  );

  await t.test(
    "both directions the fingerprint was wrong in, measured",
    async (s) => {
      await s.test(
        "a person who withdrew and then renamed keeps the dead address",
        async () => {
          // The false NEGATIVE, and the one that matters: the old condition
          // required the name as well, so the row saying the address is a
          // placeholder would have gone away while the address stayed
          // undeliverable. It cannot be typed back: 001's update grant is
          // column-scoped to (full_name, preferred_timezone).
          const db = await freshDatabase(WITH_018);
          const property = await seedProperty(db);
          const id = await booking(db, property);
          await withdraw(db, ids.landlord);
          await rename(db, ids.landlord, "Owner Tran");
          const hers = await seen(db, ids.student, id);
          assert.equal(hers.landlord_name, "Owner Tran");
          assert.match(
            hers.landlord_email as string,
            /@withdrawn\.invalid$/,
            "the address is still a placeholder",
          );
          assert.equal(
            typeof hers.landlord_withdrawn_at,
            "string",
            "and the card can still say so",
          );
          await db.close();
        },
      );

      await s.test(
        "and a person who merely typed that name has not withdrawn",
        async () => {
          // The false POSITIVE. Cheap, because its cost was one true sentence
          // shown to the wrong person, but it is gone.
          const db = await freshDatabase(WITH_018);
          const property = await seedProperty(db);
          const id = await booking(db, property);
          await rename(db, ids.landlord, "Withdrawn account");
          const hers = await seen(db, ids.student, id);
          assert.equal(hers.landlord_name, "Withdrawn account");
          assert.equal(
            hers.landlord_email,
            "landlord@fictional.invalid",
            "his address was never a placeholder",
          );
          assert.equal(hers.landlord_withdrawn_at, null);
          await db.close();
        },
      );
    },
  );

  await t.test("the client cannot write the field it now trusts", async () => {
    // 012 part A says the column is not writable by a client because 001's
    // update grant is column-scoped. Asserted against the catalogue rather
    // than taken from the comment, because the whole soundness of the new
    // condition rests on it.
    const db = await freshDatabase(WITH_018);
    await asOwner(db);
    assert.deepEqual(
      (
        await db.query<{ column_name: string }>(
          `select column_name from information_schema.column_privileges
            where grantee='authenticated' and table_schema='public'
             and table_name='profiles' and privilege_type='UPDATE'
            order by column_name`,
        )
      ).rows.map((r) => r.column_name),
      ["full_name", "preferred_timezone"],
    );
    await db.close();
  });
});

// =============================================================================
// C. What 018 must not have done.
// =============================================================================
test("C. 018 changes evidence and not behaviour or words", async (t) => {
  await t.test("a withdrawn owner's listing is still bookable", async () => {
    // SETTLED, and not this round's to change: 012 part D says conflating
    // withdrawal with retirement would be a surprise, and /privacy promises
    // the person that taking their name back is not taking their homes off the
    // site. ROUND-LEAVING proposes the opposite change under the same number
    // and leaves it to the project's owner. This pins that 018 did not take it.
    const db = await freshDatabase(WITH_018);
    const property = await seedProperty(db);
    await withdraw(db, ids.landlord);
    await asAnon(db);
    assert.equal(
      await scalar(
        db,
        `select count(*)::int from public.properties where id=$1 and status='active'`,
        [property],
      ),
      1,
    );
    assert.equal(
      await scalar(db, `select count(*)::int from public.available_slots($1)`, [
        property,
      ]),
      0,
      "no slots exist yet, so the next line is what proves it",
    );
    const id = await booking(db, property, { at: -6 });
    assert.ok(id, "a student can still book at a withdrawn owner's home");
    await db.close();
  });

  await t.test("the two card rows read what an earlier change shipped", async () => {
    // A change of evidence, not of words. Both sentences, byte for byte, and
    // the count, so neither side can be edited alone.
    //
    // THE CLOSING CLAUSE IS NO LONGER PART OF THE PIN, because it is no longer
    // one sentence. RN-WHOACTED found that "they still see your name and email
    // address" is a statement about the READER's profile and not about the
    // withdrawal the row is reporting, false for a reader who has withdrawn
    // too, so it moved into stillSeesYou(profile) and the row now ends with an
    // interpolation. What is pinned here is everything up to that point, which
    // is the part that is the same for both readers. The clause's two arms and
    // the relation that chooses between them are asserted in
    // promises-guarded.test.ts section 15, by the claim rather than the words.
    const page = await src("account-pages.tsx");
    for (const who of ["owner", "student"])
      assert.ok(
        page.includes(
          `That address is a placeholder, not a mailbox, and nothing sent to it can arrive. This ${who} took their name and email address off RabbitNest. The messages on this viewing still reach them, \${stillSeesYou(profile)}`,
        ),
        `the ${who} row's wording moved`,
      );
    assert.equal(
      (page.match(/That address is a placeholder, not a mailbox/g) || [])
        .length,
      2,
    );
  });

  await t.test(
    "the profile field no longer calls the placeholder the auth email",
    async () => {
      // The measurement under the copy, taken rather than quoted from 012's
      // part D: the procedure writes public.profiles and does not touch
      // auth.users, so the address the person signs in with is untouched while
      // the field on their own profile page shows a placeholder.
      const db = await freshDatabase(WITH_018);
      await withdraw(db, ids.landlord);
      await asOwner(db);
      assert.equal(
        await scalar(db, `select email from auth.users where id=$1`, [
          ids.landlord,
        ]),
        "landlord@fictional.invalid",
        "012 must not have reached the address that signs in",
      );
      assert.match(
        (await scalar(db, `select email from public.profiles where id=$1`, [
          ids.landlord,
        ])) as string,
        /@withdrawn\.invalid$/,
      );
      // And the page says which is which, for that state only.
      const page = await src("account-pages.tsx");
      assert.match(
        page,
        /The address you sign in with has not changed\./,
        "the withdrawn state is unexplained again",
      );
      assert.match(
        page,
        /: "Your account email is managed by Supabase Auth\."/,
        "the ordinary sentence moved",
      );
      await db.close();
    },
  );

  await t.test(
    "018 adds no table, column, policy, grant or trigger",
    async () => {
      const m = await read("019_withdrawn_public.sql");
      const body = m
        .split("\n")
        .filter((l) => !/^\s*--/.test(l))
        .join("\n");
      for (const forbidden of [
        /create (table|policy|trigger|type)/i,
        /alter table/i,
        /alter policy/i,
        /add column/i,
        /drop /i,
      ])
        assert.equal(forbidden.test(body), false, String(forbidden));
      // What it does contain: two function bodies and the privileges on both,
      // restated rather than trusted, which is 007 part A's rule.
      assert.equal((body.match(/create or replace function/g) || []).length, 2);
      assert.equal((body.match(/grant execute on function/g) || []).length, 2);
    },
  );

  await t.test("and 001 to 017 are untouched", async () => {
    // Checked against digests recorded beside this file rather than against
    // assertions in it, so that a file edited in place cannot pass by having
    // its assertion edited with it. This used to shell out to
    // `git status --porcelain`, which was wrong twice: it needed the source to
    // be a git working tree, so the suite could not run on an exported copy
    // (a tarball, a container build, anything Vercel unpacks), and it only
    // reported UNCOMMITTED edits, so once an edit to 001 was committed the
    // check passed having measured nothing.
    const digests = JSON.parse(
      await readFile(
        new URL("./migration-digests.json", import.meta.url),
        "utf8",
      ),
    ) as Record<string, string>;
    assert.deepEqual(
      Object.keys(digests).sort(),
      THROUGH_018.slice().sort(),
      "the manifest and the list this file applies must name the same files",
    );
    const changed: string[] = [];
    for (const file of THROUGH_018) {
      const actual = createHash("sha256")
        .update(await read(file))
        .digest("hex");
      if (actual !== digests[file]) changed.push(`${file} (${actual})`);
    }
    assert.deepEqual(changed, [], `migrations changed: ${changed.join(", ")}`);
  });

  await t.test("the digest manifest is the whole of 001 to 017", async () => {
    // A file added to supabase/migrations below 018 would otherwise be
    // invisible to the check above, which only walks the list.
    const { readdir } = await import("node:fs/promises");
    const present = (
      await readdir(new URL("../supabase/migrations", import.meta.url))
    )
      // 019 is this round's own file and 020 is RN-SWEEP's. Both are younger
      // than the manifest, which pins 001 to 018 against silent edits.
      .filter(
        (f) => f.endsWith(".sql") && !f.startsWith("019") && !f.startsWith("020"),
      )
      .sort();
    assert.deepEqual(present, THROUGH_018.slice().sort());
  });
});
