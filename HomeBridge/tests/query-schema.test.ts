// =============================================================================
// Round RN-BLIND. Do the server's PostgREST queries name things that exist?
//
// WHY THIS FILE EXISTS. The suite's 624 tests check the schema (against PGlite)
// and the server's refusals (against createApp pointed at
// https://example.supabase.co, a host that never answers). Nothing in between.
// No test in this repository has ever handed one of the server's query strings
// to anything that parses it, so a query naming a table, an embedded relation
// or a function that does not exist passes every test and then returns
// PGRST200 or PGRST202 to every user who loads the page.
//
// Measured, not reasoned. On 1153ebb, changing all three occurrences of
//   .select("*,property_images(*)")  ->  .select("*,property_imagez(*)")
// in server/src/app.ts left the suite at 624 of 624. That break takes out the
// browse list, the property page and the owner's own listings: nobody can see a
// home, so nobody can book one. The round document is make-it-work/ROUND-BLIND.md.
//
// WHAT THIS DOES AND DOES NOT COVER. It checks identifiers, not semantics: the
// name in .from(), every embedded relation inside a .select() string, and every
// .rpc() name must exist in the schema the migrations build. It does NOT check
// plain column names, argument names, or whether a relationship is traversable
// in the direction PostgREST needs. Those are the rest of the class and this
// file does not close them. It closes the part that is cheap to close.
// =============================================================================
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

/** Read from the directory, not written out. A hardcoded list is how this
    file first produced a false positive: built against 001 to 018 it reported
    ad_prices missing on a tree where 005_owner_ads.sql creates it, because the
    list had not been updated with the merge. The directory cannot go stale. */
const migrations = async () =>
  (await readdir(new URL("../supabase/migrations", import.meta.url)))
    .filter((f) => f.endsWith(".sql"))
    .sort();

/** Block comments out, then line comments, so a name that appears only inside a
    comment is not counted as a query. The same filter card-hierarchy.test.ts
    uses, and for the same reason: a round before it asserted against a comment. */
const uncommented = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "")
   .split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

test("every relation and function the server queries exists in the schema", async (t) => {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,name text,bucket_id text); alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`);
  for (const file of await migrations())
    await db.exec(
      await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"),
    );

  const relations = new Set(
    (
      await db.query<{ relname: string }>(
        `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind in ('r','v','m','f','p')`,
      )
    ).rows.map((r) => r.relname),
  );
  const functions = new Set(
    (
      await db.query<{ proname: string }>(
        `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'`,
      )
    ).rows.map((r) => r.proname),
  );
  await db.close();

  const source = uncommented(
    await readFile(new URL("../server/src/app.ts", import.meta.url), "utf8"),
  );

  await t.test("the probe found a schema at all", () => {
    // Negative control for this file's own instrument. A query that returns
    // nothing would make every assertion below pass having measured nothing,
    // which is how RN-TXN's first three readings came out reassuring and wrong.
    assert.ok(relations.has("properties"), "no relations read from the catalog");
    assert.ok(functions.has("my_appointments"), "no functions read from the catalog");
  });

  await t.test("every .from() names a relation that exists", () => {
    const tables = [...source.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]);
    assert.ok(tables.length >= 7, `only ${tables.length} .from() calls found`);
    const missing = [...new Set(tables)].filter((t) => !relations.has(t)).sort();
    assert.deepEqual(missing, [], `server queries tables that do not exist: ${missing.join(", ")}`);
  });

  await t.test("every embedded relation in a select() exists", () => {
    const embedded = new Set<string>();
    for (const [, body] of source.matchAll(/\.select\("([^"]*)"/g))
      for (const [, name] of body.matchAll(/([a-z_]+)\s*(?:![a-z]+)?\s*\(/g))
        embedded.add(name);
    assert.ok(embedded.size >= 2, `only ${embedded.size} embedded relations found`);
    const missing = [...embedded].filter((e) => !relations.has(e)).sort();
    assert.deepEqual(missing, [], `select() embeds relations that do not exist: ${missing.join(", ")}`);
  });

  await t.test("every .rpc() names a function that exists", () => {
    const rpcs = [...source.matchAll(/\.rpc\("([a-z_]+)"/g)].map((m) => m[1]);
    assert.ok(rpcs.length >= 10, `only ${rpcs.length} .rpc() calls found`);
    const missing = [...new Set(rpcs)].filter((r) => !functions.has(r)).sort();
    assert.deepEqual(missing, [], `server calls functions that do not exist: ${missing.join(", ")}`);
  });
});
