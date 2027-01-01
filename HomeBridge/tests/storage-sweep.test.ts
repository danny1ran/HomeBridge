// =============================================================================
// RN-SWEEP. What a withdrawal, an archive and a delete leave in the bucket,
// counted rather than estimated, and what the product does about it.
//
// RN-BUCKET proved that withdrawing, archiving and pseudonymising all hide a
// photograph's row while its file stays served at a public URL with no expiry.
// This file counts the shape of that: how many objects each act leaves behind,
// and how many objects exist with nothing behind them at all. Part D then
// exercises the one removal this product can perform with no key and no
// scheduler, which is the withdraw route doing it under the person's own token.
//
// WHAT THIS HARNESS CAN AND CANNOT REACH. The same statement storage-surface
// carries, because it is still true and a reader of this file should not have
// to find it in that one. The PGlite prelude below hand-rolls storage.buckets,
// storage.objects with RLS enabled and storage.foldername, and the real
// migrations load their real bucket row and their real policies into it. So
// object ROWS, the policies on them, the triggers on them and the bucket's own
// public flag are measured here. THE BYTES ARE NOT. There is no object
// endpoint in process, so no line in this file asserts that an unauthenticated
// GET of an object path answers 200; that is read off the bucket's public
// column and off 009's and 018's own comments, and it is an argument from
// configuration rather than a measurement. Part D's stand-in answers the
// Storage API's shapes, which is not the same as serving a byte.
//
// AND THE SAME WARNING. The prelude's
//   alter default privileges in schema public grant all on tables to ... authenticated
// is more permissive than a real project. It does not reach storage.objects,
// which is not in schema public: that table's grants here are the prelude's own
// explicit grant, which is what a Supabase project grants too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { createApp } from "../server/src/app";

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
  "019_withdrawn_public.sql", "020_photograph_sweep.sql",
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
const one = async <T>(db: PGlite, sql: string, p: unknown[] = []) =>
  (await db.query<T>(sql, p)).rows[0];

/** A listing of landlordA's, with `photographs` files in the bucket and a row
    for each, under the path shape client/src/landlord-pages.tsx builds:
    <landlord uuid>/<listing uuid>/<random uuid>.<ext>. 015's
    listing_image_writable and 017's trigger both pin that shape. */
async function listing(
  db: PGlite,
  options: { photographs: number; status?: string; owner?: string },
) {
  const owner = options.owner ?? ids.landlordA;
  await as(db, owner);
  const row = await one<{ id: string }>(
    db,
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
     values($1,'Room above the fictional bakery','A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
    [owner],
  );
  const paths: string[] = [];
  for (let n = 0; n < options.photographs; n += 1) {
    const path = `${owner}/${row.id}/aaaaaaaa-1111-4111-8111-${String(n).padStart(12, "0")}.png`;
    await db.query(
      `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
      [path],
    );
    await tableOwner(db);
    await db.query(
      `insert into public.property_images(property_id,image_url,storage_path) values($1,$2,$3)`,
      [row.id, `https://fictional.invalid/storage/v1/object/public/property-images/${path}`, path],
    );
    await as(db, owner);
    paths.push(path);
  }
  if (options.status && options.status !== "active") {
    await tableOwner(db);
    await db.query(`update public.properties set status=$2 where id=$1`, [
      row.id,
      options.status,
    ]);
    await as(db, owner);
  }
  return { id: row.id, paths };
}
const objectsIn = (db: PGlite, bucket = "property-images") =>
  count(db, `select name from storage.objects where bucket_id=$1`, [bucket]);

// =============================================================================
// A. THE INSTRUMENT. Nothing below counts until these pass.
// =============================================================================
test("A. the instrument is not blind", async (t) => {
  await t.test("the role under test is neither superuser nor BYPASSRLS", async () => {
    const db = await freshDatabase();
    await as(db, ids.landlordA);
    const role = await one<{ cu: string; super: boolean; bypass: boolean }>(
      db,
      `select current_user cu, (select rolsuper from pg_roles where rolname=current_user) super, (select rolbypassrls from pg_roles where rolname=current_user) bypass`,
    );
    assert.equal(role.cu, "authenticated");
    assert.equal(role.super, false);
    assert.equal(role.bypass, false);
    await db.close();
  });

  // THE POSITIVE CONTROL for everything part C measures. 020 part A is scoped
  // to the caller by `p.landlord_id = auth.uid()`. Broken on purpose, the same
  // call hands landlordB landlordA's paths, so a future probe that passes
  // because the function stopped answering at all fails here instead.
  await t.test(
    "a deliberately unscoped my_photographs_off_the_site leaks another landlord's paths",
    async () => {
      const db = await freshDatabase();
      await listing(db, { photographs: 2, status: "archived" });
      await as(db, ids.landlordB);
      assert.equal(
        (await db.query(`select * from public.my_photographs_off_the_site()`)).rows.length,
        0,
        "another landlord must get nothing, or this harness is measuring an empty fixture",
      );
      await tableOwner(db);
      await db.exec(
        `create or replace function public.my_photographs_off_the_site()
          returns table(image_id uuid, property_id uuid, storage_path text, listing_status text)
          language sql stable security definer set search_path = '' as $$
          select i.id, p.id, i.storage_path, p.status from public.property_images i
           join public.properties p on p.id = i.property_id
           where i.storage_path is not null and p.status <> 'active' $$;`,
      );
      await as(db, ids.landlordB);
      assert.equal(
        (await db.query(`select * from public.my_photographs_off_the_site()`)).rows.length,
        2,
        "with the scope removed the leak must appear, or the control proves nothing",
      );
      await db.close();
    },
  );

  // THE NEGATIVE CONTROL, and it answered better than it was written to. anon
  // does not get an empty list: it is refused outright with 42501, because
  // part A's revoke loop takes the grant Supabase's default privileges hand it
  // and this harness's prelude hands it too. Written expecting zero rows and
  // corrected to the refusal that actually happened, which is the stronger
  // answer: a token-less caller cannot even probe the function.
  await t.test("anon is refused the function outright, where the owner sees two", async () => {
    const db = await freshDatabase();
    await listing(db, { photographs: 2, status: "archived" });
    await tableOwner(db);
    assert.equal(await objectsIn(db), 2, "or this test is measuring an empty bucket");
    await db.exec(`reset role; set role anon;`);
    await db.query(`select set_config('request.jwt.claim.sub','',false)`);
    await assert.rejects(
      () => db.query(`select * from public.my_photographs_off_the_site()`),
      /permission denied for function my_photographs_off_the_site/,
    );
    // And a signed-in role with no subject claim, which is the shape a broken
    // token takes, gets an empty answer rather than somebody else's paths.
    await db.exec(`reset role; set role authenticated;`);
    await db.query(`select set_config('request.jwt.claim.sub','',false)`);
    assert.equal(
      (await db.query(`select * from public.my_photographs_off_the_site()`)).rows.length,
      0,
    );
    await db.close();
  });
});

// =============================================================================
// B. TASK 1. THE COUNT. What each act leaves in the bucket.
// =============================================================================
test("B. what a withdrawal, an archive and a delete leave behind", async (t) => {
  await t.test("a withdrawal leaves every file that was ever uploaded", async () => {
    const db = await freshDatabase();
    const active = await listing(db, { photographs: 2 });
    const archived = await listing(db, { photographs: 1, status: "archived" });
    assert.equal(await objectsIn(db), 3, "three files uploaded");
    await as(db, ids.landlordA);
    const withdrawn = await one<Record<string, unknown>>(
      db,
      `select public.pseudonymise_my_account() j`,
    );
    assert.equal(
      (withdrawn.j as { after: { full_name: string } }).after.full_name,
      "Withdrawn account",
      "the withdrawal must have run, or the count below is of nothing",
    );
    await tableOwner(db);
    // THE FIGURE. Three of three, and it is the whole of the defect: the
    // profile row is overwritten and not one byte moves.
    assert.equal(await objectsIn(db), 3, "3 of 3 objects left behind by a withdrawal");
    assert.equal(
      await count(db, `select 1 from public.property_images where storage_path is not null`),
      3,
      "and every row that carries a public URL is still there",
    );
    // What the reader sees, which is the other half: the archived listing is
    // gone from the site and its file is not.
    await as(db, ids.studentA);
    assert.equal(
      await count(db, `select 1 from public.properties where id=$1`, [archived.id]),
      0,
      "the archived listing is invisible to a reader",
    );
    assert.equal(
      await count(db, `select 1 from public.properties where id=$1`, [active.id]),
      1,
    );
    await db.close();
  });

  await t.test("archiving a listing leaves its files", async () => {
    const db = await freshDatabase();
    const l = await listing(db, { photographs: 2 });
    await tableOwner(db);
    assert.equal(await objectsIn(db), 2);
    await as(db, ids.landlordA);
    await db.query(`update public.properties set status='archived' where id=$1`, [l.id]);
    await tableOwner(db);
    assert.equal(await objectsIn(db), 2, "2 of 2 objects left behind by an archive");
    await db.close();
  });

  await t.test(
    "deleting the listing outright removes no file either, and 018 refuses the row",
    async () => {
      const db = await freshDatabase();
      const l = await listing(db, { photographs: 1 });
      await tableOwner(db);
      await assert.rejects(
        () => db.query(`delete from public.properties where id=$1`, [l.id]),
        /removes a photograph's file before its row/,
        "018 must refuse the cascade while the file is there",
      );
      assert.equal(await objectsIn(db), 1, "1 of 1 object left behind, and the row kept too");
      assert.equal(await count(db, `select 1 from public.properties where id=$1`, [l.id]), 1);
      await db.close();
    },
  );

  // THE TWO KINDS, said apart, because only one of them is new.
  await t.test("the two kinds of object with nothing behind it", async () => {
    const db = await freshDatabase();
    const l = await listing(db, { photographs: 1, status: "archived" });
    // KIND 1: an object whose row was never written. RN-BUCKET reproduced this
    // from the upload side and server/src/app.ts says so itself above the byte
    // sniff: the anon key can write to the bucket and never call the route.
    await as(db, ids.landlordA);
    await db.query(
      `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
      [`${ids.landlordA}/${l.id}/aaaaaaaa-1111-4111-8111-ffffffffffff.png`],
    );
    await tableOwner(db);
    const kinds = (
      await db.query<{ kind: string }>(
        `select kind from public.photographs_awaiting_removal() order by kind`,
      )
    ).rows.map((r) => r.kind);
    assert.deepEqual(kinds, [
      "no row was ever written",
      "the listing is not on the site",
    ]);
    assert.equal(
      await count(
        db,
        `select 1 from storage.objects o where o.bucket_id='property-images'
          and not exists(select 1 from public.property_images i where i.storage_path=o.name)`,
      ),
      1,
      "1 object attached to nothing",
    );
    await db.close();
  });

  // HIS FIGURE, NOT MINE, and it is here so that nothing above gets read as a
  // reproduction of it. FOR-THE-OWNER.md:49 records 1,378 objects in
  // property-images of which 1,377 point at no row, measured by RN-ORPHANS
  // against a running stack on 27 December. This harness cannot reach a hosted
  // bucket and did not try. Every number in this file is of its own fixtures.
  await t.test("the owner's standing figure is quoted and not reproduced", async () => {
    const text = await readFile(
      new URL("../../../FOR-THE-OWNER.md", import.meta.url),
      "utf8",
    ).catch(() => "");
    if (!text) return; // the tracking directory is not part of the repository
    assert.match(text, /1,377/, "the quoted figure must still be the one on file");
  });
});

// =============================================================================
// C. TASK 2. What 020 part A answers, and to whom.
// =============================================================================
test("C. the inventory answers about the caller and nobody else", async (t) => {
  await t.test("it names the files of the listings already off the site", async () => {
    const db = await freshDatabase();
    const active = await listing(db, { photographs: 2 });
    const archived = await listing(db, { photographs: 2, status: "archived" });
    const unavailable = await listing(db, { photographs: 1, status: "unavailable" });
    await as(db, ids.landlordA);
    const rows = (
      await db.query<{ storage_path: string; listing_status: string }>(
        `select * from public.my_photographs_off_the_site()`,
      )
    ).rows;
    assert.equal(rows.length, 3, "two archived and one unavailable");
    assert.deepEqual(
      rows.map((r) => r.listing_status).sort(),
      ["archived", "archived", "unavailable"],
    );
    for (const p of archived.paths.concat(unavailable.paths))
      assert.ok(rows.some((r) => r.storage_path === p));
    for (const p of active.paths)
      assert.ok(
        !rows.some((r) => r.storage_path === p),
        "an active listing's photographs must not be on the list: a withdrawal does not retire a listing",
      );
    await db.close();
  });

  await t.test("a row with no storage_path is not on the list", async () => {
    // Every property_images row the seed script writes points at an external
    // demo photograph and has no storage_path at all. There is nothing in the
    // bucket for those and 018 says the same thing about them.
    const db = await freshDatabase();
    const l = await listing(db, { photographs: 0, status: "archived" });
    await tableOwner(db);
    await db.query(
      `insert into public.property_images(property_id,image_url) values($1,'https://images.fictional.invalid/demo.jpg')`,
      [l.id],
    );
    await as(db, ids.landlordA);
    assert.equal(
      (await db.query(`select * from public.my_photographs_off_the_site()`)).rows.length,
      0,
    );
    await db.close();
  });

  await t.test("the owner's inventory is granted to nobody", async () => {
    const db = await freshDatabase();
    await tableOwner(db);
    for (const role of ["anon", "authenticated", "service_role"]) {
      const row = await one<{ ok: boolean }>(
        db,
        `select has_function_privilege($1,'public.photographs_awaiting_removal()','execute') ok`,
        [role],
      );
      assert.equal(row.ok, false, `${role} must not be able to call the inventory`);
    }
    const mine = await one<{ ok: boolean }>(
      db,
      `select has_function_privilege('authenticated','public.my_photographs_off_the_site()','execute') ok`,
    );
    assert.equal(mine.ok, true, "and a signed-in person must be able to ask about her own");
    const anon = await one<{ ok: boolean }>(
      db,
      `select has_function_privilege('anon','public.my_photographs_off_the_site()','execute') ok`,
    );
    assert.equal(anon.ok, false);
    await db.close();
  });

  await t.test("020 adds no table, column, policy, grant to anon or trigger", async () => {
    const sql = await readFile(
      new URL("../supabase/migrations/020_photograph_sweep.sql", import.meta.url),
      "utf8",
    );
    const code = sql
      .split("\n")
      .filter((l) => !/^\s*--/.test(l))
      .join("\n");
    for (const forbidden of [
      /create table/i,
      /alter table/i,
      /create policy/i,
      /create trigger/i,
      /delete from/i,
      /grant .* to anon/i,
    ])
      assert.ok(!forbidden.test(code), `020 must not ${forbidden}`);
  });
});

// =============================================================================
// D. The withdraw route, which is the only removal this product can perform.
//
// The stand-in is photo-removal.test.ts's, including the part that matters: a
// remove() that deleted nothing answers 200 with an empty list and no error,
// because that is what a real Supabase does. Both listeners are on 127.0.0.1
// on an ephemeral port and both are closed in the same test.
// =============================================================================
const USER = ids.landlordA;
const PROP = "90000000-0000-4000-8000-000000000099";
const OFF = [
  { image_id: "90000000-0000-4000-8000-0000000000a1", property_id: PROP, storage_path: `${USER}/${PROP}/a1.png`, listing_status: "archived" },
  { image_id: "90000000-0000-4000-8000-0000000000a2", property_id: PROP, storage_path: `${USER}/${PROP}/a2.png`, listing_status: "unavailable" },
];

// `absent` is the third answer a real bucket gives and the only one part D had
// no fixture for until now: remove() answers 200 with an empty list, exactly as
// it does when row-level security hid the object, AND list() then reports the
// object is not there. 018 part B measured that pair on the local stack. It is
// what a retry after an earlier refusal looks like, and the route must let it
// through rather than keep the row for ever.
function fakeSupabase(options: {
  canRemove?: boolean;
  absent?: boolean;
  off?: typeof OFF;
}) {
  const removed: string[] = [];
  const deletedRows: string[] = [];
  const order: string[] = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1");
    const send = (code: number, b: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(b));
    };
    if (url.pathname === "/auth/v1/user")
      return send(200, { id: USER, aud: "authenticated", email: "owner@fictional.invalid" });
    if (url.pathname === "/rest/v1/profiles") return send(200, { role: "landlord" });
    if (url.pathname === "/rest/v1/rpc/my_photographs_off_the_site") {
      order.push("ask");
      return send(200, options.off ?? OFF);
    }
    if (url.pathname === "/rest/v1/rpc/pseudonymise_my_account") {
      order.push("withdraw");
      return send(200, {
        already: false,
        after: { full_name: "Withdrawn account", email: "withdrawn-x@withdrawn.invalid" },
        properties_kept: 2,
      });
    }
    if (url.pathname === "/rest/v1/property_images" && req.method === "DELETE") {
      deletedRows.push(url.search);
      order.push("row");
      return send(204, null);
    }
    if (url.pathname.startsWith("/storage/v1/object/list/"))
      return send(200, options.canRemove === false ? [{ name: "a1.png" }] : []);
    if (url.pathname.startsWith("/storage/v1/object/") && req.method === "DELETE") {
      order.push("remove");
      const prefixes: string[] = await new Promise((r) => {
        let s = "";
        req.on("data", (c) => (s += c));
        req.on("end", () => r(JSON.parse(s || "{}").prefixes ?? []));
      });
      if (options.canRemove === false || options.absent) return send(200, []);
      removed.push(...prefixes);
      return send(200, prefixes.map((name) => ({ name })));
    }
    send(404, { error: `unhandled ${req.method} ${url.pathname}` });
  });
  return { server, removed, deletedRows, order };
}

async function withdraw(
  options: { canRemove?: boolean; absent?: boolean; off?: typeof OFF } = {},
) {
  const fake = fakeSupabase(options);
  await new Promise<void>((r) => fake.server.listen(0, "127.0.0.1", r));
  const app = createApp({
    url: `http://127.0.0.1:${(fake.server.address() as { port: number }).port}`,
    key: "test-public-key",
    origins: ["http://127.0.0.1:5173"],
  });
  const api: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => api.once("listening", r));
  try {
    const response = await fetch(
      `http://127.0.0.1:${(api.address() as { port: number }).port}/api/profile/withdraw`,
      { method: "POST", headers: { Authorization: "Bearer fictional-token" } },
    );
    const text = await response.text();
    return {
      status: response.status,
      body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      ...fake,
    };
  } finally {
    await new Promise<void>((r) => api.close(() => r()));
    await new Promise<void>((r) => fake.server.close(() => r()));
  }
}

test("D. withdrawing removes the photographs of the listings already off the site", async (t) => {
  await t.test("the files go, then their rows, then the name", async () => {
    const out = await withdraw();
    assert.equal(out.status, 200);
    assert.deepEqual(out.removed, OFF.map((o) => o.storage_path));
    assert.equal(out.deletedRows.length, 2);
    assert.equal(out.body.photographs_removed, 2);
    assert.equal(out.body.photographs_kept, 0);
    // 018's order, and the withdrawal last: the file before the row, and the
    // name taken back only after the product has done what it can with the
    // bytes. A row deleted first leaves a file nothing can address.
    assert.deepEqual(out.order, [
      "ask", "remove", "row", "remove", "row", "withdraw",
    ]);
    assert.equal(
      (out.body.after as { full_name: string }).full_name,
      "Withdrawn account",
      "and the answer still carries what 013 returned",
    );
  });

  await t.test("a file the bucket keeps is counted as kept, and its row stays", async () => {
    const out = await withdraw({ canRemove: false });
    assert.equal(out.status, 200, "a refusal must not block the withdrawal itself");
    assert.equal(out.body.photographs_removed, 0);
    assert.equal(out.body.photographs_kept, 2);
    assert.equal(out.deletedRows.length, 0, "the Remove button must still reach the file");
    assert.equal(
      (out.body.after as { full_name: string }).full_name,
      "Withdrawn account",
    );
  });

  await t.test(
    "a file that is already gone takes its row with it, and is not counted kept",
    async () => {
      // THE BRANCH server/src/app.ts's withdrawal fallback exists for, and the
      // one part D had no fixture for. remove() answers 200 with an empty list
      // and list() then reports the object absent, which is what a retry after
      // an earlier refusal looks like. `gone = !found?.length` is the line
      // under test: flip it to a constant false and this is the only test in
      // the suite that notices, which is why it is here.
      const out = await withdraw({ absent: true });
      assert.equal(out.status, 200);
      assert.deepEqual(
        out.removed,
        [],
        "the bucket removed nothing, because there was nothing there to remove",
      );
      assert.equal(
        out.body.photographs_removed,
        2,
        "a file that is not there is off the site, and must be answered as" +
          " removed rather than kept for ever",
      );
      assert.equal(
        out.body.photographs_kept,
        0,
        "/privacy promises the landlord how many could not be removed. Two" +
          " that are already gone is not two that were kept",
      );
      assert.equal(
        out.deletedRows.length,
        2,
        "the rows must go with the files. A row whose file is absent is a row" +
          " with a Remove button that can never do anything",
      );
      assert.deepEqual(out.order, [
        "ask", "remove", "row", "remove", "row", "withdraw",
      ]);
    },
  );

  await t.test("a withdrawal with nothing off the site removes nothing", async () => {
    const out = await withdraw({ off: [] });
    assert.equal(out.status, 200);
    assert.deepEqual(out.removed, []);
    assert.equal(out.body.photographs_removed, 0);
    assert.equal(out.body.photographs_kept, 0);
    assert.deepEqual(out.order, ["ask", "withdraw"]);
  });
});

// =============================================================================
// E. TASK 3. The sentence. /privacy enumerated what survives a withdrawal and
// mentioned photographs zero times, which RN-BUCKET called most of the defect.
// =============================================================================
test("E. /privacy says what happens to a photograph", async (t) => {
  const page = await readFile(
    new URL("../client/src/privacy-page.tsx", import.meta.url),
    "utf8",
  );
  await t.test("it names photographs in the list of what survives", async () => {
    assert.match(page, /photographs on any listing of yours/);
  });
  await t.test("it says the address does not expire, which is the fact", async () => {
    assert.match(page, /does\s*\n?\s*not expire/);
  });
  await t.test("and the profile page says the same thing after the act", async () => {
    const account = await readFile(
      new URL("../client/src/account-pages.tsx", import.meta.url),
      "utf8",
    );
    assert.match(account, /photographSummary/);
    assert.match(account, /were not touched/);
    assert.match(account, /could not be removed/);
  });
  await t.test("it does not claim more than the product does", async () => {
    // The route removes the files of listings already off the site and nothing
    // else. A page that said "your photographs are deleted" would be the lie
    // 018's head and PHOTO_FILE_KEPT were both written to avoid.
    assert.ok(!/photographs are deleted/i.test(page));
    assert.match(page, /how many it could not remove/);
  });
});
