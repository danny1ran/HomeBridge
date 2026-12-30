/* WHAT THE PRODUCT REMEMBERS WHEN IT SENDS SOMEBODY AWAY.
 *
 * Two journeys interrupt a student to ask who they are, and until this change
 * both of them forgot something on the way.
 *
 *   - Pressing "Book a viewing" signed out carried the room and the anchor,
 *     and dropped the TIME. Measured in Chromium against the served production
 *     build: the student chose "Jan 12, 2027, 11:47 p.m. EST", signed in, came
 *     back to #viewing-times with the booking panel focused, and
 *     `.slots button[aria-pressed="true"]` was null.
 *   - Pressing the save heart signed out dropped the room ENTIRELY. It went to
 *     /login?next=/saved, the page said "Welcome back.", and the student
 *     landed on "Your saved homes." with 0 cards and 0 save controls on it.
 *
 * Both fixes are one more token in the owner's own `next=` redirect, read back
 * where it lands. Nothing here invents a store.
 *
 * WHAT THESE TESTS DO NOT COVER, and it is the larger half.
 *   - They are not a browser. jsdom computes no layout and has no focus order
 *     of its own, so where the caret lands after the round trip, and after a
 *     losing booking, is NOT guarded here. Both were measured in Chromium over
 *     the DevTools protocol against the served production build and the
 *     numbers are in ROUND-FOCUS.md. If a later change drops focus on the
 *     floor again, nothing in this repository will go red.
 *   - They are not a screen reader. The name this round put on the booking
 *     panel is an attribute; whether a reader hears it is checked by nothing
 *     in this repository, and nothing in this product has ever been heard.
 *   - The listing page is rendered against a STUBBED transport. The product's
 *     own `api()` and its component tree are real; the four HTTP answers are
 *     this file's. A test of a stub is weaker than a drive, which is why the
 *     drive exists; what these add is that a later edit to the restore cannot
 *     pass unseen.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h, type ReactElement, type ReactNode } from "react";

const here = path.dirname(fileURLToPath(import.meta.url));
const clientSrc = path.join(here, "..", "client", "src");
const read = (file: string) =>
  fs.readFileSync(path.join(clientSrc, file), "utf8");

/* The client reads import.meta.env at module scope, so `configured` is decided
   the first time lib.tsx is imported. It has to be true here or the listing
   page renders the unconfigured walkthrough instead of real viewing times. */
globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-focus-test-anon-key",
  VITE_API_URL: "",
};

const { render, client, closeDom } = await import("./dom-harness");

const ROOM = "11111111-0000-4000-8000-000000000001";
const SLOT_A = "22222222-0000-4000-8000-00000000000a";
const SLOT_B = "22222222-0000-4000-8000-00000000000b";
const SLOT_GONE = "22222222-0000-4000-8000-0000000000ff";

const property = {
  id: ROOM,
  landlord_id: "33333333-0000-4000-8000-000000000001",
  title: "Quiet room on Fictional Lane",
  description: "A sufficiently detailed fictional listing description.",
  city: "Hamilton",
  province: "Ontario",
  university: "McMaster University",
  address: "1 Fictional Juniper Street",
  monthly_rent: 900,
  room_type: "Private room",
  bedrooms: 1,
  bathrooms: 1,
  available_from: "2027-01-01",
  amenities: ["Wi-Fi"],
  status: "active",
  is_demo: false,
  created_at: "2026-12-01T00:00:00.000Z",
  latitude: 43.2609,
  longitude: -79.9192,
  property_images: [],
  ad_prices: [],
};
const slots = [
  { id: SLOT_A, start_time: "2027-01-04T16:00:00.000Z", end_time: "2027-01-04T16:30:00.000Z", viewing_type: "virtual" },
  { id: SLOT_B, start_time: "2027-01-06T16:00:00.000Z", end_time: "2027-01-06T16:30:00.000Z", viewing_type: "in-person" },
];

/* The four answers the listing page asks for. Everything else refuses, loudly,
   so a route this file forgot shows up as a failure and not as empty state. */
function stubTransport() {
  const seen: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(typeof input === "string" ? input : (input as Request).url ?? input);
    seen.push(url);
    const body = url.includes(`/api/properties/${ROOM}/slots`)
      ? slots
      : url.includes(`/api/properties/${ROOM}/owner`)
        ? { given_name: "Owner", member_since: "2026-12-01", active_listings: 1 }
        : url.includes(`/api/properties/${ROOM}`)
          ? property
          : url.includes("/api/saved")
            ? []
            : null;
    if (body === null)
      return new Response(JSON.stringify({ error: `no stub for ${url}` }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return seen;
}

type Lib = { AuthProvider: (p: { children?: ReactNode }) => ReactElement | null };
type Components = {
  Layout: (p: { children?: ReactNode }) => ReactElement | null;
  PropertyCard: (p: { property: unknown }) => ReactElement | null;
};
type Notifications = { NoticesProvider: (p: { children?: ReactNode }) => ReactElement | null };
type Public = { PropertyDetails: () => ReactElement | null };

let lib: Lib;
let components: Components;
let notifications: Notifications;
let pub: Public;
let router: typeof import("react-router-dom");

before(async () => {
  stubTransport();
  /* The listing page mounts Leaflet, which jsdom cannot satisfy: it implements
     no ResizeObserver, so the map throws on mount and takes the page with it.
     Two rounds have reported that nothing in this repository renders Leaflet
     for exactly this reason. This is a gap in the harness and not a defect in
     the product, so it is stubbed the way dom-harness.ts stubs Element.scrollTo
     and with the same warning: nothing here can assert that any map drew, any
     pin appeared, or any resize was observed. */
  (globalThis as unknown as Record<string, unknown>).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  lib = await client<Lib>("lib.tsx");
  components = await client<Components>("components.tsx");
  notifications = await client<Notifications>("notifications.tsx");
  pub = await client<Public>("public-pages.tsx");
  router = await import("react-router-dom");
});
after(() => closeDom());

/** Where the router stands right now, so a redirect can be asserted. */
function Where({ into }: { into: { at: string } }): null {
  const location = router.useLocation();
  into.at = location.pathname + location.search;
  return null;
}

function mount(route: string, element: ReactElement, into?: { at: string }) {
  return h(
    router.MemoryRouter,
    { initialEntries: [route] },
    h(
      lib.AuthProvider,
      null,
      h(
        notifications.NoticesProvider,
        null,
        h(
          components.Layout,
          null,
          into ? h(Where, { into }) : null,
          h(
            router.Routes,
            null,
            h(router.Route, { path: "/properties/:id", element }),
            h(router.Route, { path: "*", element }),
          ),
        ),
      ),
    ),
  );
}

async function listing(query: string) {
  const view = await render(
    mount(`/properties/${ROOM}${query}`, h(pub.PropertyDetails, null)),
  );
  // The page loads the room, the owner and the times through three promises;
  // let them land before anything is asserted.
  for (let i = 0; i < 40; i++) {
    if (view.root.querySelector(".slots button")) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  const panel = view.root.querySelector("aside.booking-panel");
  return {
    view,
    panel,
    chosen: view.root.querySelector('.slots button[aria-pressed="true"]')?.textContent?.trim() ?? null,
    offered: Array.from(view.root.querySelectorAll(".slots button")).map((b) => b.textContent?.trim()),
    kind:
      Array.from(view.root.querySelectorAll(".segmented button"))
        .find((b) => b.getAttribute("aria-pressed") === "true")
        ?.textContent?.trim() ?? null,
    bookDisabled:
      (Array.from(view.root.querySelectorAll("aside.booking-panel button")).find((b) =>
        /Book a viewing/.test(b.textContent ?? ""),
      ) as HTMLButtonElement | undefined)?.disabled ?? null,
  };
}

describe("A. the time a student already chose survives the sign-in", () => {
  test("the slot the redirect names comes back selected", async () => {
    const r = await listing(`?slot=${SLOT_A}#viewing-times`);
    try {
      assert.ok(r.offered.length > 0, "the viewing times did not render at all");
      assert.ok(
        r.chosen,
        "the student came back to the room with nothing selected, which is the" +
          " whole defect: they must find the times and choose again",
      );
      assert.equal(r.bookDisabled, false, '"Book a viewing" is still disabled after the return');
    } finally {
      r.view.cleanup();
    }
  });

  test("the viewing kind moves to the one that time belongs to", async () => {
    const r = await listing(`?slot=${SLOT_B}#viewing-times`);
    try {
      assert.equal(
        r.kind,
        "In person",
        "the panel opened on Virtual and the remembered time is an in-person" +
          " one, so the student is shown a selection they cannot see",
      );
      assert.ok(r.chosen, "the in-person time did not come back selected");
    } finally {
      r.view.cleanup();
    }
  });

  test("a time somebody else took while they signed in is not selected", async () => {
    const r = await listing(`?slot=${SLOT_GONE}#viewing-times`);
    try {
      assert.ok(r.offered.length > 0, "the viewing times did not render at all");
      assert.equal(
        r.chosen,
        null,
        "a slot the product no longer offers was restored anyway, so the" +
          " student is looking at a selection that cannot be booked",
      );
      assert.equal(r.bookDisabled, true);
    } finally {
      r.view.cleanup();
    }
  });

  test("a reader who simply opened the room has nothing chosen for them", async () => {
    const r = await listing("");
    try {
      assert.ok(r.offered.length > 0, "the viewing times did not render at all");
      assert.equal(r.chosen, null, "the page chose a time nobody asked for");
    } finally {
      r.view.cleanup();
    }
  });
});

describe("B. the redirects carry what the journey was about", () => {
  /* Source tests, and weaker than part A on purpose: the enabled button only
     exists once a slot is chosen on a page standing against a database, which
     this suite cannot arrange. Pinned as the tokens, not the spelling, because
     pinning the spelling is what turned two of our own guards red tonight. */
  test('"Book a viewing" asks for the room, the time and the anchor', () => {
    const next = /\/login\?next=\$\{encodeURIComponent\(\s*`([^`]*)`/.exec(
      read("public-pages.tsx"),
    );
    assert.ok(next, "the signed-out Book a viewing redirect is gone entirely");
    assert.match(next[1], /^\/properties\/\$\{id\}/, "the redirect no longer carries the room");
    assert.match(
      next[1],
      /slot=\$\{selected\}/,
      "the redirect no longer carries the time the student chose, so signing" +
        " in throws their one decision away",
    );
    assert.match(next[1], /#viewing-times$/, "the redirect no longer carries the anchor");
  });

  test("the save control no longer sends a student to an empty list", () => {
    const source = read("components.tsx");
    assert.doesNotMatch(
      source,
      /nav\("\/login\?next=\/saved"\)/,
      "the save control still drops the room and sends a student to /saved," +
        " which renders 0 cards and 0 save controls for somebody who has" +
        " saved nothing",
    );
    assert.match(
      source,
      /next=\$\{encodeURIComponent\(\s*location\.pathname \+ location\.search,?\s*\)\}/,
      "the save control no longer carries where the student was standing",
    );
  });

  test("and pressing it signed out really goes there", async () => {
    const at = { at: "" };
    const view = await render(
      mount(
        "/browse?city=Hamilton",
        h(components.PropertyCard, { property }),
        at,
      ),
    );
    try {
      const save = view.root.querySelector("button.save-button") as HTMLButtonElement | null;
      assert.ok(save, "the card rendered no save control");
      const React = await import("react");
      await React.act(async () => {
        save.click();
      });
      assert.equal(
        at.at,
        `/login?next=${encodeURIComponent("/browse?city=Hamilton")}`,
        `pressing save signed out went to "${at.at}"`,
      );
    } finally {
      view.cleanup();
    }
  });
});

describe("C. the landing point has a name, and no pixel moved to give it one", () => {
  test("the booking panel is named by the heading it already had", async () => {
    const r = await listing("");
    try {
      assert.ok(r.panel, "the booking panel did not render");
      const by = r.panel.getAttribute("aria-labelledby");
      assert.ok(
        by,
        "the aside a reader is returned to twice has no accessible name, so" +
          " Chromium exposes role=complementary and name=''",
      );
      const label = r.view.document.getElementById(by);
      assert.ok(label, `aria-labelledby points at #${by}, which is not on the page`);
      assert.equal(label.textContent?.trim(), "Come take a look.");
    } finally {
      r.view.cleanup();
    }
  });

  test("no rule in the stylesheet matches either of the two attributes", () => {
    const css = fs.readFileSync(path.join(clientSrc, "styles.css"), "utf8");
    for (const selector of [
      'aria-labelledby="viewing-times-title"',
      "#viewing-times-title",
    ])
      assert.ok(
        !css.includes(selector),
        `${selector} is matched by a rule, so this round moved a pixel after all`,
      );
  });
});
