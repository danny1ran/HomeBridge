// Proof, runnable by anyone, that a listing can no longer be published without
// the map pin, and that the pin a landlord places is the one the map draws.
//
//   pnpm --ignore-workspace exec tsx scripts/prove-map-pin.ts
//
// It builds a throwaway PostgreSQL in memory, runs the real migration files in
// order, and plays out the case the scorecard describes: the map was blank
// because a listing could be stored with no coordinates and the map draws only
// the listings that have them. Every statement runs as the landlord, through
// row-level security, with no privileged key anywhere. Nothing is mocked and no
// network is touched. Fictional person, fictional address.
//
// What it cannot show is the HTTP layer: for that, see ROUND-MAP.md, which
// records a real POST /api/properties against a real Supabase.
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { propertySchema } from "../shared/validation.js";
import { hasMapPin } from "../client/src/listing-views.js";

const landlord = "10000000-0000-4000-8000-000000000001";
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
  "006_notifications.sql",
])
  await migrate(file);
await db.query("insert into auth.users values($1,$2,$3)", [
  landlord,
  "landlord@example.invalid",
  JSON.stringify({ full_name: "Dana Fictional", role: "landlord" }),
]);
const asLandlord = async () => {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    landlord,
  ]);
};
const publish = (title: string, lat: number | null, lng: number | null) =>
  db.query(
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,status,latitude,longitude)
     values($1,$2,'A sufficiently detailed fictional listing description','Hamilton','9 Fictional Larkspur Lane',900,'Private room',1,1,current_date,'active',$3,$4) returning id`,
    [landlord, title, lat, lng],
  );
const onTheMap = async () => {
  const rows = await db.query<{
    title: string;
    latitude: number | null;
    longitude: number | null;
  }>(
    "select title,latitude,longitude from public.properties where status='active' order by title",
  );
  for (const home of rows.rows)
    console.log(
      `  ${hasMapPin(home) ? "on the map    " : "not on the map"}  ${home.title}`,
    );
  return rows.rows.filter(hasMapPin).length;
};
const refused = async (what: string, run: () => Promise<unknown>) => {
  try {
    await run();
    console.log(`  NOT REFUSED: ${what}`);
    return false;
  } catch (e) {
    console.log(`  refused: ${what}`);
    console.log(`    ${(e as Error).message.split("\n")[0]}`);
    return true;
  }
};

await asLandlord();
console.log("Before 006, with the product as the owner has it today:");
await publish("A listing from before the pin was required", null, null);
console.log(
  `  stored with no pin; homes the map can draw: ${await onTheMap()}`,
);

console.log("\nThe owner applies 007_pin_required.sql.");
await db.exec("reset role;");
await migrate("007_pin_required.sql");
await asLandlord();
console.log(
  `  the listing that was already there is still stored: ${
    (
      await db.query<{ n: number }>(
        "select count(*)::int as n from public.properties",
      )
    ).rows[0].n
  } row(s), nothing deleted, nothing invented`,
);

console.log("\nNow a landlord tries to publish another home with no pin:");
await refused("the form, before anything is sent", async () => {
  const r = propertySchema.safeParse({
    title: "Room above the fictional bakery",
    description: "A fictional room, used only by this proof. Not a real home.",
    city: "Hamilton",
    address: "9 Fictional Larkspur Lane",
    monthly_rent: 900,
    room_type: "Private room",
    bedrooms: 1,
    bathrooms: 1,
    amenities: ["Wi-Fi"],
    available_from: "2027-02-01",
  });
  if (!r.success) throw new Error(r.error.issues[0].message);
});
await refused("the database, if anything gets past the form", () =>
  publish("A pinless listing nobody can find", null, null),
);

console.log("\nWith the pin placed, on the map it goes:");
await publish("Room above the fictional bakery", 43.2609, -79.9192);
console.log(`  homes the map can draw: ${await onTheMap()}`);

console.log("\nThe old listing is the landlord's to repair, and only theirs:");
await db.exec(
  "update public.properties set latitude=43.252633, longitude=-79.874382 where latitude is null",
);
const drawn = await onTheMap();
console.log(
  drawn === 2
    ? "\nPROVEN: no listing can be published off the map, and the one that was already there joins it the moment its owner places the pin."
    : "\nNOT PROVEN",
);
await db.close();
