// The sentence a landlord reads when a listing is full.
//
// WHAT THESE TESTS DEFEND. 016 raises 'new row violates row-level security
// policy' on purpose and puts the helpful sentence in DETAIL. Measured through
// the real form against the real stack, Supabase Storage keeps `message` and
// discards everything else, so the borrowed half arrived and the owner's half
// never did: a landlord's twenty-fifth upload printed, in lower case, in a pink
// box, "new row violates row-level security policy".
//
// The fix is not in the database. 016's trigger is untouched and stays the
// backstop. The sentence is spoken on the client, from a count of the same
// objects the trigger counts, taken before the upload and taken again if the
// trigger fires anyway.
//
// The three things that could quietly undo it, and so are asserted here:
//   1. the client's ceiling drifting from the migrations' ceiling;
//   2. the client printing storage's sentence again, from any path;
//   3. a translation that names the ceiling on a refusal that was not about it
//      - measured, three different causes return that identical string.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  imageCeilingRefusal,
  isStorageRefusal,
  LISTING_IMAGE_CEILING,
  NOTHING_UPLOADED,
  STORAGE_REFUSAL,
  UPLOAD_FAILED,
  UPLOAD_REFUSED_UNEXPLAINED,
} from "../client/src/image-ceiling";
import { result } from "../server/src/app";

const source = (path: string) =>
  readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the client's ceiling is the number the migrations enforce", async () => {
  const [fourteen, sixteen] = await Promise.all([
    source("supabase/migrations/015_one_rule_one_place.sql"),
    source("supabase/migrations/017_image_ceiling_atomic.sql"),
  ]);
  // 016's trigger body: `if v_count >= 24 then`.
  const enforced = sixteen.match(/v_count\s*>=\s*(\d+)/);
  assert.ok(enforced, "016 no longer compares the count against a number");
  assert.equal(
    Number(enforced[1]),
    LISTING_IMAGE_CEILING,
    "the sentence names a limit the database does not enforce",
  );
  // 014 part C is where the number was chosen. It must still say the same one.
  assert.ok(
    /\b24\b/.test(fourteen),
    "014 no longer mentions 24; the two have drifted",
  );
});

test("the refusal names the limit, the count and what to do", () => {
  const full = imageCeilingRefusal(24, 1);
  assert.ok(full, "a 25th photograph must be refused");
  assert.match(full, /\b24\b/, "the sentence must name the limit");
  assert.match(full, /photograph/i);
  assert.match(full, /Remove a photograph from this listing/);
  // It must not borrow the database's words, which is the whole defect.
  assert.ok(!full.includes(STORAGE_REFUSAL));
  assert.ok(!/row-level|policy|SQLSTATE|23514|42501/i.test(full));
});

test("a batch that would cross the ceiling says how many fit", () => {
  const over = imageCeilingRefusal(22, 5);
  assert.ok(over);
  assert.match(over, /holds 22 photographs/);
  assert.match(over, /chose 5 more/);
  assert.match(over, /Choose 2 files or fewer/);
  const one = imageCeilingRefusal(23, 2);
  assert.ok(one);
  assert.match(one, /Choose 1 file or fewer/, "one file, not one files");
});

test("what fits is not refused", () => {
  assert.equal(imageCeilingRefusal(0, 24), null);
  assert.equal(imageCeilingRefusal(23, 1), null);
  assert.equal(imageCeilingRefusal(24, 0), null);
  assert.equal(imageCeilingRefusal(10, 3), null);
});

test("only the pre-flight refusal claims nothing was uploaded", () => {
  // The backstop fires part way through a batch, when earlier files may be in,
  // so the sentence it uses must not claim the opposite.
  assert.ok(!imageCeilingRefusal(24, 1)!.includes("Nothing you chose"));
  assert.match(NOTHING_UPLOADED, /Nothing you chose has been uploaded\./);
});

test("storage's refusal is recognised, and recognised only from the message", () => {
  assert.ok(isStorageRefusal({ message: STORAGE_REFUSAL }));
  assert.ok(isStorageRefusal(new Error(STORAGE_REFUSAL)));
  assert.ok(!isStorageRefusal({ message: "Failed to fetch" }));
  assert.ok(!isStorageRefusal(null));
  assert.ok(!isStorageRefusal("new row violates row-level security policy"));
});

test("an unexplained refusal says so instead of naming the ceiling", () => {
  // Measured: a folder belonging to another landlord, a listing that is not
  // mine, and the 25th upload all answer with the SAME string. A client that
  // translated the string alone would tell a landlord their listing was full
  // when it was not.
  assert.ok(!UPLOAD_REFUSED_UNEXPLAINED.includes(STORAGE_REFUSAL));
  assert.match(UPLOAD_REFUSED_UNEXPLAINED, /not at its 24-photograph limit/);
  assert.match(
    UPLOAD_REFUSED_UNEXPLAINED,
    /Nothing on your listing was changed/,
  );
});

test("an upload that failed some other way is still said in our words", () => {
  assert.match(UPLOAD_FAILED, /JPEG, PNG or WebP under 5 MB/);
  assert.match(UPLOAD_FAILED, /Nothing on your listing was changed/);
  assert.ok(!UPLOAD_FAILED.includes(STORAGE_REFUSAL));
});

test("the upload path never throws storage's own error at the screen", async () => {
  const page = await source("client/src/landlord-pages.tsx");
  assert.ok(
    !/throw upload\.error;/.test(page),
    "a bare `throw upload.error` puts the database's sentence in the pink box",
  );
  // The count is taken before the loop, not only after a failure.
  const submit = page.slice(page.indexOf("async function submit"));
  const preflight = submit.indexOf("countListingFolder");
  const loop = submit.indexOf("for (const file of files)");
  assert.ok(preflight > -1 && loop > -1 && preflight < loop, "count first");
  // And taken again when storage refuses, so the number and not the string
  // decides what is said.
  assert.ok(
    submit.indexOf("countListingFolder", loop) > loop,
    "the backstop must re-count before it names the ceiling",
  );
});

test("the counter counts objects, not property_images rows", async () => {
  // Measured on the local stack: 24 objects in the folder, 0 rows in the table
  // for the same listing, because 001's https-only check refuses the row on an
  // http install. Counting rows would have reported 0 and refused nothing.
  const page = await source("client/src/landlord-pages.tsx");
  const fn = page.slice(
    page.indexOf("async function countListingFolder"),
    page.indexOf("export function PropertyForm"),
  );
  assert.match(fn, /storage\s*\.from\("property-images"\)/);
  assert.ok(
    !/property_images/.test(fn),
    "the ceiling is about files in the bucket, not rows on the page",
  );
  assert.match(fn, /return null/, "a bucket that will not answer is not a 0");
  // And it counts every entry, because 016's trigger counts every row under
  // the folder. A filter here that looked more like the page would count one
  // fewer than the rule and let the raw sentence back through.
  assert.match(fn, /listed\.data\.length/);
  assert.ok(
    !/\.filter\(/.test(fn),
    "filtering the count makes it disagree with the trigger that enforces it",
  );
});

// THE REPAIR, and why this test no longer reads the migration as text.
//
// It used to assert that 017's source contains the line
// `raise exception 'new row violates row-level security policy'`, the errcode
// and the DETAIL. That pinned the SPELLING of one statement in one file. The
// FACT it was there to protect is narrower and more important: the sentence
// the database really emits for a twenty-fifth upload is the one
// `isStorageRefusal()` matches on, so the client knows to look again and name
// the ceiling itself. If the two ever part company the owner stops getting the
// explained refusal and gets `UPLOAD_FAILED` instead, and no amount of reading
// 017's text can tell you that happened: a LATER migration can replace the
// trigger and leave 017's bytes exactly as they are.
//
// So the subject here is now the error Postgres actually raises, with every
// migration up to 020 applied, on the same insert the real upload makes. It
// does not read 017 at all.
const CEILING_FOLDER =
  "11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222";
const ceilingImage = (n: number) =>
  `${CEILING_FOLDER}/${String(n).padStart(8, "0")}-3333-3333-3333-333333333333.png`;

/** A database with every migration applied, built the way the storage tests
 *  build one: the Supabase objects the migrations expect, then every file in
 *  supabase/migrations in order. Nothing here is a copy of a migration. */
async function databaseWithEveryMigration() {
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import(
    "@electric-sql/pglite/contrib/btree_gist"
  );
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
  const dir = new URL("../supabase/migrations/", import.meta.url);
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files)
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  return { db, files };
}

test("the refusal the database really raises is the one the client matches on", async (t) => {
  const { db, files } = await databaseWithEveryMigration();
  assert.ok(
    files.length >= 20,
    `only ${files.length} migrations were applied; the ceiling may not be installed at all`,
  );
  for (let i = 0; i < LISTING_IMAGE_CEILING; i++)
    await db.query(
      `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
      [ceilingImage(i)],
    );

  let raised: { message: string; code?: string; detail?: string } | null = null;
  try {
    await db.query(
      `insert into storage.objects(name,bucket_id) values($1,'property-images')`,
      [ceilingImage(LISTING_IMAGE_CEILING)],
    );
  } catch (e) {
    raised = e as { message: string; code?: string; detail?: string };
  }
  assert.ok(raised, "the twenty-fifth object was accepted; the ceiling is gone");

  await t.test(
    "isStorageRefusal() recognises it, which is what makes the owner's sentence reachable",
    () => {
      // The client counts the folder again and names the ceiling ONLY on a
      // refusal it recognises. An unrecognised one falls to UPLOAD_FAILED,
      // which tells a landlord to check the file type and the network for a
      // listing that is simply full.
      assert.equal(isStorageRefusal(raised), true, raised!.message);
    },
  );

  await t.test("and it is a 42501, so the stack calls it a refusal", () => {
    // Not 23514. The round that told the truth here measured the twenty-fifth
    // upload arriving as a 500 that read as a crash.
    assert.equal(raised!.code, "42501");
  });

  await t.test(
    "the owner's own half is in DETAIL, where the database can still put it",
    () => {
      // Supabase Storage discards DETAIL in transport, which is why the
      // sentence is spoken on the client. It is still raised, so an install
      // that reads the log sees the reason.
      assert.ok(
        String(raised!.detail).includes(String(LISTING_IMAGE_CEILING)),
        String(raised!.detail),
      );
    },
  );

  await t.test("and the twenty-fifth did not land", async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from storage.objects where bucket_id='property-images' and name like $1`,
      [`${CEILING_FOLDER}/%`],
    );
    assert.equal(rows[0].n, LISTING_IMAGE_CEILING);
  });
  await db.close();
});

test("result() keeps a P0001's detail, which PostgREST does carry", () => {
  // The same fault class as the ceiling, on the other side of the product, and
  // this half IS ours: 017 raises its message and puts the explanation in
  // DETAIL, PostgREST delivers both, and result() used to print only the first.
  const thrown = (error: {
    code?: string;
    message: string;
    details?: string | null;
  }) => {
    try {
      result({ data: null, error });
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  };
  assert.equal(
    thrown({
      code: "P0001",
      message: "RabbitNest removes a photograph's file before its row",
      details: "property_images 1 still points at property-images/a/b/c.png.",
    }),
    "RabbitNest removes a photograph's file before its row. property_images 1 still points at property-images/a/b/c.png.",
  );
  // A P0001 with nothing in DETAIL is unchanged, and a sentence that already
  // ends does not gain a second full stop.
  assert.equal(
    thrown({ code: "P0001", message: "Write something first" }),
    "Write something first",
  );
  assert.equal(
    thrown({
      code: "P0001",
      message: "This conversation is closed.",
      details: "It ended 30 days ago.",
    }),
    "This conversation is closed. It ended 30 days ago.",
  );
  // Nothing else gains a detail: a 42501 still says one thing, and it is the
  // product's own sentence rather than anything the database said.
  //
  // Written as two relations and not as the sentence itself. The sentence is
  // the owner's, on his blame line in server/src/app.ts since 8 November, and
  // the rule here is about DETAIL and pass-through, not about its wording.
  const deniedWithDetail = thrown({
    code: "42501",
    message: "whatever",
    details: "and more",
  });
  assert.equal(
    deniedWithDetail,
    thrown({ code: "42501", message: "whatever" }),
    "a 42501 gained something from DETAIL. Only P0001 may carry one",
  );
  assert.ok(
    deniedWithDetail !== null && deniedWithDetail.length > 0,
    "a 42501 was not refused at all, or left the reader with nothing",
  );
  assert.doesNotMatch(
    deniedWithDetail,
    /whatever|and more/,
    `the database's own words reached the reader: "${deniedWithDetail}"`,
  );
});

test("the https-only check is explained, not called a value out of range", () => {
  // The same fault class on the row side, and reachable on this very stack:
  // 001's check refuses every photograph row on an http install, and the 23514
  // fallback told a landlord to check an entry that has nothing to do with it.
  // 001 is not touched; only what the reader is told when it fires.
  let said = "";
  try {
    result({
      data: null,
      error: {
        code: "23514",
        message:
          'new row for relation "property_images" violates check constraint "property_images_image_url_check"',
        details: null,
      },
    });
  } catch (e) {
    said = (e as Error).message;
  }
  assert.match(said, /begin with https/);
  assert.match(said, /Nothing was added to your listing/);
  assert.ok(!said.includes("property_images_image_url_check"));
  assert.ok(!/outside the range/.test(said));
  // Every other check constraint still falls to the sentence that says the
  // least untrue thing, which is a known limit and not a claim.
  try {
    result({
      data: null,
      error: {
        code: "23514",
        message: 'violates check constraint "something_new_check"',
      },
    });
  } catch (e) {
    assert.match((e as Error).message, /outside the range this field allows/);
  }
});
