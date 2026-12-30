/* WHICH KIND OF VISIT THE BOOKING PANEL OPENS ON.
 *
 * The panel is the only route in this product from a room to its landlord.
 * There is no contact form, no phone number and no inbox: the message thread
 * lives under a booking, and a booking needs a published time. So a panel that
 * opens on a kind of visit the room does not offer, and prints
 * "No <kind> viewings available right now. Please check back." while the times
 * it does offer sit behind an unlabelled tap, ends the journey.
 *
 * MEASURED FIRST IN A BROWSER, not here. Headless Chromium at 390x844 against
 * the served production build, on a fictional room whose landlord had
 * published three in-person times and no virtual ones: the panel opened on
 * Virtual, said there were none, and left "Book a viewing" disabled. The
 * evidence is in make-it-work/journey-evidence.
 *
 * WHAT THESE TESTS DO NOT COVER. They are a DOM, not a browser and not a
 * screen reader: no layout, no focus order of its own, no voice. The listing
 * page is rendered against a STUBBED transport, so the component tree and the
 * product's own api() are real and the HTTP answers are this file's. What they
 * add is that a later edit to the opening kind cannot pass unseen, including
 * the two cases the change is NOT allowed to touch.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactElement, type ReactNode } from "react";

/* The client reads import.meta.env at module scope, so `configured` is decided
   the first time lib.tsx is imported. It has to be true here or the listing
   page renders the unconfigured walkthrough instead of real viewing times. */
globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-journey-test-anon-key",
  VITE_API_URL: "",
};

const { render, client, closeDom } = await import("./dom-harness");

const ROOM = "11111111-2222-4333-8444-555555555555";

type Slot = {
  id: string;
  viewing_type: "virtual" | "in-person";
  start_time: string;
  end_time: string;
};

/** Whichever times the case under test gives the room. */
let offered: Slot[] = [];

const slot = (id: string, viewing_type: Slot["viewing_type"], day: number): Slot => ({
  id,
  viewing_type,
  start_time: `2027-03-${String(day).padStart(2, "0")}T16:00:00.000Z`,
  end_time: `2027-03-${String(day).padStart(2, "0")}T16:30:00.000Z`,
});

const property = {
  id: ROOM,
  landlord_id: "33333333-0000-4000-8000-000000000009",
  title: "Invented room for the viewing-kind test",
  description: "A sufficiently detailed fictional listing description.",
  city: "Hamilton",
  province: "Ontario",
  university: "McMaster University",
  address: "1 Fictional Test Street",
  monthly_rent: 700,
  room_type: "Private room",
  bedrooms: 1,
  bathrooms: 1,
  available_from: "2027-03-01",
  amenities: ["Wi-Fi"],
  status: "active",
  is_demo: false,
  created_at: "2026-12-01T00:00:00.000Z",
  latitude: 43.2609,
  longitude: -79.9192,
  property_images: [],
  ad_prices: [],
};

/* Everything else refuses loudly, so a route this file forgot shows up as a
   failure and not as empty state. */
function stubTransport() {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(
      typeof input === "string" ? input : ((input as Request).url ?? input),
    );
    const body = url.includes(`/api/properties/${ROOM}/slots`)
      ? offered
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
}

type Lib = { AuthProvider: (p: { children?: ReactNode }) => ReactElement | null };
type Components = { Layout: (p: { children?: ReactNode }) => ReactElement | null };
type Notifications = {
  NoticesProvider: (p: { children?: ReactNode }) => ReactElement | null;
};
type Public = { PropertyDetails: () => ReactElement | null };

let lib: Lib;
let components: Components;
let notifications: Notifications;
let pub: Public;
let router: typeof import("react-router-dom");

before(async () => {
  stubTransport();
  /* The listing page mounts Leaflet, which jsdom cannot satisfy. Stubbed the
     way remembered-choice.test.ts stubs it, with the same warning: nothing
     here can assert that any map drew or any pin appeared. */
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

function mount(route: string) {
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
          h(
            router.Routes,
            null,
            h(router.Route, {
              path: "/properties/:id",
              element: h(pub.PropertyDetails, null),
            }),
          ),
        ),
      ),
    ),
  );
}

/** Open the room and let the room, the owner and the times land. */
async function listing(query = "") {
  const view = await render(mount(`/properties/${ROOM}${query}`));
  for (let i = 0; i < 60; i++) {
    if (view.root.querySelector("#viewing-times .segmented button[aria-pressed]"))
      break;
    await new Promise((r) => setTimeout(r, 25));
  }
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 10));
  return view;
}

/** What a reader is actually given inside the panel. */
function panel(root: ParentNode) {
  const section = root.querySelector("#viewing-times");
  assert.ok(
    section,
    "no #viewing-times section rendered, so the stub or the page has changed and none of these assertions mean anything",
  );
  const text = (section.textContent ?? "").replace(/\s+/g, " ").trim();
  const pressed = Array.from(section.querySelectorAll(".segmented button")).find(
    (b) => b.getAttribute("aria-pressed") === "true",
  );
  assert.ok(
    pressed,
    `neither kind of visit is pressed, so the panel has no state. Panel said: ${text.slice(0, 240)}`,
  );
  return {
    text,
    pressed: (pressed.textContent ?? "").replace(/\s+/g, " ").trim(),
    times: Array.from(section.querySelectorAll(".slots button")).length,
    bookDisabled: Array.from(section.querySelectorAll("button")).some(
      (b) =>
        /book a viewing/i.test((b.textContent ?? "").trim()) &&
        (b as HTMLButtonElement).disabled,
    ),
    emptyLine: (section.querySelector(".empty-small")?.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim(),
  };
}

describe("the booking panel opens on a kind of visit the room offers", () => {
  test("a room with in-person times only does not tell a student there are none", async () => {
    offered = [
      slot("aaaaaaa1-0000-4000-8000-000000000001", "in-person", 2),
      slot("aaaaaaa1-0000-4000-8000-000000000002", "in-person", 3),
    ];
    const view = await listing();
    try {
      const p = panel(view.root);
      assert.equal(
        p.pressed,
        "In person",
        `the panel opened on ${JSON.stringify(p.pressed)} for a room whose only times are in person, so the student reads the empty line over two real times and the booking button is dead. Panel said: ${p.text.slice(0, 240)}`,
      );
      assert.equal(
        p.times,
        2,
        `the panel offered ${p.times} times for a room with two. Panel said: ${p.text.slice(0, 240)}`,
      );
      assert.equal(
        p.emptyLine,
        "",
        `the panel printed ${JSON.stringify(p.emptyLine)} for a room that has times`,
      );
    } finally {
      view.cleanup();
    }
  });

  test("a room with both kinds still opens on Virtual, exactly as before", async () => {
    offered = [
      slot("aaaaaaa1-0000-4000-8000-000000000003", "virtual", 4),
      slot("aaaaaaa1-0000-4000-8000-000000000004", "in-person", 5),
    ];
    const view = await listing();
    try {
      const p = panel(view.root);
      assert.equal(
        p.pressed,
        "Virtual",
        `the panel moved off Virtual on a room that offers virtual times. It is only allowed to move when the opening kind has nothing. Panel said: ${p.text.slice(0, 240)}`,
      );
      assert.equal(p.times, 1, "one virtual time was stubbed");
    } finally {
      view.cleanup();
    }
  });

  test("a room with no times at all is untouched and still says so", async () => {
    offered = [];
    const view = await listing();
    try {
      const p = panel(view.root);
      assert.equal(
        p.pressed,
        "Virtual",
        "the opening kind changed for a room with no times, which has no better kind to open on",
      );
      assert.equal(
        p.emptyLine,
        "No virtual viewings available right now. Please check back.",
        `the sentence a student reads on a room with no times changed. Panel said: ${p.text.slice(0, 240)}`,
      );
      assert.equal(
        p.bookDisabled,
        true,
        "the booking button is enabled on a room with no times",
      );
    } finally {
      view.cleanup();
    }
  });

  test("a time somebody else took does not strand the student on an empty kind", async () => {
    /* The corner the first version of this effect left standing, found by the
       mutation battery and then measured on the served build: a student who
       chose a time, was sent to sign in and came back to a token naming a slot
       that is gone. Nothing is restorable, so the opening kind must still be
       one the room offers. */
    offered = [
      slot("aaaaaaa1-0000-4000-8000-000000000006", "in-person", 7),
      slot("aaaaaaa1-0000-4000-8000-000000000007", "in-person", 8),
    ];
    const view = await listing("?slot=00000000-0000-4000-8000-0000000000ff");
    try {
      const p = panel(view.root);
      assert.equal(
        p.pressed,
        "In person",
        `a dead slot token sent the student back to ${JSON.stringify(p.pressed)} on a room with two in-person times. Panel said: ${p.text.slice(0, 240)}`,
      );
      assert.equal(p.times, 2, "both in-person times should be offered");
      assert.equal(p.emptyLine, "", "the empty line was printed over two real times");
    } finally {
      view.cleanup();
    }
  });

  test("a live time in the token still wins, and is still selected", async () => {
    offered = [
      slot("aaaaaaa1-0000-4000-8000-000000000008", "virtual", 9),
      slot("aaaaaaa1-0000-4000-8000-000000000009", "in-person", 10),
    ];
    const view = await listing("?slot=aaaaaaa1-0000-4000-8000-000000000009");
    try {
      const p = panel(view.root);
      assert.equal(
        p.pressed,
        "In person",
        `the token named an in-person time and the panel opened on ${JSON.stringify(p.pressed)}. Panel said: ${p.text.slice(0, 240)}`,
      );
      const chosen = view.root.querySelector(
        '#viewing-times .slots button[aria-pressed="true"]',
      );
      assert.ok(
        chosen,
        `the restored time is not selected, so the one decision the student had already made was thrown away again. Panel said: ${p.text.slice(0, 240)}`,
      );
    } finally {
      view.cleanup();
    }
  });

  test("a student who asks for Virtual on an in-person room is left there", async () => {
    offered = [slot("aaaaaaa1-0000-4000-8000-000000000005", "in-person", 6)];
    const view = await listing();
    try {
      assert.equal(
        panel(view.root).pressed,
        "In person",
        "setup: the panel should have moved before this is pressed",
      );
      const virtual = Array.from(
        view.root.querySelectorAll("#viewing-times .segmented button"),
      ).find((b) => /virtual/i.test(b.textContent ?? ""));
      assert.ok(virtual, "no Virtual control to press");
      const { act } = await import("react");
      await act(async () => {
        (virtual as HTMLButtonElement).click();
      });
      for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 10));
      const after = panel(view.root);
      assert.equal(
        after.pressed,
        "Virtual",
        "the panel bounced a student off the kind of visit they chose, which is worse than the fault it fixes",
      );
      assert.equal(
        after.emptyLine,
        "No virtual viewings available right now. Please check back.",
        `a student who chose Virtual should read the true sentence. Panel said: ${after.text.slice(0, 240)}`,
      );
    } finally {
      view.cleanup();
    }
  });
});
