// THE TWO ROUTES WITH THE BROWSE LIST'S SHAPE, MEASURED AND NOT MULTIPLIED.
//
// RN-EGRESS bounded GET /api/properties and named two siblings that carry the
// same `property_images(*)` embed, GET /api/saved and GET /api/listings. It did
// not drive either of them: its figures for both are the browse route's
// per-listing bytes multiplied by an invented row count, and it said so. This
// file drives them, against a real database built from all twenty migrations
// with fictional data, through the real Express routes with a real bearer
// token, and asserts on the bytes that came back.
//
// THE TWO ROUTES ARE NOT THE SAME CASE, which is the finding RN-EGRESS's
// arithmetic could not see, because arithmetic over a per-listing byte figure
// does not know who reads the rows.
//
//   GET /api/saved     one consumer renders a photograph, account-pages.tsx
//                      :1018 -> PropertyCard -> property_images[0]. Two more
//                      consumers read property_id and nothing else.
//                      -> bounded here to one ordered row of two columns.
//
//   GET /api/listings  TWO consumers. landlord-pages.tsx:32 renders
//                      property_images[0] on a card. landlord-pages.tsx:140
//                      loads THE SAME ROUTE for the edit page and maps over
//                      EVERY row at :471, one <img> and one delete button per
//                      photograph. A per-listing limit of 1 would leave a
//                      landlord with 24 photographs able to see and remove
//                      exactly one of them.
//                      -> columns narrowed, ROWS NOT LIMITED, and part C below
//                         is the guard that keeps the next round from
//                         "finishing the job" by limiting them.
//
// It pins the fact and not the spelling: it never reads server/src/app.ts as
// text, and there is no assert.match against a source file anywhere in it.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Duplex } from "node:stream";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { createApp } from "../server/src/app";

const LANDLORD = "10000000-0000-4000-8000-000000000001";
const OTHER_LANDLORD = "10000000-0000-4000-8000-000000000002";
const STUDENT = "20000000-0000-4000-8000-000000000001";
const PROJECT_REF = "abcdefghijklmnopqrst";
// A landlord's dashboard and a student's shortlist are measured in tens of
// rows, not two hundred. These are the counts RN-EGRESS assumed; here they are
// really in the database.
const OWN_LISTINGS = 10;
const SAVED_ROOMS = 20;
// The number 017's trigger and 015's policy both enforce.
const IMAGES_PER_LISTING = 24;

const MIGRATIONS = [
  "001_homebridge", "002_integrity", "003_coordinates", "004_booking_snapshot",
  "005_owner_ads", "006_notifications", "007_pin_required", "008_contact_retention",
  "009_contact_window", "010_landlord_identity", "011_account_log", "012_safety_reports",
  "013_pseudonymise", "014_booking_messages", "015_one_rule_one_place", "016_bucket_ceilings",
  "017_image_ceiling_atomic", "018_photograph_before_row", "019_withdrawn_public",
  "020_photograph_sweep",
].map((n) => `${n}.sql`);

const DESCRIPTION = ("A fictional listing used only for measurement. " +
  "The room is on the second floor of a semi detached house a short walk from campus, with a desk, a wardrobe and a window facing the garden. " +
  "The kitchen is shared with three other students and the bathroom with one. " +
  "Laundry is in the basement and is free to use. " +
  "Parking is available on the driveway for one car. " +
  "The lease runs from September to August and the rent includes heat, water and internet. " +
  "Viewings are by appointment and can be booked through the calendar on this page. " +
  "No smoking and no pets. Quiet hours after eleven. ").padEnd(700, "x").slice(0, 700);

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
  for (const [id, name, role] of [
    [LANDLORD, "Fictional Landlord", "landlord"],
    [OTHER_LANDLORD, "Second Fictional Landlord", "landlord"],
    [STUDENT, "Fictional Student", "student"],
  ] as const) {
    await db.query(`insert into auth.users values($1,$2,$3)`, [
      id, `${role}-${id.slice(0, 8)}@example.invalid`,
      JSON.stringify({ full_name: name, role }),
    ]);
  }
  await db.exec("reset role");
  for (const [id, name, role] of [
    [LANDLORD, "Fictional Landlord", "landlord"],
    [OTHER_LANDLORD, "Second Fictional Landlord", "landlord"],
    [STUDENT, "Fictional Student", "student"],
  ] as const)
    await db.query(
      `insert into public.profiles(id,full_name,email,role) values($1,$2,$3,$4)
       on conflict (id) do nothing`,
      [id, name, `${role}-${id.slice(0, 8)}@example.invalid`, role]);

  const own: string[] = [];
  const others: string[] = [];
  const make = async (owner: string, i: number) => {
    const r = await db.query<{ id: string }>(
      `insert into public.properties(landlord_id,title,description,city,province,university,address,monthly_rent,room_type,bedrooms,bathrooms,amenities,available_from,latitude,longitude,status)
       values($1,$2,$3,'Hamilton','Ontario','McMaster University',$4,$5,'Private room',1,1.5,$6,current_date,43.2609,-79.9192,'active') returning id`,
      [owner, `Bright private room near campus, utilities included ${i}`, DESCRIPTION,
       `${100 + i} Fictional Street`, 700 + (i % 900), ["Furnished", "Laundry", "Internet"]]);
    return r.rows[0].id;
  };
  for (let i = 0; i < OWN_LISTINGS; i++) own.push(await make(LANDLORD, i));
  for (let i = 0; i < SAVED_ROOMS - OWN_LISTINGS; i++)
    others.push(await make(OTHER_LANDLORD, 100 + i));
  for (const id of [...own, ...others])
    for (let k = 0; k < IMAGES_PER_LISTING; k++) {
      const path = `${LANDLORD}/${id}/${1735516800000 + k}-kitchen-photograph-${k}.jpg`;
      await db.query(
        `insert into public.property_images(property_id,image_url,storage_path) values($1,$2,$3)`,
        [id, `https://${PROJECT_REF}.supabase.co/storage/v1/object/public/property-images/${path}`, path]);
    }
  for (const id of [...own, ...others])
    await db.query(
      `insert into public.saved_properties(student_id,property_id) values($1,$2)`,
      [STUDENT, id]);
  return { db, own, saved: [...own, ...others] };
}

// A PostgREST-shaped answering service over the same database, extended from
// RN-EGRESS's with the one thing /api/saved needs and the browse route did not:
// an embed reached through a foreign key that is not `property_id`, and an
// embed nested inside another one. It understands only what these routes send
// and throws on anything else.
type Row = Record<string, unknown>;
type Embed = { name: string; cols: string[]; order?: string; limit?: number; nested: Embed[] };

function parseSelect(select: string): { top: string[]; embeds: Embed[] } {
  const parts: string[] = [];
  let depth = 0, cur = "";
  for (const ch of select) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { parts.push(cur); cur = ""; continue; }
    cur += ch;
  }
  if (cur) parts.push(cur);
  const top: string[] = [];
  const embeds: Embed[] = [];
  for (const p of parts) {
    const m = /^([a-z_]+)\((.*)\)$/.exec(p.trim());
    if (m) {
      const inner = parseSelect(m[2]);
      embeds.push({ name: m[1], cols: inner.top, nested: inner.embeds });
    } else top.push(p.trim());
  }
  return { top, embeds };
}

// How each embed is reached. Written down rather than guessed, so an embed the
// product has not asked for before cannot be answered by accident.
const JOINS: Record<string, { parent: string; child: string }> = {
  "saved_properties.properties": { parent: "property_id", child: "id" },
  "properties.property_images": { parent: "id", child: "property_id" },
  "properties.ad_prices": { parent: "id", child: "property_id" },
  "properties.viewing_slots": { parent: "id", child: "property_id" },
};

function postgrest(db: PGlite) {
  const columnsOf = async (t: string) =>
    (await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position`,
      [t])).rows.map((r) => r.column_name);
  // PostgREST puts a filter value in the query string as text and lets
  // Postgres coerce it from the column's own type. PGlite instead types a
  // bound parameter from the column and then refuses the string, so the cast
  // has to be written out. The type is read from the database rather than
  // guessed, so a column whose type changes cannot quietly stop being filtered.
  const typeOf = async (t: string, c: string) =>
    (await db.query<{ udt_name: string }>(
      `select udt_name from information_schema.columns where table_schema='public' and table_name=$1 and column_name=$2`,
      [t, c])).rows[0]?.udt_name;
  const orderSqlOf = (o: string | undefined) =>
    o ? o.split(",").map((one) => {
      const [c, d] = one.split(".");
      return `"${c}" ${d === "desc" ? "desc" : "asc"}`;
    }).join(",") : "1";

  const fill = async (table: string, rows: Row[], embeds: Embed[], params: URLSearchParams, prefix: string) => {
    for (const e of embeds) {
      const key = `${table}.${e.name}`;
      const join = JOINS[key];
      if (!join) throw new Error(`stub does not know how to reach ${key}`);
      const path = prefix ? `${prefix}.${e.name}` : e.name;
      e.order = params.get(`${path}.order`) ?? undefined;
      const l = params.get(`${path}.limit`);
      e.limit = l ? Number(l) : undefined;
      const cols = e.cols.includes("*") ? await columnsOf(e.name) : e.cols;
      // The join column has to come back from SQL so a nested embed can be
      // reached through it, then be dropped again if the route did not ask for
      // it, which is what PostgREST does.
      const need = cols.includes(join.child) ? cols : [...cols, join.child];
      // FILTERS ON THE EMBED ITSELF, which PostgREST sends as `<path>.<column>`
      // and applies to the embedded rows only, never to the parent: a parent
      // with no matching child still comes back, carrying an empty array. The
      // stub has to honour them or an embed the route asked to be filtered
      // would be answered unfiltered, and a test asserting that a listing with
      // no live future time carries no row would pass for the wrong reason.
      const childWhere: string[] = [];
      // Slot 1 is the join value, rewritten per parent row below.
      const childArgs: unknown[] = [null];
      for (const [k, v] of params.entries()) {
        if (!k.startsWith(`${path}.`)) continue;
        const col = k.slice(path.length + 1);
        if (["order", "limit", "offset", "select"].includes(col)) continue;
        if (col.includes(".")) continue; // belongs to a deeper embed
        const m = /^(eq|gt|gte|lt|lte)\.(.*)$/.exec(v);
        if (!m) throw new Error(`stub does not understand embedded filter ${k}=${v}`);
        // A column may be filtered without being selected, which is what
        // `viewing_slots(id)` filtered on `removed` and `start_time` does.
        const udt = await typeOf(e.name, col);
        if (!udt) throw new Error(`stub cannot filter ${e.name} on ${col}: no such column`);
        childArgs.push(m[2]);
        const op = { eq: "=", gt: ">", gte: ">=", lt: "<", lte: "<=" }[m[1] as "eq"];
        childWhere.push(`"${col}" ${op} ($${childArgs.length}::text)::${udt}`);
      }
      for (const row of rows) {
        childArgs[0] = row[join.parent];
        const got = (await db.query<Row>(
          `select ${need.map((c) => `"${c}"`).join(",")} from public.${e.name}
           where "${join.child}" = $1::uuid ${childWhere.length ? `and ${childWhere.join(" and ")}` : ""}
           order by ${orderSqlOf(e.order)} ${e.limit ? `limit ${e.limit}` : ""}`,
          childArgs)).rows;
        await fill(e.name, got, e.nested, params, path);
        const shaped = got.map((g) => {
          if (need.length === cols.length) return g;
          const { [join.child]: _drop, ...rest } = g;
          return rest as Row;
        });
        // PostgREST answers a to-one embed as an object and a to-many as an
        // array. saved_properties -> properties is to-one through its foreign
        // key, and account-pages.tsx reads `s.properties` as one property.
        row[e.name] = join.child === "id" ? (shaped[0] ?? null) : shaped;
      }
    }
  };

  return async (table: string, params: URLSearchParams, wantsObject: boolean) => {
    const { top, embeds } = parseSelect(params.get("select") ?? "*");
    const cols = top.includes("*") ? await columnsOf(table) : top;
    const where: string[] = [];
    const args: unknown[] = [];
    for (const [k, v] of params.entries()) {
      if (["select", "order", "limit", "offset"].includes(k) || k.includes(".")) continue;
      const eq = /^eq\.(.*)$/.exec(v);
      if (!eq) throw new Error(`stub does not understand filter ${k}=${v}`);
      args.push(eq[1]);
      where.push(`"${k}" = $${args.length}${k.endsWith("id") ? "::uuid" : ""}`);
    }
    const limit = params.get("limit") ? `limit ${Number(params.get("limit"))}` : "";
    const rows = (await db.query<Row>(
      `select ${cols.map((c) => `"${c}"`).join(",")} from public.${table}
       ${where.length ? `where ${where.join(" and ")}` : ""} order by ${orderSqlOf(params.get("order") ?? undefined)} ${limit}`,
      args)).rows;
    await fill(table, rows, embeds, params, "");
    // PostgREST sends timestamps and dates as strings; PGlite hands back Date
    // objects, and a serialised Date is eight bytes longer than the date string
    // a real answer carries.
    const shaped = JSON.parse(JSON.stringify(rows, (_k, v) =>
      v instanceof Date ? v.toISOString() : v));
    return wantsObject ? (shaped[0] ?? null) : shaped;
  };
}

/** One header off a fetch call, however the caller spelled it. */
function header(init: RequestInit | undefined, input: RequestInfo | URL, name: string): string {
  const h = init?.headers;
  if (h instanceof Headers) return h.get(name) ?? "";
  if (Array.isArray(h)) return h.find(([k]) => k.toLowerCase() === name)?.[1] ?? "";
  if (h && typeof h === "object") {
    const hit = Object.entries(h).find(([k]) => k.toLowerCase() === name);
    if (hit) return String(hit[1]);
  }
  if (input instanceof Request) return input.headers.get(name) ?? "";
  return "";
}

// The real Express app, driven without listening on any port.
async function callRoute(app: unknown, path: string, token?: string) {
  const chunks: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(c, _e, cb) { chunks.push(Buffer.from(c as Buffer)); cb(); } });
  Object.assign(socket, { remoteAddress: "127.0.0.1", remoteFamily: "IPv4" });
  const req = new http.IncomingMessage(socket as never);
  req.method = "GET";
  req.url = path;
  req.headers = { host: "127.0.0.1", ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const res = new http.ServerResponse(req);
  res.assignSocket(socket as never);
  const finished = new Promise<void>((r) => res.on("finish", () => r()));
  (app as (q: unknown, s: unknown) => void)(req, res);
  req.push(null);
  await finished;
  const raw = Buffer.concat(chunks).toString("utf8");
  const split = raw.indexOf("\r\n\r\n");
  const body = raw.slice(split + 4);
  return {
    status: Number(/^HTTP\/1\.1 (\d+)/.exec(raw.slice(0, split))?.[1]),
    body,
    bytes: Buffer.byteLength(body, "utf8"),
  };
}

/** Bytes the embedded photograph rows cost, taken as a difference between the
 *  real response and the same rows with the embed emptied. No figure is
 *  written down in advance. */
function imageBytes(body: string, strip: (rows: unknown[]) => unknown[]) {
  const rows = JSON.parse(body) as unknown[];
  return Buffer.byteLength(body, "utf8") - Buffer.byteLength(JSON.stringify(strip(rows)), "utf8");
}

test("the saved list and the landlord's own listings, driven and measured", async (t) => {
  const { db, own, saved } = await database();
  const answer = postgrest(db);
  const asked: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    // GoTrue, answering the token the route was handed. The token IS the id of
    // a fictional person in this database and nothing is signed, because
    // nothing in these two routes verifies a signature: `auth` asks the auth
    // service who the bearer is and believes the answer.
    if (url.pathname.endsWith("/auth/v1/user")) {
      const bearer = header(init, input, "authorization").replace(/^Bearer /, "");
      const row = (await db.query<{ id: string; email: string }>(
        `select id,email from auth.users where id=$1::uuid`, [bearer])).rows[0];
      if (!row) return new Response(JSON.stringify({ message: "no such user" }), { status: 401 });
      return new Response(JSON.stringify({ ...row, aud: "authenticated", role: "authenticated" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    asked.push(decodeURIComponent(url.search));
    const table = url.pathname.replace("/rest/v1/", "");
    // `.single()` asks for it by header, and a header name is case
    // insensitive. Reading only `Accept` is how the first run of this file
    // answered a `.single()` with an array and got a 403 out of `role()`.
    const accept = header(init, input, "accept");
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
    const savedList = await callRoute(app, "/api/saved", STUDENT);
    const listings = await callRoute(app, "/api/listings", LANDLORD);
    assert.equal(savedList.status, 200, savedList.body.slice(0, 300));
    assert.equal(listings.status, 200, listings.body.slice(0, 300));

    const savedRows = JSON.parse(savedList.body) as {
      property_id: string;
      properties: { id: string; property_images: { id: string; image_url: string }[] } | null;
    }[];
    const listingRows = JSON.parse(listings.body) as {
      id: string; property_images: { id: string; image_url: string }[];
    }[];

    const savedImageBytes = imageBytes(savedList.body, (rows) =>
      (rows as typeof savedRows).map((r) => ({
        ...r, properties: r.properties ? { ...r.properties, property_images: [] } : null,
      })));
    const listingImageBytes = imageBytes(listings.body, (rows) =>
      (rows as typeof listingRows).map((r) => ({ ...r, property_images: [] })));

    console.error(
      `\n  GET /api/saved     ${savedList.bytes} bytes, ${savedRows.length} saved rooms, ` +
      `${savedRows.reduce((n, r) => n + (r.properties?.property_images.length ?? 0), 0)} image rows, ` +
      `${savedImageBytes} of them (${(100 * savedImageBytes / savedList.bytes).toFixed(2)} %), ` +
      `${Math.round(savedList.bytes / savedRows.length)} a room` +
      `\n  GET /api/listings  ${listings.bytes} bytes, ${listingRows.length} listings, ` +
      `${listingRows.reduce((n, r) => n + r.property_images.length, 0)} image rows, ` +
      `${listingImageBytes} of them (${(100 * listingImageBytes / listings.bytes).toFixed(2)} %), ` +
      `${Math.round(listings.bytes / listingRows.length)} a listing` +
      `\n  asked: ${asked.filter((q) => q.includes("property_images")).join("\n         ")}\n`,
    );

    await t.test("A. every saved room still has the photograph its card shows", () => {
      assert.equal(savedRows.length, SAVED_ROOMS);
      for (const row of savedRows)
        assert.ok(
          row.properties?.property_images[0]?.image_url?.startsWith("https://"),
          `saved room ${row.property_id} came back with no photograph for its card`,
        );
    });

    await t.test("A. and no saved card is sent a photograph it cannot display", () => {
      // account-pages.tsx:1018 hands each row to PropertyCard, which reads
      // property_images[0] and nothing else. The other two consumers of this
      // route, lib.tsx:76 and account-pages.tsx:289, read property_id alone.
      const most = Math.max(...savedRows.map((r) => r.properties?.property_images.length ?? 0));
      assert.equal(
        most, 1,
        `the saved list carries up to ${most} image rows a room; the card renders 1`,
      );
      assert.ok(
        savedImageBytes / savedList.bytes < 0.2,
        `image rows are ${(100 * savedImageBytes / savedList.bytes).toFixed(1)} per cent of a ${savedList.bytes} byte saved list; unbounded they measured 89.6`,
      );
      assert.ok(
        savedList.bytes < SAVED_ROOMS * 4000,
        `the saved list answered ${savedList.bytes} bytes for ${SAVED_ROOMS} rooms, ${Math.round(savedList.bytes / SAVED_ROOMS)} a room`,
      );
    });

    await t.test("B. the landlord's listings carry no column no reader of them reads", () => {
      // The edit page reads `i.id` and `i.image_url`. `storage_path` is what
      // the DELETE route looks up for itself, server side, from the image id;
      // no client reads it off a response, and shared/types.ts has it optional.
      for (const row of listingRows)
        for (const img of row.property_images) {
          assert.deepEqual(
            Object.keys(img).sort(), ["id", "image_url"],
            `a landlord's listing carried image columns its pages do not read: ${Object.keys(img).join(",")}`,
          );
          assert.ok(img.image_url.startsWith("https://"));
        }
    });

    await t.test("C. and it still carries EVERY photograph, because the edit page shows every one", () => {
      // THE GUARD THAT SAYS WHY THIS ROUTE IS NOT THE BROWSE ROUTE.
      // landlord-pages.tsx:140 loads GET /listings for PropertyForm and :471
      // maps over every property_images row: one <img> and one "Remove photo"
      // button each. Bound this embed to one row, as the browse list is
      // rightly bound, and a landlord with 24 photographs can see and remove
      // exactly one of them and has no other screen that lists them.
      assert.equal(listingRows.length, OWN_LISTINGS);
      for (const row of listingRows)
        assert.equal(
          row.property_images.length, IMAGES_PER_LISTING,
          `listing ${row.id} came back with ${row.property_images.length} photographs; its edit page lists and deletes all ${IMAGES_PER_LISTING}`,
        );
    });

    await t.test("D. the saved list asked the database for a bounded embed", () => {
      const q = asked.find((s) => s.includes("saved_properties") || s.includes("property_id,properties"))
        ?? asked.find((s) => s.includes("properties(")) ?? "";
      assert.match(q, /properties\.property_images\.limit=1(&|$)/, `the saved list asked: ${q}`);
    });

    await t.test("E. a landlord sees only his own listings, unchanged by any of this", () => {
      const mine = new Set(own);
      assert.equal(listingRows.length, mine.size);
      for (const row of listingRows) assert.ok(mine.has(row.id));
      assert.equal(saved.length, SAVED_ROOMS);
    });
  } finally {
    globalThis.fetch = realFetch;
    await db.close();
  }
});
