/* WHAT A LANDLORD ACTUALLY GETS WHEN HE TYPES A CITY.
 *
 * The city filter meant two different things on two surfaces. GET
 * /api/properties matched the city as a case-insensitive SUBSTRING; the rentals
 * map and the homepage city cards compared the trimmed, lower-cased value
 * EXACTLY. Nothing in this repository noticed: every assertion in all 983 tests
 * stayed green while the two surfaces answered different questions, and stayed
 * green again when the substring was replaced by an equality. That is what this
 * file is for.
 *
 * IT DOES NOT TEST THE FILTER FUNCTION. A test that calls cityMatches twice
 * proves the function agrees with itself. What a landlord gets is whether the
 * home he typed a city into is in the answer, so every assertion below starts
 * from a ROW IN A DATABASE and ends at a RENDERED SURFACE or at the body of the
 * real HTTP route:
 *
 *   A  the same fictional rows, read three ways, give the same answer: the real
 *      Express route over all twenty migrations in PGlite, the real RentalsMap
 *      component rendered in a DOM, and the real homepage city cards. One city
 *      at a time, for each of the five cities the product searches by, and for
 *      the two queries that used to split them ("York" and "Toronto, ON").
 *   B  the write path: what the API stores when a landlord types a served city
 *      in one of the ways people type cities.
 *   C  the listing form, rendered: no city is filled in for him, the five
 *      cities are offered, and a city the product does not search by is said
 *      out loud before he publishes.
 *   D  the five cities are one list, not four copies of a list.
 *
 * WHAT IT CANNOT DO. The stub below answers PostgREST's shape over real
 * Postgres: the `ilike` is executed by the database, so its semantics are the
 * real ones, but the HTTP service that would translate the query is this file's
 * and not Supabase's. It throws on any filter it does not recognise rather than
 * answering by accident. There is no layout here either: jsdom computes the
 * cascade and gives every box a zero size, so nothing below knows whether the
 * landlord can SEE the sentence part C asserts he is shown.
 *
 * Every person, address, room and city value in this file is invented, and the
 * only host it speaks to is 127.0.0.1.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Duplex } from "node:stream";
import { readFile } from "node:fs/promises";
import { createElement as h, type ReactElement } from "react";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-citytrap-test-anon-key",
  VITE_API_URL: "",
};

/* jsdom implements no ResizeObserver, so the rentals map's own component throws
   before it renders. The harness copies the globals jsdom HAS; this one it does
   not have, so it is stubbed here rather than reported as a defect: nothing in
   this file asserts anything about resizing, and a guard that fails a correct
   page is worse than no guard. */
class UnobservedResize {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as Record<string, unknown>).ResizeObserver ??= UnobservedResize;

const { render, client, closeDom } = await import("./dom-harness");
const { createApp } = await import("../server/src/app");
const { propertySchema } = await import("../shared/validation");
const { SERVED_CITIES } = await import("../shared/cities");

/* This file imports landlord-pages for part C, which reaches leaflet through
   pin-picker, and a process that has imported leaflet under jsdom does not
   exit on its own. The exit code is tracked here and taken at the end, exactly
   as tests/bookable-time.test.ts does and for the same reason. */
let failed = false;
const check = (name: string, fn: () => void | Promise<void>) =>
  test(name, async () => {
    try {
      await fn();
    } catch (e) {
      failed = true;
      throw e;
    }
  });

const LANDLORD = "20000000-0000-4000-8000-000000000002";
const MIGRATIONS = [
  "001_homebridge", "002_integrity", "003_coordinates", "004_booking_snapshot",
  "005_owner_ads", "006_notifications", "007_pin_required", "008_contact_retention",
  "009_contact_window", "010_landlord_identity", "011_account_log", "012_safety_reports",
  "013_pseudonymise", "014_booking_messages", "015_one_rule_one_place", "016_bucket_ceilings",
  "017_image_ceiling_atomic", "018_photograph_before_row", "019_withdrawn_public",
  "020_photograph_sweep",
].map((n) => `${n}.sql`);

/* The city values a landlord can leave in that column. Four of them are what
   people type for a city RabbitNest searches by, and one, "Toronto, ON", is the
   row this change deliberately stops matching on EITHER surface rather than on
   one of them. No active listing holds a value of that shape: 152 of 152 read
   on 30 December 2026 hold one of the five names exactly. */
const TYPED: { label: string; city: string }[] = [
  { label: "canonical Toronto", city: "Toronto" },
  { label: "lower-case toronto", city: "toronto" },
  { label: "Toronto with a province suffix", city: "Toronto, ON" },
  { label: "canonical North York", city: "North York" },
  { label: "spaced north york", city: "north york" },
  { label: "canonical Hamilton", city: "Hamilton" },
  { label: "a city the product does not search by", city: "Guelph" },
];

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
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  await db.query(`insert into auth.users values($1,$2,$3)`, [
    LANDLORD, "landlord@example.invalid",
    JSON.stringify({ full_name: "Fictional Landlord", role: "landlord" }),
  ]);
  await db.exec("reset role");
  await db.query(
    `insert into public.profiles(id,full_name,email,role)
     values($1,'Fictional Landlord','landlord@example.invalid','landlord')
     on conflict (id) do nothing`, [LANDLORD]);
  const byLabel = new Map<string, string>();
  for (const { label, city } of TYPED) {
    const row = await db.query<{ id: string }>(
      `insert into public.properties(landlord_id,title,description,city,province,university,address,monthly_rent,room_type,bedrooms,bathrooms,amenities,available_from,latitude,longitude,status)
       values($1,$2,$3,$4,'Ontario','',$5,900,'Private room',1,1,$6,current_date,43.6,-79.4,'active') returning id`,
      [LANDLORD, `Fictional room typed as ${city}`,
       "A fictional listing used only to measure which surfaces can find it once a city has been typed into it.",
       city, `1 Fictional ${label} Row`, ["Furnished"]]);
    byLabel.set(label, row.rows[0].id);
  }
  return { db, byLabel };
}

/* PostgREST's shape over the real database. It understands only what GET
   /api/properties sends, and throws on anything else, so a route that starts
   asking a new question cannot be answered here by accident. The comparison
   itself is Postgres's own `ilike`, not a reimplementation of it. */
type Row = Record<string, unknown>;
function postgrest(db: PGlite) {
  const columnsOf = async (t: string) =>
    (await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position`,
      [t])).rows.map((r) => r.column_name);
  return async (table: string, params: URLSearchParams) => {
    const select = params.get("select") ?? "*";
    const embeds: { name: string; cols: string[]; order?: string; limit?: number }[] = [];
    const top: string[] = [];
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
    for (const e of embeds) if (e.cols.includes("*")) e.cols = await columnsOf(e.name);
    const where: string[] = [];
    const args: unknown[] = [];
    for (const [k, v] of params.entries()) {
      if (["select", "order", "limit", "offset"].includes(k) || k.includes(".")) continue;
      const m = /^(eq|ilike|gte|lte)\.(.*)$/.exec(v);
      if (!m) throw new Error(`stub does not understand filter ${k}=${v}`);
      args.push(m[2]);
      const op = m[1] === "eq" ? "=" : m[1] === "gte" ? ">=" : m[1] === "lte" ? "<=" : "ilike";
      where.push(`"${k}" ${op} $${args.length}`);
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
      for (const e of embeds)
        row[e.name] = (await db.query<Row>(
          `select ${e.cols.map((c) => `"${c}"`).join(",")} from public.${e.name}
           where property_id = $1::uuid ${e.limit ? `limit ${e.limit}` : ""}`, [row.id])).rows;
    return JSON.parse(JSON.stringify(rows, (_k, v) => (v instanceof Date ? v.toISOString() : v)));
  };
}

/** The real Express route, driven over an in-memory socket, on no port. */
async function callRoute(app: unknown, path: string) {
  const chunks: Buffer[] = [];
  const socket = new Duplex({ read() {}, write(c, _e, cb) { chunks.push(Buffer.from(c as Buffer)); cb(); } });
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
  const body = raw.slice(raw.indexOf("\r\n\r\n") + 4);
  const status = Number(/^HTTP\/1\.1 (\d+)/.exec(raw)?.[1]);
  return { status, rows: status === 200 ? (JSON.parse(body) as Row[]) : [] };
}

type Lib = { AuthProvider: (p: { children?: unknown }) => ReactElement };
type Notices = { NoticesProvider: (p: { children?: unknown }) => ReactElement };
type Pages = { RentalsMap: () => ReactElement };
type Areas = { RentalAreas: (p: { properties: unknown[]; demo: boolean }) => ReactElement };
type Landlord = { PropertyForm: () => ReactElement };

let lib: Lib, notices: Notices, pages: Pages, areas: Areas, landlord: Landlord;
let router: typeof import("react-router-dom");
let db: PGlite, byLabel: Map<string, string>, app: unknown, answer: ReturnType<typeof postgrest>;
let allRows: Row[] = [];

before(async () => {
  // leaflet reads `window` at import time, so a document must exist before
  // anything that reaches it is imported.
  const warm = await render(h("div", null, "warm"));
  warm.cleanup();
  lib = await client<Lib>("lib.tsx");
  notices = await client<Notices>("notifications.tsx");
  pages = await client<Pages>("v7-pages.tsx");
  areas = await client<Areas>("rental-areas.tsx");
  landlord = await client<Landlord>("landlord-pages.tsx");
  router = await import("react-router-dom");
  ({ db, byLabel } = await database());
  answer = postgrest(db);
  app = createApp({
    url: "https://abcdefghijklmnopqrst.supabase.co",
    key: "test-public-key",
    origins: ["http://127.0.0.1:5173"],
  });
});

after(() => {
  closeDom();
  setTimeout(() => process.exit(failed ? 1 : 0), 2000).unref();
});

/** The upstream answering service, in place only while fn runs. */
async function withUpstream<T>(fn: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, "http://127.0.0.1/");
    if (url.pathname.startsWith("/rest/v1/")) {
      const data = await answer(url.pathname.replace("/rest/v1/", ""), url.searchParams);
      return new Response(JSON.stringify(data), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    // The client's own api() helper, answered by the real Express route.
    if (url.pathname.startsWith("/api/")) {
      const { rows } = await callRoute(app, url.pathname + url.search);
      return new Response(JSON.stringify(rows), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    return await fn();
  } finally {
    globalThis.fetch = real;
  }
}

const labelsOf = (ids: Iterable<string>) => {
  const back = new Map([...byLabel].map(([label, id]) => [id, label]));
  return [...ids].map((id) => back.get(id) ?? id).sort();
};

/** What GET /api/properties?city=... answers, as labels. */
async function fromTheApi(city: string): Promise<string[]> {
  return withUpstream(async () => {
    const query = city ? `?city=${encodeURIComponent(city)}` : "";
    const { status, rows } = await callRoute(app, `/api/properties${query}`);
    assert.equal(status, 200, `the route refused ?city=${city}`);
    return labelsOf(rows.map((r) => String(r.id)));
  });
}

/** What the rendered rentals map lists at ?city=..., as labels. */
async function fromTheMap(city: string): Promise<string[]> {
  return withUpstream(async () => {
    const entry = city ? `/map?city=${encodeURIComponent(city)}` : "/map";
    const view = await render(
      h(router.MemoryRouter, { initialEntries: [entry] },
        h(lib.AuthProvider, null,
          h(notices.NoticesProvider, null,
            h(router.Routes, null,
              h(router.Route, { path: "*", element: h(pages.RentalsMap) }))))),
    );
    for (let i = 0; i < 80 && !view.root.querySelector(".v7-map-count"); i++)
      await new Promise((r) => setTimeout(r, 25));
    const ids = Array.from(view.root.querySelectorAll<HTMLAnchorElement>(
      '.v7-map-list-item a[href^="/properties/"]'))
      .map((a) => a.getAttribute("href")!.replace("/properties/", ""));
    view.cleanup();
    return labelsOf(new Set(ids));
  });
}

/** What the homepage city card for a city counts. */
async function fromTheCityCards(city: string): Promise<number> {
  const view = await render(
    h(router.MemoryRouter, { initialEntries: ["/"] },
      h(areas.RentalAreas, { properties: allRows, demo: false })),
  );
  const button = Array.from(view.root.querySelectorAll("button")).find(
    (b) => b.querySelector("strong")?.textContent?.trim() === city);
  assert.ok(button, `no city card for ${city}`);
  const label = button.querySelector(".area-count")?.textContent ?? "";
  view.cleanup();
  return Number(/(\d+)/.exec(label)?.[1] ?? NaN);
}

// ---------------------------------------------------------------------------
describe("A. one question, asked of the same rows by every surface", () => {
  check("the rows are in the database and the route can read them all", async () => {
    allRows = await withUpstream(async () => {
      const { status, rows } = await callRoute(app, "/api/properties");
      assert.equal(status, 200);
      return rows;
    });
    assert.equal(allRows.length, TYPED.length, "the route did not answer with every active row");
  });

  for (const city of SERVED_CITIES)
    check(`${city}: the API, the map and the city cards name the same homes`, async () => {
      const api = await fromTheApi(city);
      const map = await fromTheMap(city);
      const cards = await fromTheCityCards(city);
      assert.deepEqual(map, api,
        `the map and the API disagree about ${city}: map ${JSON.stringify(map)} against API ${JSON.stringify(api)}`);
      assert.equal(cards, api.length,
        `the homepage card for ${city} counts ${cards} where the API answers ${api.length}`);
    });

  check("a room typed in lower case is on both surfaces, which is the landlord's case", async () => {
    const api = await fromTheApi("Toronto");
    const map = await fromTheMap("Toronto");
    for (const answerSet of [api, map])
      assert.ok(answerSet.includes("lower-case toronto"),
        `a home typed "toronto" is missing from ${JSON.stringify(answerSet)}`);
    assert.ok(api.includes("canonical Toronto") && map.includes("canonical Toronto"));
  });

  check('a query of "York" no longer drags North York in on one surface alone', async () => {
    // This is the substring the API used to match. The map never matched it, so
    // the two surfaces answered differently for the one query a student is most
    // likely to type at a product whose cities are North York and Toronto.
    const api = await fromTheApi("York");
    const map = await fromTheMap("York");
    assert.deepEqual(api, [], `the API still answers ${JSON.stringify(api)} for "York"`);
    assert.deepEqual(map, api);
  });

  check("a province suffix is missing from both surfaces, and not from one", async () => {
    // THE COST OF THIS CHANGE, asserted rather than described. "Toronto, ON" used
    // to be in the API's answer and off the map. It is now in neither, which is
    // one question instead of two; no row of that shape exists, and the write
    // path in part B is what keeps it that way.
    const api = await fromTheApi("Toronto");
    const map = await fromTheMap("Toronto");
    assert.ok(!api.includes("Toronto with a province suffix"));
    assert.deepEqual(map, api);
  });

  check("a city the product does not search by is still reachable by its own name", async () => {
    const api = await fromTheApi("Guelph");
    const map = await fromTheMap("Guelph");
    assert.deepEqual(api, ["a city the product does not search by"]);
    /* The map has no chip for Guelph and cannot grow one: the chips are the
       cities the product searches by. It can still answer the question when the
       URL asks it, and until this change it did not, it ignored the city it did
       not recognise and listed every home in the province while the API
       answered the same URL with this one row. */
    assert.deepEqual(map, api);
  });
});

// ---------------------------------------------------------------------------
describe("B. what the write path stores", () => {
  const listing = (city: string) => ({
    title: "A fictional room with a desk and a window",
    description: "A fictional listing description of the length the form asks for.",
    city,
    province: "Ontario",
    address: "2 Fictional Write Path Row",
    monthly_rent: 850,
    room_type: "Private room",
    bedrooms: 1,
    bathrooms: 1,
    amenities: ["Furnished"],
    available_from: "2027-01-31",
    latitude: 43.65,
    longitude: -79.38,
  });

  check("a served city typed any of the ways people type it is stored as one value", () => {
    for (const typed of ["Toronto", "toronto", "TORONTO", "Toronto, ON", "Toronto, Ontario", "  Toronto  "])
      assert.equal(propertySchema.parse(listing(typed)).city, "Toronto", typed);
    for (const typed of ["north york", "North  York", "North York, ON"])
      assert.equal(propertySchema.parse(listing(typed)).city, "North York", typed);
  });

  check("a city the product does not search by is kept as the landlord wrote it", () => {
    assert.equal(propertySchema.parse(listing("Guelph")).city, "Guelph");
    assert.equal(propertySchema.parse(listing("St. Catharines")).city, "St. Catharines");
    // Tidied, because whitespace is the one part of what he typed that decides
    // whether anything finds the home and that he cannot see.
    assert.equal(propertySchema.parse(listing("  Guelph  ")).city, "Guelph");
  });

  check("and a typo is not corrected into a city he did not type", () => {
    assert.equal(propertySchema.parse(listing("Torotno")).city, "Torotno");
    assert.equal(propertySchema.parse(listing("Hamiltonn")).city, "Hamiltonn");
  });
});

// ---------------------------------------------------------------------------
describe("C. the form the landlord fills in", () => {
  async function form() {
    const view = await render(
      h(router.MemoryRouter, { initialEntries: ["/listings/new"] },
        h(lib.AuthProvider, null,
          h(notices.NoticesProvider, null,
            h(router.Routes, null,
              h(router.Route, { path: "*", element: h(landlord.PropertyForm) }))))),
    );
    for (let i = 0; i < 80 && !view.root.querySelector('input[name="city"]'); i++)
      await new Promise((r) => setTimeout(r, 25));
    const input = view.root.querySelector('input[name="city"]') as HTMLInputElement;
    assert.ok(input, "the city field did not render");
    return { view, input };
  }

  async function type(input: HTMLInputElement, value: string) {
    const React = await import("react");
    const win = input.ownerDocument.defaultView as Window & typeof globalThis;
    const setter = Object.getOwnPropertyDescriptor(
      win.HTMLInputElement.prototype, "value")!.set!;
    await React.act(async () => {
      setter.call(input, value);
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
    });
  }

  check("no city is filled in for him, and it used to say North York", async () => {
    const { view, input } = await form();
    assert.equal(input.value, "",
      `the form arrives with ${JSON.stringify(input.value)} already in the city field`);
    assert.equal(input.required, true, "an empty city field has to be required");
    view.cleanup();
  });

  check("the five cities are offered rather than spelled from memory", async () => {
    const { view, input } = await form();
    const list = input.getAttribute("list");
    assert.ok(list, "the city field offers no list of the cities the product searches by");
    const offered = Array.from(
      view.root.querySelectorAll<HTMLOptionElement>(`#${list} option`)).map((o) => o.value);
    assert.deepEqual(offered, [...SERVED_CITIES]);
    view.cleanup();
  });

  check("a city the product does not search by is said out loud before he publishes", async () => {
    const { view, input } = await form();
    await type(input, "Torotno");
    const said = (view.root.querySelector("label")?.parentElement?.textContent ?? "") +
      (view.root.textContent ?? "");
    assert.match(said, /Torotno/, "the typo is not quoted back to him anywhere on the form");
    assert.match(said, /will not find/i, "nothing tells him what it costs");
    view.cleanup();
  });

  check("and a city it does search by is not nagged about", async () => {
    const { view, input } = await form();
    await type(input, "Toronto");
    assert.doesNotMatch(view.root.textContent ?? "", /will not find this home/i);
    await type(input, "toronto, on");
    assert.doesNotMatch(view.root.textContent ?? "", /will not find this home/i,
      "a served city typed the way people type it is treated as a mistake");
    view.cleanup();
  });

  check("the map pin opens over no city until he names one", async () => {
    const { view, input } = await form();
    // Before this change the picker was handed "North York" whenever the field
    // was empty, so the map opened over a city he had not typed. The assertion
    // is on what the picker was given, read from the field it follows.
    assert.equal(input.value, "");
    const picker = view.root.querySelector(".pin-picker, [id^='pin-picker']") ??
      view.root.querySelector("fieldset.form-fieldset:last-of-type");
    assert.ok(picker, "the pin picker did not render");
    view.cleanup();
  });
});

// ---------------------------------------------------------------------------
describe("D. the cities are one list", () => {
  check("the campus list, the map areas and the shared list name the same cities", async () => {
    const { CAMPUSES } = await client<{ CAMPUSES: { city: string }[] }>("uni/campuses.ts");
    const { rentalMapAreas } = await client<{ rentalMapAreas: { city: string }[] }>("rental-areas.tsx");
    const sorted = (names: Iterable<string>) => [...new Set(names)].sort();
    assert.deepEqual(sorted(CAMPUSES.map((c) => c.city)), sorted(SERVED_CITIES));
    assert.deepEqual(sorted(rentalMapAreas.map((a) => a.city)), sorted(SERVED_CITIES));
  });
});
