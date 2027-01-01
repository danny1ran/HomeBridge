/* THE SEED SCRIPT MUST SEND A MAP PIN, and for fourteen months it did not.
 *
 * RN-WHYNULL settled why the fifteen is_demo rows in the local database carry
 * `latitude` null while `shared/demo.ts` holds a coordinate for every one of
 * them. The answer is a single destructure in `scripts/seed.ts`, and its
 * history, read with `git log --reverse` over that one line:
 *
 *   8 Nov 2026,  Danny1ran, first commit   const { property_images, ...base }
 *   10 Nov 2026, Danny1ran, c733151        const { property_images, latitude, longitude, ...base }
 *   26 Dec 2026, KrishCoder, e46ee38       const { property_images, ...base }
 *   27 Dec 2026, Danny1ran, cb45e61 12:28  (that change reaches the main line)
 *
 * The strip was DELIBERATE AND CORRECT when Danny wrote it on 10 November: he
 * had just added `samplePoints` to `shared/demo.ts`, and `public.properties`
 * had no coordinate columns at all until `003_coordinates.sql` on 26 December,
 * so sending them would have failed with PGRST204 on every run.
 *
 * It stopped being correct the moment that migration landed, and the fifteen
 * rows were seeded on 27 December from a checkout that still carried it. They
 * have not been reseeded since. So every one of them is active with no pin,
 * every one violates `properties_active_needs_pin`, and the owner cannot edit
 * any of them: a check constraint is tested against the candidate row of every
 * later write, whatever column that write names.
 *
 * NOTHING GUARDED THE LINE. `scripts/seed.ts` is named by no test in this
 * repository, so a one-word change to a destructure put fifteen rows into a
 * state the product cannot edit and no suite went red. These tests are that
 * guard, and they assert the OUTCOME rather than the text wherever they can:
 * part A applies every migration and seeds exactly as the script seeds, so it
 * fails if the strip returns, if `shared/demo.ts` loses a coordinate, or if a
 * later migration tightens the rule again.
 *
 * THERE IS NO PRODUCT DEFECT HERE AND THIS FILE IS NOT CLAIMING ONE. Every
 * live write path was checked in RN-WHYNULL and not one of them can drop a
 * pin: `coordinate()` in `shared/validation.ts` maps null to undefined, which
 * in `propertyPatchSchema.partial()` means absent rather than cleared, so no
 * PATCH can clear a coordinate; and the server turns a PGRST204 into a 503
 * naming the migration to apply rather than silently writing the row without
 * the column. What is guarded here is a script, which is the one writer that
 * reaches the table without going through either.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { demoProperties } from "../shared/demo";
import { hasMapPin } from "../client/src/listing-views";

const LANDLORD = "70000000-0000-4000-8000-000000000002";
const MIGRATIONS = [
  "001_homebridge.sql", "002_integrity.sql", "003_coordinates.sql",
  "004_booking_snapshot.sql", "005_owner_ads.sql", "006_notifications.sql",
  "007_pin_required.sql", "008_contact_retention.sql", "009_contact_window.sql",
  "010_landlord_identity.sql", "011_account_log.sql", "012_safety_reports.sql",
  "013_pseudonymise.sql", "014_booking_messages.sql", "015_one_rule_one_place.sql",
  "016_bucket_ceilings.sql", "017_image_ceiling_atomic.sql",
  "018_photograph_before_row.sql", "019_withdrawn_public.sql",
  "020_photograph_sweep.sql",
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
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;`);
  for (const file of MIGRATIONS)
    await db.exec(
      await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"),
    );
  await db.query(`insert into auth.users values($1,$2,$3)`, [
    LANDLORD,
    "seedowner@example.invalid",
    JSON.stringify({ full_name: "Fictional Owner Tran", role: "landlord" }),
  ]);
  return db;
}

/** The first fifteen rows, which are the ones `scripts/seed.ts` inserts. The
 *  constant holds twenty-five; rows sixteen to twenty-five are appended and
 *  nothing inserts them, which RN-FOREIGN found drawn on the map as ten
 *  listings no database holds. */
const SEEDED = demoProperties.slice(0, 15);

/** The field names `scripts/seed.ts` removes from a demo row before the
 *  upsert, READ FROM THAT FILE rather than retyped here.
 *
 *  The first version of this suite built the payload from a copy of the line
 *  instead, and reverting the script to its 10 November form left part A
 *  green: an outcome test that reimplements the thing it is testing tests
 *  nothing about it. Parsing the real line means the inserts below carry
 *  whatever the script would carry, so part A goes red on the same change
 *  part C names. */
async function strippedBySeed(): Promise<string[]> {
  const source = await readFile(
    new URL("../scripts/seed.ts", import.meta.url),
    "utf8",
  );
  const line = source.split("\n").find((l) => l.includes("} = sample"));
  if (!line) throw new Error("scripts/seed.ts no longer destructures the demo row");
  return line
    .slice(line.indexOf("{") + 1, line.indexOf("}"))
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith("..."));
}

/** One demo row as the seed script would send it. */
async function asSeedSends(sample: Record<string, unknown>) {
  const row = { ...sample };
  for (const field of await strippedBySeed()) delete row[field];
  return row;
}

describe("A. the payload the seed script sends, against every migration", () => {
  test("all fifteen go in and not one violates the pin rule", async () => {
    const db = await freshDatabase();
    try {
      /* Exactly the shape `scripts/seed.ts` builds: the fields THAT FILE
         removes are removed, landlord_id replaced, available_from recomputed,
         everything else straight from shared/demo.ts. If the destructure
         strips the coordinate again, these inserts stop carrying one and 007
         refuses them. */
      let refused = 0;
      for (const sample of SEEDED) {
        const row = {
          ...(await asSeedSends(sample as unknown as Record<string, unknown>)),
          landlord_id: LANDLORD,
          available_from: new Date(Date.now() + 30 * 86400000)
            .toISOString()
            .slice(0, 10),
        };
        const keys = Object.keys(row);
        try {
          await db.query(
            `insert into public.properties(${keys.join(",")}) values(${keys
              .map((_, i) => `$${i + 1}`)
              .join(",")})`,
            Object.values(row),
          );
        } catch (e) {
          refused++;
          assert.fail(
            `the seed payload for "${sample.title}" was refused: ${(e as Error).message}`,
          );
        }
      }
      assert.equal(refused, 0);
      const { rows } = await db.query<{ n: number }>(
        "select count(*)::int n from public.properties where status='active' and latitude is null",
      );
      assert.equal(
        rows[0].n,
        0,
        "the seed left active listings with no map pin, which is the state the owner's fifteen rows are in",
      );
    } finally {
      await db.close();
    }
  });

  test("and the pin rule can then be validated across the whole table", async () => {
    const db = await freshDatabase();
    try {
      for (const sample of SEEDED) {
        const row = {
          ...(await asSeedSends(sample as unknown as Record<string, unknown>)),
          landlord_id: LANDLORD,
        };
        const keys = Object.keys(row);
        await db.query(
          `insert into public.properties(${keys.join(",")}) values(${keys
            .map((_, i) => `$${i + 1}`)
            .join(",")})`,
          Object.values(row),
        );
      }
      /* 007_pin_required.sql adds the constraint NOT VALID, so the rows that
         were already outside it survive. This is the statement that says there
         are none: it is in a comment in that migration as the thing to run once
         the table is clean, and it has never succeeded against the local
         database. */
      await db.exec(
        "alter table public.properties validate constraint properties_active_needs_pin",
      );
    } finally {
      await db.close();
    }
  });
});

describe("B. the constant the seed reads from", () => {
  test("every one of the fifteen carries a pin the map will draw", () => {
    const pinless = SEEDED.filter((home) => !hasMapPin(home)).map((h) => h.title);
    assert.deepEqual(
      pinless,
      [],
      `shared/demo.ts holds a sample listing with no usable coordinate: ${JSON.stringify(pinless)}`,
    );
  });

  test("and no two of the fifteen sit on the same point", () => {
    /* Not a rule the product enforces, and it is not asserted as one. It is
       asserted because fifty-five of our own fixture rows DO share one point,
       which RN-ONEPIN traced to about twenty scripts in make-it-work, and the
       demo seed is the one source of pins that has never had that problem.
       If it acquires it, the map's stacked-pin path starts firing on the
       owner's own sample data and a reader cannot tell our litter from his. */
    const points = SEEDED.map((h) => `${h.latitude},${h.longitude}`);
    assert.equal(new Set(points).size, points.length);
  });
});

describe("C. the one thing here that is read as text, and why", () => {
  test("scripts/seed.ts removes property_images from the row and nothing else", async () => {
    /* A source assertion, which this repository prefers not to make, and the
       reason it is made here is that `scripts/seed.ts` is a top-level-await
       script that opens a Supabase client as its first act. It cannot be
       imported and its payload cannot be observed without a network. Part A
       tests the OUTCOME of the payload this line produces; this names the line
       itself, because the line is the thing that changed and the thing that
       could change back.

       It is deliberately narrow: it asserts what is removed, not the whole
       statement, so reformatting, renaming `base`, or adding a field to the
       row leaves it green. */
    const removed = await strippedBySeed();
    assert.deepEqual(
      removed,
      ["property_images"],
      `the seed removes ${JSON.stringify(removed)} from the row before the upsert. ` +
        `Removing latitude or longitude is what left the owner's fifteen listings ` +
        `active with no pin and therefore uneditable.`,
    );
  });
});
