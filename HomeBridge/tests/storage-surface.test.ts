// =============================================================================
// RN-BUCKET. The storage surface: the one surface no round had tested.
//
// WHAT THIS HARNESS CAN AND CANNOT REACH, FIRST, BECAUSE THE ROUND BEFORE
// THIS ONE GOT THE INSTRUMENT WRONG IN THE OTHER DIRECTION.
//
// It is said in this directory that PGlite has no storage schema at all and
// so none of this can be tested. That is not true of this repository. The
// prelude every database test here shares hand-rolls a storage stub:
// storage.buckets, storage.objects with RLS enabled, and storage.foldername.
// Into that stub the real migrations load their real bucket row and their
// three real policies, so the following ARE measurable and are measured here:
//
//   * the bucket's own `public` flag, as 001 writes it;
//   * who may LIST object paths, which is a SELECT on storage.objects;
//   * who may INSERT and DELETE an object row;
//   * 017's per-folder ceiling, which is a trigger on storage.objects.
//
// What it cannot reach, and nothing below pretends otherwise:
//
//   * the bytes. There is no object endpoint here, so whether an unauthenticated
//     GET returns 200 is NOT measured in this file. It is read off the bucket's
//     `public` column and off 009's and 018's own comments, and that is an
//     argument from configuration, not a measurement.
//   * the eleven other columns a real storage.objects carries (owner, metadata,
//     path_tokens and the rest). Nothing here depends on them.
//   * UPDATE on an object, because the stub grants none. Neither does any
//     migration write an UPDATE policy, so the absence is pinned below as an
//     absence rather than exercised.
//
// AND THE SAME WARNING THE RLS FILE CARRIES. The prelude's
//   alter default privileges in schema public grant all on tables to ... authenticated
// is more permissive than a real project. An attack that FAILS here fails a
// fortiori. An attack that SUCCEEDS has to have its grant traced to a line in
// a migration. storage.objects is not in schema public, so the default-privilege
// line does not reach it at all: its grants are the prelude's own explicit
// `grant select,insert,delete on storage.objects to anon,authenticated`, which
// is what a Supabase project grants too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const ids = {
  landlordA: "90000000-0000-4000-8000-000000000001",
  studentA: "90000000-0000-4000-8000-000000000002",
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
const src = (file: string) =>
  readFile(new URL(`../${file}`, import.meta.url), "utf8");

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
    landlordB: ["Owner Beta Fictional", "landlord"],
  };
  for (const [key, id] of Object.entries(ids))
    await db.query(`insert into auth.users values($1,$2,$3)`, [
      id,
      `${key}@fictional.invalid`,
      JSON.stringify({ full_name: meta[key][0], role: meta[key][1] }),
    ]);
  await db.query(
    `insert into public.profiles(id,full_name,email,role) select id, raw_user_meta_data->>'full_name', email, raw_user_meta_data->>'role' from auth.users on conflict do nothing`,
  );
  return db;
}
const as = async (db: PGlite, id: string, role = "authenticated") => {
  await db.exec(`reset role; set role ${role};`);
  await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [id]);
};
const tableOwner = (db: PGlite) => db.exec(`reset role;`);
const count = async (db: PGlite, sql: string, p: unknown[] = []) =>
  (await db.query(sql, p)).rows.length;

// One landlord, one listing, one photograph whose file is in the bucket under
// the path shape the client actually builds:
//   <landlord uuid>/<listing uuid>/<random uuid>.<ext>
// client/src/landlord-pages.tsx builds it; 015's listing_image_writable and
// 017's trigger both pin that shape, so the fixture has to use it.
async function seed(db: PGlite) {
  await as(db, ids.landlordA);
  const listing = String(
    Object.values(
      (
        await db.query<Record<string, unknown>>(
          `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
           values($1,'Room above the fictional bakery','A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
          [ids.landlordA],
        )
      ).rows[0],
    )[0],
  );
  const path = `${ids.landlordA}/${listing}/aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa.png`;
  await db.query(
    `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
    [path],
  );
  await tableOwner(db);
  await db.query(
    `insert into public.property_images(property_id,image_url,storage_path) values($1,$2,$3)`,
    [
      listing,
      `https://fictional.invalid/storage/v1/object/public/property-images/${path}`,
      path,
    ],
  );
  return { listing, path };
}

// =============================================================================
// A. THE INSTRUMENT. Nothing below counts until these pass.
// =============================================================================
test("A. the instrument is not blind", async (t) => {
  await t.test("the attacking role is neither superuser nor BYPASSRLS", async () => {
    const db = await freshDatabase();
    await as(db, ids.studentA);
    const role = (
      await db.query<{ super: boolean; bypass: boolean; cu: string }>(
        `select current_user cu, (select rolsuper from pg_roles where rolname=current_user) super, (select rolbypassrls from pg_roles where rolname=current_user) bypass`,
      )
    ).rows[0];
    assert.equal(role.cu, "authenticated");
    assert.equal(role.super, false);
    assert.equal(role.bypass, false);
    await db.close();
  });

  // THE NEGATIVE CONTROL. The identical query, as the table owner, who is
  // superuser and BYPASSRLS and for whom every policy in this file is
  // invisible. A probe in this repository that forgets its `set role` reads
  // the whole bucket and reports a pass; this pins the difference so that it
  // fails instead.
  await t.test(
    "the same list query reads nothing as the student and everything as the owner",
    async () => {
      const db = await freshDatabase();
      await seed(db);
      await as(db, ids.studentA);
      assert.equal(
        await count(db, `select name from storage.objects where bucket_id='property-images'`),
        0,
        "a signed-in stranger must not list one object path",
      );
      await tableOwner(db);
      assert.equal(
        await count(db, `select name from storage.objects where bucket_id='property-images'`),
        1,
        "and the owner must see it, or this test is measuring an empty bucket",
      );
      await db.close();
    },
  );

  // THE POSITIVE CONTROL. property_image_read broken on purpose, and the same
  // attack watched succeeding. This is the probe RN-PRY published as green
  // under the belief that the policy governs nothing.
  await t.test(
    "a deliberately broken property_image_read lets the same attack through",
    async () => {
      const db = await freshDatabase();
      await seed(db);
      const before = (
        await db.query<{ e: string }>(
          `select pg_get_expr(polqual,polrelid) e from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='storage' and c.relname='objects' and polname='property_image_read'`,
        )
      ).rows[0].e;
      await tableOwner(db);
      await db.exec(`alter policy property_image_read on storage.objects using (true);`);
      await as(db, ids.studentA);
      assert.equal(
        await count(db, `select name from storage.objects where bucket_id='property-images'`),
        1,
        "with the policy broken the stranger must read the path, or the harness is blind",
      );
      await tableOwner(db);
      await db.exec(
        `alter policy property_image_read on storage.objects using (bucket_id = 'property-images' and (storage.foldername(name))[1] = auth.uid()::text);`,
      );
      const after = (
        await db.query<{ e: string }>(
          `select pg_get_expr(polqual,polrelid) e from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='storage' and c.relname='objects' and polname='property_image_read'`,
        )
      ).rows[0].e;
      assert.equal(after, before, "restored character for character");
      await as(db, ids.studentA);
      assert.equal(
        await count(db, `select name from storage.objects where bucket_id='property-images'`),
        0,
      );
      await db.close();
    },
  );
});

// =============================================================================
// B. WHAT "PUBLIC" IS, AND WHAT THE SELECT POLICY ACTUALLY GUARDS.
// =============================================================================
test("B. the bucket is public, and the SELECT policy is not therefore moot", async (t) => {
  // The fact itself, pinned where a reader will meet it. It is one column in
  // one line of 001 and it decides the whole of this surface, so a change to
  // it should break a test and be argued for, in either direction.
  await t.test("001 makes property-images a PUBLIC bucket", async () => {
    const sql = await src("supabase/migrations/001_homebridge.sql");
    assert.match(
      sql,
      /insert into storage\.buckets\(id,name,public,file_size_limit,allowed_mime_types\) values\('property-images','property-images',true,/,
      "001 writes public=true for property-images",
    );
    const db = await freshDatabase();
    const bucket = (
      await db.query<{ public: boolean }>(
        `select public from storage.buckets where id='property-images'`,
      )
    ).rows[0];
    assert.equal(
      bucket.public,
      true,
      "and the migrations, not a test fixture, are what put it there",
    );
    await db.close();
  });

  // The correction this file exists for. A public bucket serves the BYTES to
  // anyone holding the path, and no policy on storage.objects gates that. It
  // does not follow that the SELECT policy guards nothing: it is the only
  // thing standing between a signed-in stranger and the LIST of every path in
  // the bucket, and a path is what a reader needs. 009's own comment gives the
  // policy's other job, which is that the Storage API reads the object row
  // before it deletes it, so without a SELECT policy a landlord cannot remove
  // his own photograph at all.
  await t.test(
    "a signed-in stranger cannot list any path in the public bucket",
    async () => {
      const db = await freshDatabase();
      await seed(db);
      await as(db, ids.studentA);
      assert.equal(
        await count(db, `select name from storage.objects`),
        0,
        "the whole bucket",
      );
      assert.equal(
        await count(db, `select name from storage.objects where name like $1`, [
          `${ids.landlordA}/%`,
        ]),
        0,
        "and the folder named directly, since landlord_id is public on the listing",
      );
      await as(db, ids.landlordB);
      assert.equal(
        await count(db, `select name from storage.objects where name like $1`, [
          `${ids.landlordA}/%`,
        ]),
        0,
        "another landlord is a stranger to this folder too",
      );
      await as(db, "", "anon");
      assert.equal(
        await count(db, `select name from storage.objects`),
        0,
        "and anon, which is the key the browser ships with",
      );
      await db.close();
    },
  );

  // A sub-test used to sit here that read two `--` comments out of 009 and
  // asserted their wording: that the bytes are world readable through the
  // public bucket endpoint, and that the Storage API reads the object row
  // before it deletes it. Both sentences are true and both are a RATIONALE,
  // not a behaviour: neither the public bucket endpoint nor the Storage API
  // exists in this harness, so nothing about them was ever being checked. The
  // behaviour the rationale explains is asserted immediately above, at
  // runtime, against a real database: only the owner's own folder is visible
  // to the owner, nobody else's is, and anon sees none of it.
  //
  // It was also redundant. tests/migration-digests.json freezes 009 by
  // sha256; probe M2 in make-it-work/pins2-evidence rewords exactly those
  // words and shows the digest going red beside it. Removed, not replaced.

  // The third path segment is the whole of the unguessability. The first is
  // the owner's id, which is on the public listing row, and the second is the
  // listing id, which is in the address bar.
  await t.test("the client builds the object path from a random uuid", async () => {
    const tsx = await src("client/src/landlord-pages.tsx");
    assert.match(
      tsx,
      /const path = `\$\{profile!\.id\}\/\$\{p\.id\}\/\$\{crypto\.randomUUID\(\)\}\.\$\{IMAGE_EXTENSIONS\[sniffed\]\}`/,
      "two public segments and one random one",
    );
  });
});

// =============================================================================
// C. THE WITHDRAWN ROOM. THE ROW GOES. THE FILE DOES NOT.
//
// THIS TEST IS WRITTEN TO BE DELETED. It pins a defect rather than a promise:
// the day the product removes a photograph's file when its listing is
// withdrawn, archived, or its owner's account pseudonymised, these assertions
// go red and should be taken out with the same commit that closes the hole.
// It is here because the gap between a row being hidden and a file being
// deleted had nothing watching it at all.
// =============================================================================
test("C. a withdrawn room's photograph outlives its listing", async (t) => {
  await t.test(
    "withdrawing, archiving and pseudonymising all leave the file in the bucket",
    async () => {
      const db = await freshDatabase();
      const { listing, path } = await seed(db);
      const file = async () =>
        count(db, `select name from storage.objects where bucket_id='property-images' and name=$1`, [path]);

      await as(db, ids.studentA);
      assert.equal(
        await count(db, `select image_url from public.property_images where property_id=$1`, [listing]),
        1,
        "while the listing is active a student reads the photograph row",
      );

      await as(db, ids.landlordA);
      await db.query(`update public.properties set status='unavailable' where id=$1`, [listing]);
      await as(db, ids.studentA);
      assert.equal(
        await count(db, `select id from public.properties where id=$1`, [listing]),
        0,
        "the withdrawn listing is gone from the student's view",
      );
      assert.equal(
        await count(db, `select image_url from public.property_images where property_id=$1`, [listing]),
        0,
        "and so is the photograph ROW",
      );
      await tableOwner(db);
      assert.equal(await file(), 1, "and the FILE is still in the public bucket");

      await as(db, ids.landlordA);
      await db.query(`update public.properties set status='archived' where id=$1`, [listing]);
      await tableOwner(db);
      assert.equal(await file(), 1, "archiving the listing does not touch it either");

      await as(db, ids.landlordA);
      await db.query(`select public.pseudonymise_my_account()`);
      await tableOwner(db);
      assert.equal(
        (await db.query<{ w: boolean }>(`select withdrawn_at is not null w from public.profiles where id=$1`, [ids.landlordA])).rows[0].w,
        true,
        "the account withdrawal ran",
      );
      assert.equal(await file(), 1, "and the FILE is still there after it");
      await db.close();
    },
  );

  // 018 is the reason the file cannot even be orphaned away by deleting the
  // row, which is the shape a cleanup would otherwise take. That is 018 doing
  // exactly its job, and it is also why the only control that can take a
  // photograph down is the landlord's own Remove button.
  await t.test(
    "and the row cannot be removed first, by any path, while the file is there",
    async () => {
      const db = await freshDatabase();
      const { listing, path } = await seed(db);
      await tableOwner(db);
      await assert.rejects(
        () => db.query(`delete from public.property_images where storage_path=$1`, [path]),
        /removes a photograph's file before its row/,
      );
      await assert.rejects(
        () => db.query(`delete from public.properties where id=$1`, [listing]),
        /removes a photograph's file before its row/,
        "the ON DELETE CASCADE from properties is refused too",
      );
      await db.close();
    },
  );

  // An argument from code, said to be one. The product has exactly two calls
  // that remove bytes, and neither is on a withdrawal path.
  await t.test(
    "no withdrawal path in the product removes a byte: the only two removers are named",
    async () => {
      const server = await src("server/src/app.ts");
      const client = await src("client/src/landlord-pages.tsx");
      const calls = [...server.matchAll(/\.remove\(/g)].length + [...client.matchAll(/\.remove\(\[/g)].length;
      assert.equal(
        calls,
        4,
        "three in the server (the upload rollback, DELETE /api/images/:id and, since RN-SWEEP, the withdraw route) and one in the client (the upload rollback). A fifth means somebody added a remover and this count has to be read again.",
      );
      assert.match(
        server,
        /app\.post\("\/api\/profile\/withdraw"/,
        "the account withdrawal route exists",
      );
      const withdraw = server.slice(server.indexOf(`app.post("/api/profile/withdraw"`));
      // RN-SWEEP, 29 December 2026: THIS ASSERTION IS THE OPPOSITE OF THE ONE
      // IT REPLACED, and the reason is the defect this file reported. It read
      // `!withdraw.includes(".remove(")` with the message "and it removes no
      // file", which was the measurement and is no longer the product: the
      // route now reads 020 part A's list and removes the files of the
      // listings this person has already taken off the site, under her own
      // token, before 013's function takes her name back. What it still does
      // not do is touch an active listing's photographs, and that is asserted
      // below rather than left to the sentence.
      assert.ok(
        withdraw.includes(".remove("),
        "the withdrawal removes the files it can",
      );
      assert.ok(
        withdraw.includes("my_photographs_off_the_site"),
        "and asks 020 part A which ones, so an active listing keeps its photographs",
      );
    },
  );
});

// =============================================================================
// D. WRITE AND DELETE. Who may put bytes in, and into whose folder.
// =============================================================================
test("D. the write and delete fences", async (t) => {
  await t.test("a student who owns no property cannot write anywhere in the bucket", async () => {
    const db = await freshDatabase();
    const { listing } = await seed(db);
    await as(db, ids.studentA);
    await assert.rejects(
      () =>
        db.query(`insert into storage.objects(name,bucket_id) values($1,'property-images')`, [
          `${ids.landlordA}/${listing}/cccccccc-3333-4333-8333-cccccccccccc.png`,
        ]),
      /row-level security/,
      "not into the landlord's folder",
    );
    await assert.rejects(
      () =>
        db.query(`insert into storage.objects(name,bucket_id) values($1,'property-images')`, [
          `${ids.studentA}/${listing}/dddddddd-4444-4444-8444-dddddddddddd.png`,
        ]),
      /row-level security/,
      "and not into her own folder naming his listing: 015 checks my_role() and the listing's owner",
    );
    await db.close();
  });

  await t.test("nobody deletes a file out of another owner's folder", async () => {
    const db = await freshDatabase();
    const { path } = await seed(db);
    // A row the USING clause excludes is not there to delete, so the statement
    // succeeds and touches nothing rather than raising. RN-PRY got this wrong
    // the other way round and its own test went red at a correct product.
    await as(db, ids.studentA);
    assert.equal(
      await count(db, `delete from storage.objects where name=$1 returning name`, [path]),
      0,
      "the student deletes nothing",
    );
    await as(db, ids.landlordB);
    assert.equal(
      await count(db, `delete from storage.objects where name=$1 returning name`, [path]),
      0,
      "and another landlord deletes nothing",
    );
    await assert.rejects(
      () =>
        db.query(`insert into storage.objects(name,bucket_id) values($1,'property-images')`, [
          path.replace(
            "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa",
            "eeeeeeee-5555-4555-8555-eeeeeeeeeeee",
          ),
        ]),
      /row-level security/,
      "nor writes into it",
    );
    await tableOwner(db);
    assert.equal(
      await count(db, `select name from storage.objects where name=$1`, [path]),
      1,
      "and the file is still there, which is what makes the two zeroes above mean something",
    );
    await db.close();
  });

  // THE DELETE POLICY, ISOLATED FROM THE READ POLICY, which matters more than
  // it looks. PostgreSQL applies SELECT policies to a DELETE whenever the
  // statement reads a column, and a WHERE clause reads one, so a filtered
  // delete of another owner's object is refused by property_image_read even
  // when property_image_remove is wide open. Measured in this harness:
  //
  //   select policy name='mine', delete policy true
  //     delete from t where name='theirs'  -> 0 rows affected, row still there
  //     delete from t                      -> 2 rows affected, table emptied
  //
  // So the test above, which filters because that is the only shape the
  // Storage API can produce, cannot tell whether property_image_remove is
  // doing anything. This one opens property_image_read for the length of one
  // assertion and puts the question to the delete policy alone.
  await t.test("property_image_remove, with the read policy out of the way", async () => {
    const db = await freshDatabase();
    const { path } = await seed(db);
    await tableOwner(db);
    await db.exec(`alter policy property_image_read on storage.objects using (true);`);
    await as(db, ids.studentA);
    assert.equal(
      await count(db, `select name from storage.objects where name=$1`, [path]),
      1,
      "with the read policy open the student can see the object, which is the setup",
    );
    assert.equal(
      await count(db, `delete from storage.objects where name=$1 returning name`, [path]),
      0,
      "and still cannot delete it: property_image_remove is the thing refusing",
    );
    await tableOwner(db);
    assert.equal(
      await count(db, `select name from storage.objects where name=$1`, [path]),
      1,
      "the file is still there",
    );
    await db.exec(
      `alter policy property_image_read on storage.objects using (bucket_id = 'property-images' and (storage.foldername(name))[1] = auth.uid()::text);`,
    );
    await db.close();
  });

  // The question the brief asked: are the ceilings enforced where the bytes
  // land, or only where the row lands? Where the bytes land. 015's policy and
  // 017's trigger are both on storage.objects.
  await t.test("the 24-per-listing ceiling refuses the 25th object", async () => {
    const db = await freshDatabase();
    const { listing } = await seed(db);
    const folder = `${ids.landlordA}/${listing}`;
    await tableOwner(db);
    for (let i = 1; i < 24; i++)
      await db.query(`insert into storage.objects(name,bucket_id) values($1,'property-images')`, [
        `${folder}/${String(i).padStart(8, "0")}-6666-4666-8666-666666666666.png`,
      ]);
    await as(db, ids.landlordA);
    await assert.rejects(
      () =>
        db.query(`insert into storage.objects(name,bucket_id) values($1,'property-images')`, [
          `${folder}/ffffffff-7777-4777-8777-ffffffffffff.png`,
        ]),
      /row-level security/,
      "the 25th is refused at the object, not at the row",
    );
    const onObjects = (
      await db.query<{ n: number }>(
        `select count(*)::int n from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='storage' and c.relname='objects' and not t.tgisinternal`,
      )
    ).rows[0].n;
    assert.equal(onObjects, 1, "017's trigger is on storage.objects");
    await db.close();
  });

  // An absence, pinned as an absence. No migration writes an UPDATE policy on
  // storage.objects and no role is granted UPDATE on it, so an upsert that
  // overwrote a file in place has nothing to stand on. If either ever changes,
  // the overwrite path needs its own round.
  await t.test("no UPDATE policy and no UPDATE grant on storage.objects", async () => {
    const db = await freshDatabase();
    const policies = (
      await db.query<{ n: number }>(
        `select count(*)::int n from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='storage' and c.relname='objects' and p.polcmd='w'`,
      )
    ).rows[0].n;
    assert.equal(policies, 0);
    const grants = (
      await db.query<{ n: number }>(
        `select count(*)::int n from information_schema.role_table_grants where table_schema='storage' and table_name='objects' and privilege_type='UPDATE' and grantee in ('anon','authenticated')`,
      )
    ).rows[0].n;
    assert.equal(grants, 0);
    await db.close();
  });
});
