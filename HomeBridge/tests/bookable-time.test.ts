// THE LISTING A STUDENT CAN OPEN AND CANNOT BOOK, AND THE OWNER WHO IS NEVER TOLD.
//
// A listing with no live viewing time in the future is a dead end: it is in the
// browse list, it opens, it reads well, and there is nothing to press, because
// book_viewing has no slot to take. The landlord's own card warns him when a
// map pin is missing and said nothing at all about this, which is the larger
// failure of the two: a listing with no pin is still findable in the list and
// still bookable, and a listing with no time cannot be booked by anybody who
// finds it by any route.
//
// WHAT THIS FILE PINS, in three parts, and it pins the fact and not the
// spelling. There is no assert.match against a source file anywhere in it.
//
//   A  hasBookableTime, the rule itself. Absent is "not asked" and must not
//      warn; present and empty is a dead end; present with a row is not.
//
//   B  THE ROUTE ASKS THE RIGHT QUESTION, driven through the real Express
//      route. The fake database here answers ON ITS ARGUMENTS: it reads the
//      embedded filters out of the query the route built and applies them to
//      its own rows. That is deliberate, because a fake that answers the same
//      rows to every question is how RN-MAIL's first battery passed two
//      mutations it should have failed. Four of this file's fixtures exist
//      only to catch that: a listing whose only time has PASSED, a listing
//      whose only future time is REMOVED, a listing with THREE future times,
//      and a listing with none. Drop `start_time` from the route and the past
//      one stops looking like a dead end. Drop `removed` and the removed one
//      does. Drop `limit` and the three come back as three. Drop the embed and
//      every assertion in part B fails at once.
//
//   C  THE CARD ACTUALLY SAYS SO, rendered. The real Listings component, in
//      the product's own providers, answering the real `api` helper over a
//      stubbed fetch. The warning must appear on the published dead end and on
//      no other card.
//
// A CORRECTION TO A HARNESS LIMIT THREE ROUNDS HAVE QUOTED. ROUND-SUPPLY.md
// recorded that "no tsx --test run that imports landlord-pages.tsx ever
// exits", and part C exists because that is not what happens. The import fails
// fast rather than hanging: landlord-pages reaches leaflet through pin-picker,
// and leaflet touches `window` at module scope, so the import throws
// ReferenceError in about 180 ms if no document exists yet. Render anything at
// all first and the import succeeds. That is the only reason part C could be
// written, and it is why the warm render below is not decoration.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Duplex } from "node:stream";
import { createElement as h, type ReactElement } from "react";

globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-told-test-anon-key",
  VITE_API_URL: "",
};

const { render, client, closeDom } = await import("./dom-harness");
const { hasBookableTime } = await import("../client/src/listing-views");
const { createApp } = await import("../server/src/app");

// WHY THIS FILE CLOSES ITSELF, said before anything else reads oddly.
//
// Part C imports landlord-pages, which reaches leaflet through pin-picker.
// Every assertion in this file runs and reports, and then the process will not
// exit: closing the jsdom window does not release whatever leaflet holds, and
// neither process.getActiveResourcesInfo() nor process._getActiveHandles()
// names a single extra handle, so there is nothing here to clear. Left alone
// the file would hang the whole suite after passing, which is worse than a
// failure because it looks like neither.
//
// So the exit code is tracked here rather than taken from the runner, and the
// file exits on it once the reporter has had its moment. The timer is unref'd,
// so a process that can exit on its own still does, and this costs nothing.
// Every test below goes through `check` for that reason and for no other.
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

const LANDLORD = "33333333-7777-4888-8999-000000000001";
const now = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();

// ---------------------------------------------------------------------------
// A. The rule.
// ---------------------------------------------------------------------------

describe("A. the rule a warning is drawn from", () => {
  check("a response that was never asked for viewing times does not warn", () => {
    // Every route but GET /api/listings answers without the embed. A card fed
    // one of those must stay silent rather than accuse a listing of being a
    // dead end on no evidence.
    assert.equal(hasBookableTime({}), true);
    assert.equal(hasBookableTime({ viewing_slots: undefined }), true);
  });
  check("an embed that came back empty is a dead end", () => {
    assert.equal(hasBookableTime({ viewing_slots: [] }), false);
  });
  check("one row is enough, and more than one is still enough", () => {
    assert.equal(hasBookableTime({ viewing_slots: [{ id: "a" }] }), true);
    assert.equal(
      hasBookableTime({ viewing_slots: [{ id: "a" }, { id: "b" }] }),
      true,
    );
  });
});

// ---------------------------------------------------------------------------
// B. The route, driven.
// ---------------------------------------------------------------------------

/** Fictional listings and their viewing times. Nothing here is a real person,
 *  a real address or a real room. */
const LISTINGS = [
  { id: "44444444-7777-4888-8999-00000000000a", title: "Live time", status: "active" },
  { id: "44444444-7777-4888-8999-00000000000b", title: "Only a past time", status: "active" },
  { id: "44444444-7777-4888-8999-00000000000c", title: "Only a removed time", status: "active" },
  { id: "44444444-7777-4888-8999-00000000000d", title: "No time at all", status: "active" },
  { id: "44444444-7777-4888-8999-00000000000e", title: "Three live times", status: "active" },
  { id: "44444444-7777-4888-8999-00000000000f", title: "Archived, no time", status: "archived" },
];
const SLOTS = [
  { id: "s1", property_id: LISTINGS[0].id, removed: false, start_time: iso(now + 86400000) },
  { id: "s2", property_id: LISTINGS[1].id, removed: false, start_time: iso(now - 86400000) },
  { id: "s3", property_id: LISTINGS[2].id, removed: true, start_time: iso(now + 86400000) },
  { id: "s5", property_id: LISTINGS[4].id, removed: false, start_time: iso(now + 86400000) },
  { id: "s6", property_id: LISTINGS[4].id, removed: false, start_time: iso(now + 172800000) },
  { id: "s7", property_id: LISTINGS[4].id, removed: false, start_time: iso(now + 259200000) },
  { id: "s8", property_id: LISTINGS[5].id, removed: false, start_time: iso(now - 86400000) },
];

/** A PostgREST-shaped answering service that answers the question it was
 *  asked. It reads the embedded filters off the query string and applies them;
 *  a filter it does not recognise is an error rather than something ignored,
 *  so a route that starts asking for something new cannot be answered by
 *  accident, and a route that STOPS asking changes the answer. */
function answerProperties(params: URLSearchParams) {
  const select = params.get("select") ?? "*";
  const wantsSlots = /(^|,)viewing_slots(!inner)?\(/.test(select);
  // `!inner` turns the embed into an inner join, which drops the parent rows
  // that have no matching child. The fake honours it because the whole point
  // of this route is that a listing with no bookable time still comes back:
  // a fake that ignored the spelling would answer every listing whatever the
  // route asked, and the probe that writes `viewing_slots!inner(id)` would
  // pass. It did pass, on the first run of this battery.
  const innerJoin = /(^|,)viewing_slots!inner\(/.test(select);
  const removed = params.get("viewing_slots.removed");
  const after = params.get("viewing_slots.start_time");
  const cap = params.get("viewing_slots.limit");
  for (const [k] of params.entries())
    if (
      k.startsWith("viewing_slots.") &&
      !["viewing_slots.removed", "viewing_slots.start_time", "viewing_slots.limit",
        "viewing_slots.order"].includes(k)
    )
      throw new Error(`the fake was asked for ${k} and does not know it`);
  return LISTINGS.map((p) => {
    const row: Record<string, unknown> = { ...p, landlord_id: LANDLORD, property_images: [] };
    if (!wantsSlots) return row;
    let mine = SLOTS.filter((s) => s.property_id === p.id);
    if (removed !== null) {
      const want = removed === "eq.true";
      mine = mine.filter((s) => s.removed === want);
    }
    if (after !== null) {
      const at = Date.parse(after.replace(/^gt\./, ""));
      assert.ok(Number.isFinite(at), "the route sent an unparseable start_time bound");
      mine = mine.filter((s) => Date.parse(s.start_time) > at);
    }
    if (cap !== null) mine = mine.slice(0, Number(cap));
    row.viewing_slots = mine.map((s) => ({ id: s.id }));
    return row;
  }).filter((row) => !innerJoin || ((row.viewing_slots as unknown[] | undefined)?.length ?? 0) > 0);
}

/** The product's own auth service and PostgREST, over one stub. The bearer IS
 *  the landlord's id, because nothing in this route verifies a signature: it
 *  asks who the bearer is and believes the answer. */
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

function stubFetch() {
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href);
    // `.single()` asks for one object by Accept header, and role() uses it. The
    // first run of this file answered it with an array and every request died
    // at "landlord account required."
    const one = header(init, input, "accept").includes("pgrst.object");
    if (url.pathname.endsWith("/auth/v1/user"))
      return new Response(
        JSON.stringify({ id: LANDLORD, email: "landlord@example.invalid", aud: "authenticated", role: "authenticated" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    if (url.pathname.endsWith("/rest/v1/profiles"))
      return new Response(JSON.stringify(one ? { id: LANDLORD, role: "landlord" } : [{ id: LANDLORD, role: "landlord" }]), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    if (url.pathname.endsWith("/rest/v1/properties")) {
      asked.push(decodeURIComponent(url.search));
      return new Response(JSON.stringify(answerProperties(url.searchParams)), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`the fake was asked for ${url.pathname} and does not serve it`);
  }) as typeof fetch;
  return { asked, restore: () => { globalThis.fetch = real; } };
}

/** Drive the real Express app without a socket of its own. The suite already
 *  does it this way and it is not an optimisation here: `globalThis.fetch` is
 *  the thing being stubbed, so a request made over the network would be
 *  answered by the stub instead of by the route. That is exactly what the
 *  first run of this file did, and both assertions in part B passed against an
 *  empty answer the route never produced. */
async function callListings(app: unknown) {
  const chunks: Buffer[] = [];
  const socket = new Duplex({
    read() {},
    write(c, _e, cb) { chunks.push(Buffer.from(c as Buffer)); cb(); },
  });
  Object.assign(socket, { remoteAddress: "127.0.0.1", remoteFamily: "IPv4" });
  const req = new http.IncomingMessage(socket as never);
  req.method = "GET";
  req.url = "/api/listings";
  req.headers = { host: "127.0.0.1", authorization: `Bearer ${LANDLORD}` };
  const res = new http.ServerResponse(req);
  res.assignSocket(socket as never);
  const finished = new Promise<void>((r) => res.on("finish", () => r()));
  (app as (q: unknown, s: unknown) => void)(req, res);
  req.push(null);
  await finished;
  const raw = Buffer.concat(chunks).toString("utf8");
  const split = raw.indexOf("\r\n\r\n");
  return {
    status: Number(/^HTTP\/1\.1 (\d+)/.exec(raw.slice(0, split))?.[1]),
    body: raw.slice(split + 4),
  };
}

describe("B. the question GET /api/listings asks the database", () => {
  check("every dead end comes back, and only the dead ends carry no time", async () => {
    const stub = stubFetch();
    try {
      const app = createApp({
        url: "https://example.supabase.co",
        key: "test-public-key",
        origins: ["http://127.0.0.1:4347"],
        mailDb: null,
      });
      const { status, body } = await callListings(app);
      assert.equal(status, 200, body.slice(0, 300));
      const rows = JSON.parse(body) as {
        id: string; title: string; status: string; viewing_slots?: { id: string }[];
      }[];
      // No listing is filtered out by the embed. A landlord who cannot see his
      // dead ends cannot fix them, so this is the assertion that keeps the
      // filters where they belong, on the embedded table.
      assert.equal(rows.length, LISTINGS.length);

      const bookable = Object.fromEntries(rows.map((r) => [r.title, hasBookableTime(r)]));
      assert.deepEqual(bookable, {
        "Live time": true,
        "Only a past time": false,
        "Only a removed time": false,
        "No time at all": false,
        "Three live times": true,
        "Archived, no time": false,
      });

      // The embed is capped. A landlord with a full calendar must not pay for
      // it on a question whose whole answer is yes or no.
      const three = rows.find((r) => r.title === "Three live times")!;
      assert.equal(three.viewing_slots!.length, 1,
        "the embed is not limited to one row, so a busy listing carries its whole calendar");

      // And it carries nothing but the id. A time, a type or a meeting URL
      // here would be bytes no reader of this route reads.
      for (const r of rows)
        for (const s of r.viewing_slots ?? [])
          assert.deepEqual(Object.keys(s), ["id"]);
    } finally {
      stub.restore();
    }
  });

  check("the answer is cheap, measured against the same answer without it", async () => {
    const stub = stubFetch();
    try {
      const app = createApp({
        url: "https://example.supabase.co",
        key: "test-public-key",
        origins: ["http://127.0.0.1:4347"],
        mailDb: null,
      });
      const { body } = await callListings(app);
      const rows = JSON.parse(body) as Record<string, unknown>[];
      const without = JSON.stringify(
        rows.map(({ viewing_slots: _drop, ...rest }) => rest),
      );
      const cost = Buffer.byteLength(body, "utf8") - Buffer.byteLength(without, "utf8");
      // Six listings, two of them carrying one uuid each. Measured against the
      // real route and the real database on 30 December 2026 this is 64 bytes
      // for a listing that carries a row and 19 for one that does not; the
      // ceiling asserted here is deliberately loose because the point is that
      // it is bounded per listing and does not grow with the calendar.
      assert.ok(cost > 0, "the embed costs nothing, so it is not being sent");
      assert.ok(
        cost <= 64 * rows.length,
        `the embed costs ${cost} bytes over ${rows.length} listings, more than 64 each`,
      );
    } finally {
      stub.restore();
    }
  });
});

// ---------------------------------------------------------------------------
// C. The card, rendered.
// ---------------------------------------------------------------------------

type Lib = { AuthProvider: (p: { children?: unknown }) => ReactElement };
type Notices = { NoticesProvider: (p: { children?: unknown }) => ReactElement };
type Components = { Layout: (p: { children?: unknown }) => ReactElement };
type Landlord = { Listings: () => ReactElement };

let lib: Lib, notices: Notices, components: Components, landlord: Landlord;
let router: typeof import("react-router-dom");

before(async () => {
  // leaflet reads `window` when it is imported, so a document has to exist
  // before landlord-pages is pulled in. See the note at the top of this file.
  const warm = await render(h("div", null, "warm"));
  warm.cleanup();
  lib = await client<Lib>("lib.tsx");
  notices = await client<Notices>("notifications.tsx");
  components = await client<Components>("components.tsx");
  landlord = await client<Landlord>("landlord-pages.tsx");
  router = await import("react-router-dom");
});

after(() => {
  closeDom();
  setTimeout(() => process.exit(failed ? 1 : 0), 2000).unref();
});

function page(element: ReactElement): ReactElement {
  return h(
    router.MemoryRouter,
    { initialEntries: ["/listings"] },
    h(lib.AuthProvider, null,
      h(notices.NoticesProvider, null,
        h(components.Layout, null,
          h(router.Routes, null, h(router.Route, { path: "*", element }))))),
  );
}

describe("C. what the landlord's own card says", () => {
  check("the warning is on the published dead ends and on nothing else", async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (href.includes("/api/listings"))
        return new Response(JSON.stringify(answerProperties(new URLSearchParams(
          "select=*,property_images(id,image_url),viewing_slots(id)" +
          "&viewing_slots.removed=eq.false&viewing_slots.limit=1" +
          `&viewing_slots.start_time=gt.${iso(now)}`,
        )).map((p) => ({
          ...p, monthly_rent: 700, city: "Hamilton", latitude: 43.26, longitude: -79.92,
        }))), { status: 200, headers: { "Content-Type": "application/json" } });
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    try {
      const view = await render(page(h(landlord.Listings)));
      // useLoad resolves on a microtask or two.
      for (let i = 0; i < 40 && view.root.querySelectorAll("article.listing-card").length === 0; i++)
        await new Promise((r) => setTimeout(r, 25));
      const cards = Array.from(view.root.querySelectorAll("article.listing-card"));
      assert.equal(cards.length, LISTINGS.length, "the cards did not render");

      const warned = new Set<string>();
      for (const card of cards) {
        const title = card.querySelector("h2")?.textContent?.trim() ?? "";
        const tags = Array.from(card.querySelectorAll(".tag")).map((t) => t.textContent?.trim());
        if (tags.includes("No viewing times")) warned.add(title);
      }
      // The three published dead ends, and not the archived one, which its
      // owner took down on purpose and does not need telling about.
      assert.deepEqual(
        [...warned].sort(),
        ["No time at all", "Only a past time", "Only a removed time"],
      );

      // A tag with no sentence beside it is a label nobody can act on, so the
      // sentence is pinned too, and pinned as "there is a sentence that names
      // the thing to do", not as an exact string a round may reword.
      for (const card of cards) {
        const title = card.querySelector("h2")?.textContent?.trim() ?? "";
        const text = card.textContent ?? "";
        if (warned.has(title))
          assert.match(text, /viewing time/i,
            `${title} carries the tag and no sentence about a viewing time`);
      }
      view.cleanup();
    } finally {
      globalThis.fetch = real;
    }
  });
});
