/* THE ROOM A STUDENT SAVED BEFORE THEY HAD AN ACCOUNT.
 *
 * MEASURED FIRST IN A BROWSER, not here. Headless Chromium at 390x844 against
 * the served production build, both visible ways out of the sign-in form:
 *
 *   press the heart on /browse, sign out
 *     -> /login?next=%2Fbrowse, h2 "Welcome back."
 *   the in-page switch "Join us"  -> /register?next=%2Fbrowse -> /browse
 *   the footer "Join as a student" -> /register?role=student   -> /dashboard
 *   after creating the account, by BOTH routes:
 *     /map?tab=saved  0 cards      /saved  0 cards
 *
 * The student did what the product asked and ended with an empty list. The
 * evidence, before and after, is in make-it-work/keep-evidence.
 *
 * WHY THE INTENT IS NOT IN THE REDIRECT. The chosen viewing time is a token on
 * the owner's own `next=`, because every step of that journey carries it. The
 * footer route carries no `next` at all, so a token there is half a fix. The
 * press is therefore recorded in sessionStorage by `pending-save.ts` and
 * claimed in the provider's own arrival, and the tests below are written so
 * that a return to a redirect token would go red on the footer arm.
 *
 * WHAT THESE TESTS DO NOT COVER, and it is the larger half.
 *   - They are a DOM, not a browser and not a screen reader. No layout, no
 *     focus order, no voice. Whether a student SEES the saved card is measured
 *     in Chromium and nowhere in this repository.
 *   - The transport is stubbed. The component tree, the product's own api(),
 *     the real sessionStorage of a real document and the real greeting chain
 *     are the product's; the HTTP answers are this file's. A test of a stub is
 *     weaker than a drive, which is why the drive exists.
 *   - Nothing here asserts that a second TAB does not inherit the press. That
 *     is a property of sessionStorage and not of this code.
 */
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactElement, type ReactNode } from "react";

globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-keep-test-anon-key",
  VITE_API_URL: "",
};

const { render, client, closeDom } = await import("./dom-harness");

const ROOM = "11111111-7777-4888-8999-aaaaaaaaaaaa";
const OTHER = "11111111-7777-4888-8999-bbbbbbbbbbbb";
const STUDENT = "22222222-7777-4888-8999-cccccccccccc";
const KEY = "rabbitnest-pending-save";

const room = (id: string, title: string) => ({
  id,
  landlord_id: "33333333-7777-4888-8999-dddddddddddd",
  title,
  description: "A sufficiently detailed fictional listing description.",
  city: "Hamilton",
  province: "Ontario",
  university: "McMaster University",
  address: "2 Fictional Juniper Street",
  monthly_rent: 760,
  room_type: "Private room",
  bedrooms: 1,
  bathrooms: 1,
  available_from: "2027-02-01",
  amenities: ["Wi-Fi"],
  status: "active",
  is_demo: false,
  created_at: "2026-12-01T00:00:00.000Z",
  latitude: 43.2609,
  longitude: -79.9192,
  property_images: [],
  ad_prices: [],
});

/** Every request the product makes, in order, so a claim can be counted. */
let seen: { method: string; url: string }[] = [];

function stubTransport() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(
      typeof input === "string" ? input : ((input as Request).url ?? input),
    );
    const method = (init?.method ?? "GET").toUpperCase();
    seen.push({ method, url });
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    if (url.includes("/auth/v1/logout")) return new Response(null, { status: 204 });
    if (url.includes("/api/saved/")) return new Response(null, { status: 201 });
    if (url.includes("/api/saved")) return json([]);
    if (url.includes("/api/profile"))
      return json({
        id: STUDENT,
        full_name: "Fictional Keeper",
        role: "student",
        created_at: "2026-12-01T00:00:00.000Z",
      });
    if (url.includes("/auth/v1/user"))
      return json({
        id: STUDENT,
        aud: "authenticated",
        role: "authenticated",
        email: "rnkeep-student@example.invalid",
        app_metadata: {},
        user_metadata: { role: "student" },
        created_at: "2026-12-01T00:00:00.000Z",
      });
    return json({ error: `no stub for ${method} ${url}` }, 500);
  }) as typeof fetch;
}

type Lib = {
  AuthProvider: (p: { children?: ReactNode }) => ReactElement | null;
  claimPendingSave: () => Promise<string | null>;
  supabase: {
    auth: {
      setSession: (t: {
        access_token: string;
        refresh_token: string;
      }) => Promise<unknown>;
      signOut: () => Promise<unknown>;
    };
  } | null;
};
type Components = {
  Layout: (p: { children?: ReactNode }) => ReactElement | null;
  PropertyCard: (p: { property: unknown }) => ReactElement | null;
};
type Notifications = {
  NoticesProvider: (p: { children?: ReactNode }) => ReactElement | null;
};
type Account = { AuthPage: (p: { register?: boolean }) => ReactElement | null };
type Pending = {
  rememberPendingSave: (id: string) => void;
  peekPendingSave: () => string | null;
};

let lib: Lib;
let components: Components;
let notifications: Notifications;
let account: Account;
let pending: Pending;
let router: typeof import("react-router-dom");
let React: typeof import("react");

before(async () => {
  stubTransport();
  (globalThis as unknown as Record<string, unknown>).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  React = await import("react");
  lib = await client<Lib>("lib.tsx");
  components = await client<Components>("components.tsx");
  notifications = await client<Notifications>("notifications.tsx");
  account = await client<Account>("account-pages.tsx");
  pending = await client<Pending>("pending-save.ts");
  router = await import("react-router-dom");
});
after(() => closeDom());

beforeEach(() => {
  seen = [];
  sessionStorage.clear();
});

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
          h(router.Routes, null, h(router.Route, { path: "*", element })),
        ),
      ),
    ),
  );
}

async function settle(times = 20) {
  for (let i = 0; i < times; i++)
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 15));
    });
}

const claims = () =>
  seen.filter((r) => r.method === "POST" && /\/api\/saved\//.test(r.url));

describe("A. the press is remembered, and only when it happened", () => {
  test("pressing the heart signed out records the room and keeps his redirect", async () => {
    const at = { at: "" };
    const view = await render(
      mount("/browse", h(components.PropertyCard, { property: room(ROOM, "Quiet room on Fictional Lane") }), at),
    );
    try {
      const heart = view.root.querySelector<HTMLButtonElement>(
        'button[aria-label^="Save property"]',
      );
      assert.ok(heart, "the card rendered no save control at all");
      await React.act(async () => {
        heart.click();
      });
      await settle(4);
      assert.equal(
        pending.peekPendingSave(),
        ROOM,
        "the room a student pressed save on was not remembered, so signing up" +
          " will leave them with an empty saved list, which is the defect",
      );
      assert.equal(
        at.at,
        "/login?next=%2Fbrowse",
        "the owner's own redirect changed; this round is not allowed to move it",
      );
    } finally {
      view.cleanup();
    }
  });

  test("a card nobody pressed remembers nothing", async () => {
    const view = await render(
      mount("/browse", h(components.PropertyCard, { property: room(OTHER, "Another fictional room") })),
    );
    try {
      await settle(4);
      assert.equal(
        pending.peekPendingSave(),
        null,
        "a room was remembered without anybody asking for it, so a student" +
          " who pressed nothing would be given a saved home they never chose",
      );
    } finally {
      view.cleanup();
    }
  });
});

describe("B. the claim, which reads no redirect", () => {
  test("a remembered room is saved exactly once and then forgotten", async () => {
    pending.rememberPendingSave(ROOM);
    const first = await lib.claimPendingSave();
    assert.equal(first, ROOM);
    assert.deepEqual(
      claims().map((r) => r.url.replace(/^.*\/api/, "/api")),
      [`/api/saved/${ROOM}`],
      "the remembered room was not saved, or was saved more than once",
    );
    assert.equal(
      pending.peekPendingSave(),
      null,
      "the press was not forgotten after it was claimed, so the same room can" +
        " be saved again on a later arrival",
    );
    const second = await lib.claimPendingSave();
    assert.equal(second, null);
    assert.equal(
      claims().length,
      1,
      "a second arrival claimed the same room again",
    );
  });

  test("NEGATIVE CONTROL: nothing remembered, nothing saved, no request made", async () => {
    const got = await lib.claimPendingSave();
    assert.equal(got, null);
    assert.deepEqual(
      claims(),
      [],
      "a room was saved for a student who pressed nothing",
    );
  });

  test("it works where there is no redirect to read, which is the footer route", async () => {
    /* The footer link goes to /register?role=student and the student lands on
       /dashboard: no `next`, no room, nothing in the URL on either page. The
       claim is given no location and no search string, and must still fire. */
    pending.rememberPendingSave(ROOM);
    const got = await lib.claimPendingSave();
    assert.equal(
      got,
      ROOM,
      "the room survives only when the redirect carries it, which is the half" +
        " fix: the footer route drops `next` and keeps nothing",
    );
    assert.equal(claims().length, 1);
  });
});

describe("C. what the page says to somebody who pressed save", () => {
  async function greeting(route: string, register: boolean) {
    const view = await render(
      mount(route, h(account.AuthPage, { register })),
    );
    await settle(6);
    const text =
      view.root.querySelector(".auth-form-wrap h2")?.textContent?.trim() ?? "";
    
    view.cleanup();
    return text;
  }

  test('a first-time saver is not greeted with "Welcome back."', async () => {
    pending.rememberPendingSave(ROOM);
    const said = await greeting("/login?next=%2Fbrowse", false);
    assert.notEqual(
      said,
      "Welcome back.",
      "a student who has never been here, sent to this page by pressing save," +
        " is welcomed back",
    );
    assert.match(
      said,
      /keep this home/,
      `the page says "${said}", which names neither saving nor the home`,
    );
  });

  test("and the sign-up form says the same thing", async () => {
    pending.rememberPendingSave(ROOM);
    const said = await greeting("/register?next=%2Fbrowse", true);
    assert.match(said, /keep this home/, `the page says "${said}"`);
  });

  test("a plain visitor still reads the owner's own greeting, untouched", async () => {
    // Written as a relation and not as his sentence. The rule is that the
    // default arm is still the default: the saving arm this round added, and
    // the viewing arm that was already there, must not have displaced it. The
    // greeting itself is the owner's, from 17 November, and he may reword it
    // without owing this suite anything. The assertion that used to sit here
    // spelled it out and charged him a red test for a full stop.
    const said = await greeting("/login?next=%2Fbrowse", false);
    assert.ok(said.length > 0, "nothing greets a plain visitor at all");
    assert.doesNotMatch(
      said,
      /keep this home/i,
      `a visitor who saved nothing is greeted with the saving arm: "${said}"`,
    );
    assert.notEqual(
      said,
      "Log in to ask for this viewing.",
      "a visitor who asked for no viewing is greeted with the viewing arm",
    );
  });

  test("a student who chose a viewing time is still told about the viewing", async () => {
    pending.rememberPendingSave(ROOM);
    const said = await greeting(`/login?next=%2Fproperties%2F${ROOM}`, false);
    assert.equal(
      said,
      "Log in to ask for this viewing.",
      "the saving arm displaced an arm that was already there, so a student" +
        " mid-booking is told about the wrong thing",
    );
  });
});

describe("D. the arrival claims it, inside the provider's own load", () => {
  /* Last in the file on purpose: this is the only test that signs a student
     in, and the client keeps that session in memory for the rest of the run. */
  test("a student's profile arriving saves the room they pressed", async () => {
    if (!lib.supabase) {
      assert.fail("the client is unconfigured, so no session can arrive");
      return;
    }
    pending.rememberPendingSave(ROOM);
    const view = await render(mount("/dashboard", h("div", null, "landed")));
    try {
      await React.act(async () => {
        await lib.supabase!.auth.setSession({
          access_token: jwt(STUDENT),
          refresh_token: "rn-keep-fictional-refresh",
        });
      });
      await settle(40);
      assert.deepEqual(
        claims().map((r) => r.url.replace(/^.*\/api/, "/api")),
        [`/api/saved/${ROOM}`],
        "the provider loaded the student's saved rooms without claiming the" +
          " one they pressed, so the list they are about to read is empty",
      );
      assert.ok(
        seen.some((r) => r.method === "GET" && /\/api\/saved$/.test(r.url)),
        "the saved list was never asked for, so this test proved nothing about" +
          " the order the two happen in",
      );
    } finally {
      await React.act(async () => {
        await lib.supabase!.auth.signOut();
      });
      view.cleanup();
    }
  });
});

/** A fictional, unsigned token with a far-future expiry, for setSession. */
function jwt(sub: string): string {
  const part = (o: unknown) =>
    Buffer.from(JSON.stringify(o))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  return [
    part({ alg: "HS256", typ: "JWT" }),
    part({
      sub,
      aud: "authenticated",
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365,
      iat: Math.floor(Date.now() / 1000),
    }),
    "rn-keep-not-a-real-signature",
  ].join(".");
}
