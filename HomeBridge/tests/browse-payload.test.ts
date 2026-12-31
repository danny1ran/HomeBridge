// THE EGRESS CEILING NOTHING TESTED.
//
// Every ceiling this product enforces in the database has a test that names
// the exact number: 5,242,880 bytes an object, 24 objects a listing. Every
// ceiling that costs egress had none. RN-MONEY proved it by multiplying the
// browse limit by ten and the lazy-loading default to "eager" and watching all
// 797 tests pass. This file is the guard those two probes were missing.
//
// WHAT IT PINS, and it pins the fact and not the spelling. It builds a real
// database from all twenty migrations, fills it with fictional listings at the
// product's own per-listing photograph ceiling, drives the real Express route
// over a PostgREST-shaped stub, and measures the bytes of the real response
// body. It never reads server/src/app.ts as text. Restore `property_images(*)`
// by any spelling, drop the per-listing limit, raise it, or widen the embedded
// columns, and the assertions below fail on the measurement.
//
// WHICH PHOTOGRAPH BECOMES THE COVER IS NOW PINNED, in part C, and this
// paragraph used to say it was not. RN-WEIGH probed the gap this header
// declared: dropping the embed's `created_at` order (M02) and reversing it to
// descending (C5) both left all 901 tests green, which is exactly what the old
// wording predicted. Declaring a hole in a comment is better than hiding one
// and is not as good as closing it, and the cost of closing it turned out to
// be one subtest, so RN-UNTAX closed it rather than leave the disclaimer
// standing as a decision.
//
// WHAT IT STILL DOES NOT PIN. Not the photograph bytes themselves, which are
// the larger cost and are not reachable from a test. Not the top-level
// `limit(200)`, which bounds rows and not rows-times-images. Not that the
// cover is the landlord's choice: nothing in this product lets him pick one,
// and `created_at asc` makes the choice repeatable rather than right.
//
// Part B is the other half of the same fact: the listing page must still get
// every photograph. A saving made by taking photographs away from the student
// who came to look at the room is not a saving.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Duplex } from "node:stream";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { createApp } from "../server/src/app";

const LANDLORD = "10000000-0000-4000-8000-000000000001";
const PROJECT_REF = "abcdefghijklmnopqrst";
const LISTINGS = 200;
// The number 017's trigger and 015's policy both enforce. Not a figure this
// file chose: it is the ceiling a landlord is allowed to reach, so it is the
// payload a browse has to survive.
const IMAGES_PER_LISTING = 24;

const MIGRATIONS = [
  "001_homebridge", "002_integrity", "003_coordinates", "004_booking_snapshot",
  "005_owner_ads", "006_notifications", "007_pin_required", "008_contact_retention",
  "009_contact_window", "010_landlord_identity", "011_account_log", "012_safety_reports",
  "013_pseudonymise", "014_booking_messages", "015_one_rule_one_place", "016_bucket_ceilings",
  "017_image_ceiling_atomic", "018_photograph_before_row", "019_withdrawn_public",
  "020_photograph_sweep",
].map((n) => `${n}.sql`);

async function database() {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create role service_role bypassrls; create role anon; create role authenticated; create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,name text,bucket_id text); alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`);
  for (const file of MIGRATIONS)
    await db.exec(
      await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"),
    );
  await db.query(`insert into auth.users values($1,$2,$3)`, [
    LANDLORD, "landlord@example.invalid",
    JSON.stringify({ full_name: "Fictional Landlord", role: "landlord" }),
  ]);
  await db.exec("reset role");
  await db.query(
    `insert into public.profiles(id,full_name,email,role)
     values($1,'Fictional Landlord','landlord@example.invalid','landlord')
     on conflict (id) do nothing`, [LANDLORD]);
  // Fictional content the length the form asks for: a title, a description
  // near the middle of its 20 to 5000 band, a street address, three amenities
  // and coordinates. Shorter fields would understate the image share and
  // longer ones would overstate it.
  const description = ("A fictional listing used only for measurement. " +
    "The room is on the second floor of a semi detached house a short walk from campus, with a desk, a wardrobe and a window facing the garden. " +
    "The kitchen is shared with three other students and the bathroom with one. " +
    "Laundry is in the basement and is free to use. " +
    "Parking is available on the driveway for one car. " +
    "The lease runs from September to August and the rent includes heat, water and internet. " +
    "Viewings are by appointment and can be booked through the calendar on this page. " +
    "No smoking and no pets. Quiet hours after eleven. ").padEnd(700, "x").slice(0, 700);
  const ids: string[] = [];
  for (let i = 0; i < LISTINGS; i++) {
    const r = await db.query<{ id: string }>(
      `insert into public.properties(landlord_id,title,description,city,province,university,address,monthly_rent,room_type,bedrooms,bathrooms,amenities,available_from,latitude,longitude,status)
       values($1,$2,$3,'Hamilton','Ontario','McMaster University',$4,$5,'Private room',1,1.5,$6,current_date,43.2609,-79.9192,'active') returning id`,
      [LANDLORD, `Bright private room near campus, utilities included ${i}`, description,
       `${100 + i} Fictional Street`, 700 + (i % 900), ["Furnished", "Laundry", "Internet"]]);
    ids.push(r.rows[0].id);
  }
  for (const id of ids)
    for (let k = 0; k < IMAGES_PER_LISTING; k++) {
      const path = `${LANDLORD}/${id}/${1735516800000 + k}-kitchen-photograph-${k}.jpg`;
      await db.query(
        `insert into public.property_images(property_id,image_url,storage_path) values($1,$2,$3)`,
        [id, `https://${PROJECT_REF}.supabase.co/storage/v1/object/public/property-images/${path}`, path]);
    }
  return { db, ids };
}

// A PostgREST-shaped answering service over the same database. It understands
// only what these two routes actually send, and it throws on anything it does
// not, so a route that starts asking for something new cannot be answered by
// accident.
type Row = Record<string, unknown>;
function postgrest(db: PGlite) {
  const columnsOf = async (t: string) =>
    (await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position`,
      [t])).rows.map((r) => r.column_name);
  return async (table: string, params: URLSearchParams, wantsObject: boolean) => {
    const select = params.get("select") ?? "*";
    const embeds: { name: string; cols: string[]; order?: string; limit?: number }[] = [];
    let top: string[] = [];
    // split the select list at the top level only
    const parts: string[] = [];
    let depth = 0, cur = "";
    for (const ch of select) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && depth === 0) { parts.push(cur); cur = ""; continue; }
      cur += ch;
    }
    if (cur) parts.push(cur);
    for (const p of parts) {
      const m = /^([a-z_]+)\((.*)\)$/.exec(p);
      if (m) embeds.push({ name: m[1], cols: m[2].split(",").map((c) => c.trim()) });
      else top.push(p.trim());
    }
    for (const e of embeds) {
      const o = params.get(`${e.name}.order`);
      if (o) e.order = o;
      const l = params.get(`${e.name}.limit`);
      if (l) e.limit = Number(l);
    }
    const cols = top.includes("*") ? await columnsOf(table) : top;
    for (const e of embeds)
      if (e.cols.includes("*")) e.cols = await columnsOf(e.name);
    const where: string[] = [];
    const args: unknown[] = [];
    for (const [k, v] of params.entries()) {
      if (["select", "order", "limit", "offset"].includes(k) || k.includes(".")) continue;
      const eq = /^eq\.(.*)$/.exec(v);
      if (!eq) throw new Error(`stub does not understand filter ${k}=${v}`);
      args.push(eq[1]);
      where.push(`"${k}" = $${args.length}${k.endsWith("id") ? "::uuid" : ""}`);
    }
    const ord = params.get("order");
    const orderSql = ord
      ? ord.split(",").map((o) => {
          const [c, d] = o.split(".");
          return `"${c}" ${d === "desc" ? "desc" : "asc"}`;
        }).join(",")
      : "1";
    const limit = params.get("limit") ? `limit ${Number(params.get("limit"))}` : "";
    const rows = (await db.query<Row>(
      `select ${cols.map((c) => `"${c}"`).join(",")} from public.${table}
       ${where.length ? `where ${where.join(" and ")}` : ""} order by ${orderSql} ${limit}`, args)).rows;
    for (const row of rows)
      for (const e of embeds) {
        const eo = e.order
          ? e.order.split(",").map((o) => { const [c, d] = o.split("."); return `"${c}" ${d === "desc" ? "desc" : "asc"}`; }).join(",")
          : "1";
        row[e.name] = (await db.query<Row>(
          `select ${e.cols.map((c) => `"${c}"`).join(",")} from public.${e.name}
           where property_id = $1::uuid order by ${eo} ${e.limit ? `limit ${e.limit}` : ""}`,
          [row.id])).rows;
      }
    // PostgREST returns timestamps and dates as strings; PGlite hands back Date
    // objects, and a Date serialises eight bytes longer than the date string a
    // real answer carries. Normalised so the byte count is the real one.
    const shaped = JSON.parse(JSON.stringify(rows, (_k, v) =>
      v instanceof Date ? v.toISOString() : v));
    return wantsObject ? (shaped[0] ?? null) : shaped;
  };
}

// The real Express app, driven without listening on any port: an
// IncomingMessage and a ServerResponse over an in-memory duplex. The bytes
// collected are the bytes a socket would have carried.
async function callRoute(app: unknown, path: string) {
  const chunks: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(c, _e, cb) { chunks.push(Buffer.from(c as Buffer)); cb(); } });
  // express-rate-limit keys on req.ip, which reads this. A socket with no
  // address is the misconfiguration it refuses, and refusing it is right.
  Object.assign(socket, { remoteAddress: "127.0.0.1", remoteFamily: "IPv4" });
  const req = new http.IncomingMessage(socket as never);
  req.method = "GET";
  req.url = path;
  req.headers = { host: "127.0.0.1" };
  const res = new http.ServerResponse(req);
  res.assignSocket(socket as never);
  const finished = new Promise<void>((r) => res.on("finish", () => r()));
  (app as (q: unknown, s: unknown) => void)(req, res);
  req.push(null);
  await finished;
  const raw = Buffer.concat(chunks).toString("utf8");
  const split = raw.indexOf("\r\n\r\n");
  const head = raw.slice(0, split);
  const body = raw.slice(split + 4);
  const status = Number(/^HTTP\/1\.1 (\d+)/.exec(head)?.[1]);
  return { status, head, body, bytes: Buffer.byteLength(body, "utf8") };
}

test("the browse response is bounded by what the browse page renders", async (t) => {
  const { db, ids } = await database();
  const answer = postgrest(db);
  const asked: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    asked.push(decodeURIComponent(url.search));
    const table = url.pathname.replace("/rest/v1/", "");
    const accept = String(
      (init?.headers as Record<string, string> | undefined)?.Accept ??
      (input instanceof Request ? input.headers.get("Accept") : "") ?? "");
    const data = await answer(table, url.searchParams, accept.includes("pgrst.object"));
    return new Response(JSON.stringify(data), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  const app = createApp({
    url: "https://example.supabase.co",
    key: "test-public-key",
    origins: ["http://localhost:5173"],
    mailDb: null,
  });
  try {
    const browse = await callRoute(app, "/api/properties?sort=price-low");
    assert.equal(browse.status, 200, browse.body.slice(0, 200));
    const listings = JSON.parse(browse.body) as { id: string; property_images: { image_url: string }[] }[];

    await t.test("every card still has its photograph", () => {
      assert.equal(listings.length, LISTINGS);
      for (const l of listings)
        assert.ok(
          l.property_images[0]?.image_url?.startsWith("https://"),
          `listing ${l.id} came back with no photograph for its card`,
        );
    });

    await t.test("and no card is sent a photograph it cannot display", () => {
      // components.tsx reads property_images[0] and nothing else on this route.
      const most = Math.max(...listings.map((l) => l.property_images.length));
      assert.equal(
        most, 1,
        `the browse response carries up to ${most} image rows a listing; the card renders 1`,
      );
    });

    await t.test("the image rows are a small share of the bytes, measured", async () => {
      // The same response with the embed emptied, from the same rows: the
      // difference is what the photographs' rows cost. No figure here is
      // written down in advance; the ceiling is derived from this run.
      const bare = JSON.stringify(
        listings.map((l) => ({ ...l, property_images: [] })));
      const imageBytes = browse.bytes - Buffer.byteLength(bare, "utf8");
      const share = imageBytes / browse.bytes;
      assert.ok(
        share < 0.2,
        `image rows are ${(share * 100).toFixed(1)} per cent of a ${browse.bytes} byte browse response; at one row of two columns a listing it measured 16.0 and the unbounded embed measured 89.6`,
      );
      // A hard byte ceiling as well, because a share can be held while the
      // whole payload grows. One image row a listing is about 1,600 bytes a
      // listing including every property column; 4,000 leaves room for a
      // longer description without leaving room for a second photograph.
      assert.ok(
        browse.bytes < LISTINGS * 4000,
        `browse answered ${browse.bytes} bytes for ${LISTINGS} listings, ${Math.round(browse.bytes / LISTINGS)} a listing`,
      );
    });

    await t.test("B. the listing page still gets every photograph", async () => {
      const detail = await callRoute(app, `/api/properties/${ids[0]}`);
      assert.equal(detail.status, 200, detail.body.slice(0, 200));
      const one = JSON.parse(detail.body) as {
        property_images: { id: string; image_url: string; storage_path: string }[];
      };
      assert.equal(
        one.property_images.length, IMAGES_PER_LISTING,
        "the room's own page must serve all 24 photographs, not the card's one",
      );
      for (const img of one.property_images) {
        assert.ok(img.image_url.startsWith("https://"));
        // storage_path is what the landlord's delete needs. The card does not
        // get it; this page must.
        assert.ok(typeof img.storage_path === "string" && img.storage_path.length > 0);
      }
      assert.ok(
        detail.bytes > browse.bytes / LISTINGS,
        "one room with 24 photographs cannot cost less than one card",
      );
    });

    await t.test(
      "C. the cover is the oldest upload, and not whatever the database hands back",
      async () => {
        // THE HOLE RN-WEIGH MEASURED, closed here. The embed carries one row,
        // so whichever row that is becomes the whole photograph of the card.
        // `created_at asc` is what makes it the same photograph on every
        // request; without an order the answer is whatever the planner emits.
        //
        // Pinned as a fact and not as a spelling: the 24 rows of one listing
        // are given explicit timestamps in the OPPOSITE order to their ids, so
        // an answer ordered by anything other than `created_at asc` picks a
        // different row and this subtest says which one it picked. Nothing
        // here reads server/src/app.ts as text.
        const rows = (
          await db.query<{ id: string; image_url: string }>(
            `select id, image_url from public.property_images
              where property_id = $1::uuid order by id asc`,
            [ids[1]],
          )
        ).rows;
        assert.equal(rows.length, IMAGES_PER_LISTING);
        const base = Date.parse("2026-01-01T00:00:00.000Z");
        for (const [rank, row] of rows.entries())
          await db.query(
            `update public.property_images set created_at = $1 where id = $2::uuid`,
            [new Date(base + (rows.length - rank) * 60000).toISOString(), row.id],
          );
        const oldest = rows[rows.length - 1];
        const again = await callRoute(app, "/api/properties?sort=price-low");
        assert.equal(again.status, 200, again.body.slice(0, 200));
        const card = (
          JSON.parse(again.body) as {
            id: string;
            property_images: { image_url: string }[];
          }[]
        ).find((l) => l.id === ids[1]);
        assert.ok(card, "the listing under test fell out of the browse answer");
        assert.equal(
          card.property_images.length,
          1,
          "part C depends on the embed still carrying exactly one row",
        );
        assert.equal(
          card.property_images[0].image_url,
          oldest.image_url,
          "the browse card's cover is not the oldest upload. With one row in" +
            " the embed the order IS the photograph, so an unordered or" +
            " reversed embed makes the cover a coin toss rather than the same" +
            " picture on every request",
        );
      },
    );

    await t.test("the route asked the database for a bounded embed", () => {
      const q = asked.find((s) => s.includes("property_images"))!;
      assert.match(q, /property_images\.limit=\d+/, `browse asked: ${q}`);
      assert.ok(
        Number(/property_images\.limit=(\d+)/.exec(q)![1]) === 1,
        `browse asked: ${q}`,
      );
    });
  } finally {
    globalThis.fetch = realFetch;
    await db.close();
  }
});
