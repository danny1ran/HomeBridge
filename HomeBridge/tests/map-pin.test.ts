// The map plots a listing only when it carries both coordinates. These tests
// hold the three places that decides: the schema the server parses a new
// listing with, the database rule that stops a pinless listing being active,
// and the filter the map itself applies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { propertySchema, propertyPatchSchema } from "../shared/validation.js";
import { hasMapPin } from "../client/src/listing-views.js";

const listing = {
  title: "Room above the fictional bakery",
  description: "A fictional room, used only by this test. Not a real home.",
  city: "Hamilton",
  address: "9 Fictional Larkspur Lane",
  monthly_rent: 900,
  room_type: "Private room",
  bedrooms: 1,
  bathrooms: 1,
  amenities: ["Wi-Fi"],
  available_from: "2027-02-01",
};

test("a listing cannot be created without a map pin", () => {
  for (const pin of [
    {},
    { latitude: null, longitude: null },
    { latitude: "", longitude: "" },
    { latitude: 43.26 },
    { longitude: -79.92 },
  ]) {
    const r = propertySchema.safeParse({ ...listing, ...pin });
    assert.equal(r.success, false, `${JSON.stringify(pin)} was accepted`);
  }
  // The landlord is told what to do, not which field is of the wrong type.
  const refused = propertySchema.safeParse(listing);
  assert.equal(refused.success, false);
  assert.match(
    refused.error!.issues[0].message,
    /Place the pin on the map/,
    "the message has to say what to do about it",
  );
  const made = propertySchema.parse({
    ...listing,
    latitude: "43.260900",
    longitude: "-79.919200",
  });
  assert.equal(made.latitude, 43.2609);
  assert.equal(made.longitude, -79.9192);
  // And what the schema produces is what the map will draw.
  assert.equal(hasMapPin(made), true);
});

test("an existing pin cannot be removed by an edit", () => {
  assert.equal(
    propertyPatchSchema.safeParse({ latitude: null, longitude: null }).success,
    false,
  );
  assert.equal(
    propertyPatchSchema.safeParse({ latitude: 43.3, longitude: -79.8 }).success,
    true,
  );
});

test("the map draws a listing only when both coordinates are real", () => {
  assert.equal(hasMapPin({ latitude: 43.26, longitude: -79.92 }), true);
  for (const home of [
    {},
    { latitude: null, longitude: null },
    { latitude: 43.26, longitude: null },
    { latitude: Number.NaN, longitude: -79.92 },
    { latitude: 91, longitude: -79.92 },
    { latitude: 43.26, longitude: -181 },
  ])
    assert.equal(hasMapPin(home), false, `${JSON.stringify(home)} was drawn`);
});

test("the landlord form cannot be submitted without the pin", async () => {
  const picker = await readFile(
    new URL("../client/src/pin-picker.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(
    picker.match(/\n\s*required\n/g)?.length,
    2,
    "both coordinate inputs carry required",
  );
  assert.match(picker, /cannot be saved until the pin is placed/);
  // No geocoder, and none is being added: the pin is the landlord's own click.
  assert.doesNotMatch(picker, /fetch\(|nominatim|geocode\?/i);
});

test("the database refuses to publish a listing with no pin", async (t) => {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,name text,bucket_id text); alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`);
  const migrate = async (file: string) =>
    db.exec(
      await readFile(
        new URL(`../supabase/migrations/${file}`, import.meta.url),
        "utf8",
      ),
    );
  for (const file of [
    "001_homebridge.sql",
    "002_integrity.sql",
    "003_coordinates.sql",
    "004_booking_snapshot.sql",
    "005_notifications.sql",
  ])
    await migrate(file);
  const landlord = "10000000-0000-4000-8000-000000000001";
  await db.query("insert into auth.users values($1,$2,$3)", [
    landlord,
    "landlord@example.invalid",
    JSON.stringify({ full_name: "Dana Fictional", role: "landlord" }),
  ]);
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    landlord,
  ]);
  const insert = (lat: number | null, lng: number | null, status = "active") =>
    db.query(
      `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,status,latitude,longitude)
       values($1,$2,'A sufficiently detailed fictional listing description','Hamilton','9 Fictional Larkspur Lane',900,'Private room',1,1,current_date,$5,$3,$4) returning id`,
      [landlord, `Fictional listing ${lat ?? "with no pin"}`, lat, lng, status],
    );

  await t.test(
    "before 006 a pinless listing is published happily",
    async () => {
      const r = await insert(null, null);
      assert.equal((r.rows as { id: string }[]).length, 1);
    },
  );

  // The owner runs a migration, not a landlord.
  await db.exec("reset role;");
  await migrate("006_pin_required.sql");
  await db.exec("set role authenticated;");

  await t.test("the row that was already there survives the rule", async () => {
    const left = await db.query<{ n: number }>(
      "select count(*)::int as n from public.properties where latitude is null",
    );
    assert.equal(left.rows[0].n, 1, "nothing is deleted and nothing invented");
  });

  await t.test("a new pinless listing is refused", async () => {
    await assert.rejects(
      () => insert(null, null),
      /properties_active_needs_pin/,
    );
  });

  await t.test("a pinned listing is accepted", async () => {
    const r = await insert(43.2609, -79.9192);
    assert.equal((r.rows as { id: string }[]).length, 1);
  });

  await t.test("a pinless listing can still be taken down", async () => {
    await db.exec(
      "update public.properties set status='unavailable' where latitude is null",
    );
    await assert.rejects(
      () =>
        db.exec(
          "update public.properties set status='active' where latitude is null",
        ),
      /properties_active_needs_pin/,
      "and cannot come back without a pin",
    );
  });

  await t.test("the old listing joins the map once it is pinned", async () => {
    await db.exec(
      "update public.properties set latitude=43.2256, longitude=-79.8365, status='active' where latitude is null",
    );
    const rows = await db.query<{ latitude: number; longitude: number }>(
      "select latitude,longitude from public.properties where status='active'",
    );
    assert.equal(rows.rows.length, 2);
    assert.equal(rows.rows.every(hasMapPin), true, "the map draws both");
  });
  await db.close();
});

test("the server says which migration is missing when the columns are not there", async () => {
  const app = await readFile(
    new URL("../server/src/app.ts", import.meta.url),
    "utf8",
  );
  // PostgREST answers PGRST204 for a column the database does not have. Without
  // this branch the landlord is told to check entries they cannot fix.
  assert.match(app, /PGRST204/);
  assert.match(app, /003_coordinates\.sql/);
});
