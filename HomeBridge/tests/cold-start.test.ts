// =============================================================================
// RN-COLD. WHAT A READER IS TOLD WHEN THE API IS SLOW, DEAD, OR HAS NOTHING TO
// SHOW, AND WHICH OF THE TWO PLACEHOLDER SENTENCES THEY GET.
//
// MEASURED FIRST, IN A BROWSER, AND THE BRIEF'S PREMISE DID NOT SURVIVE IT.
// Headless Chromium over the DevTools protocol against the served production
// build on 127.0.0.1:4331, with every /api request held open by the harness
// (make-it-work/cold-evidence/):
//
//   API held 75 s   at 1, 5, 20 and 60 s the browse page shows its heading,
//                   its subtitle, its filter panel, a role="status"
//                   aria-live="polite" region reading "Finding your next
//                   home…" and a spinning .spinner reading "Loading
//                   RabbitNest…". It is not blank for a single one of those
//                   sixty seconds. Nothing times out. The cards arrive 75 s in.
//   API refusing    "Search unavailable" in the same live region, and in a
//                   role="alert" the words "Failed to fetch", which is
//                   CHROME'S TypeError and not a sentence anybody wrote.
//
// So the product waits well and fails badly, and the two things this file pins
// are the two that were wrong.
//
//   1. THE SENTENCE FOR AN OUTAGE. `api()` let a network-level rejection out
//      untouched and `message()` put the browser's own wording in front of a
//      student: "Failed to fetch" in Chrome, "Load failed" in Safari,
//      "NetworkError when attempting to fetch resource" in Firefox.
//
//   2. THE TWO PLACEHOLDER SENTENCES. public/room.svg DRAWS the words
//      "Property photos coming soon". A browse card with no photograph passed
//      src={images[0]?.image_url || "/room.svg"}, a truthy string, so the
//      placeholder kept the caller's alt and a screen reader was told
//      "Private room interior" - the same words as a card that really has a
//      photograph. The listing gallery, which passes no src at all, said
//      "Property photo unavailable", which is the sentence for a photograph
//      that exists and would not load.
//
// WHAT THIS FILE DOES NOT PIN. It is jsdom: no layout, no viewport, no voice.
// It cannot tell how long anything took, cannot see the spinner turn, and has
// never heard anything. The timings above are from the browser run and are
// guarded by nothing here. There is no assert.match against a client source
// file anywhere in this file; the placeholder's sentence is read out of
// public/room.svg, which is the FILE A BROWSER DRAWS, and compared with the
// alt text of a rendered element.
// =============================================================================
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement as h, type ReactElement, type ReactNode } from "react";
import { render, closeDom } from "./dom-harness";

/** The sentence the placeholder draws, taken out of the asset a browser
 *  fetches. If the drawing's words change, every assertion below moves with
 *  them, which is the point: the two must not drift apart again. */
const DRAWN = (() => {
  const svg = readFileSync(new URL("../public/room.svg", import.meta.url), "utf8");
  const m = svg.match(/<text[^>]*>([^<]*)<\/text>/);
  assert.ok(m, "public/room.svg draws no <text> at all");
  return m[1].trim();
})();
const PLACEHOLDER_SRC = "/room.svg";

const LANDLORD = "44444444-0000-4000-8000-000000000001";
const id = (n: number) =>
  `${String(n).padStart(8, "0")}-0000-4000-8000-000000000002`;
function listing(n: number, images: number, extra: Record<string, unknown> = {}) {
  return {
    id: id(n),
    landlord_id: LANDLORD,
    title: `Fictional cold room ${n}`,
    description: "A sufficiently detailed fictional listing description.",
    city: "Hamilton",
    province: "Ontario",
    university: "McMaster University",
    address: `${n} Fictional Cold Street`,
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
    property_images: Array.from({ length: images }, (_, i) => ({
      id: `${id(n)}-${i}`,
      image_url: `https://photos.fictional.invalid/${id(n)}/photo-${i}.jpg`,
    })),
    ad_prices: [],
    ...extra,
  };
}

type Lib = {
  AuthProvider: (p: { children?: ReactNode }) => ReactElement | null;
  api: (path: string, options?: RequestInit) => Promise<unknown>;
};
type Components = {
  Layout: (p: { children?: ReactNode }) => ReactElement | null;
  PropertyCard: (p: { property: unknown }) => ReactElement | null;
};
type Notifications = {
  NoticesProvider: (p: { children?: ReactNode }) => ReactElement | null;
};
type Public = { Browse: () => ReactElement | null };
type Gallery = { PropertyGallery: (p: { property: unknown }) => ReactElement | null };

let lib: Lib;
let components: Components;
let notifications: Notifications;
let pub: Public;
let gallery: Gallery;
let router: typeof import("react-router-dom");
let realFetch: typeof fetch;

/** The transport this file installs by default: a browse page that answers. */
function answering(rows: unknown[]) {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(
      typeof input === "string" ? input : ((input as Request).url ?? input),
    );
    const body = url.includes("/api/properties")
      ? rows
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

before(async () => {
  realFetch = globalThis.fetch;
  answering([]);
  (globalThis as Record<string, unknown>).__RN_CLIENT_ENV__ = {
    VITE_SUPABASE_URL: "http://127.0.0.1:54321",
    VITE_SUPABASE_ANON_KEY: "fictional-anon-key-for-the-render",
    VITE_API_URL: "",
  };
  const { client } = await import("./dom-harness");
  router = await import("react-router-dom");
  lib = await client<Lib>("lib.tsx");
  components = await client<Components>("components.tsx");
  notifications = await client<Notifications>("notifications.tsx");
  pub = await client<Public>("public-pages.tsx");
  gallery = await client<Gallery>("property-gallery.tsx");
});
after(() => {
  globalThis.fetch = realFetch;
  closeDom();
});

function page(route: string, element: ReactElement): ReactElement {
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
          h(router.Routes, null, h(router.Route, { path: "*", element })),
        ),
      ),
    ),
  );
}
const settle = async (ms = 60) => {
  const React = await import("react");
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
};

// -----------------------------------------------------------------------------
test("A. a card with no photograph is named with the sentence the placeholder draws", async (t) => {
  answering([]);
  const view = await render(
    page("/browse", h(components.PropertyCard, { property: listing(1, 0) })),
  );
  try {
    const img = view.root.querySelector(".property-card img");
    assert.ok(img, "the card rendered no image element at all");
    const src = img.getAttribute("src") ?? "";
    const alt = img.getAttribute("alt") ?? "";

    await t.test("it really is the placeholder and not a photograph", () => {
      assert.equal(
        src,
        PLACEHOLDER_SRC,
        `a listing with no photographs drew ${src}`,
      );
    });

    await t.test("and its alt text is the drawing's own words", () => {
      assert.equal(
        alt,
        DRAWN,
        `public/room.svg draws "${DRAWN}" and a screen reader is told ` +
          `"${alt}". One element, two different sentences.`,
      );
    });

    await t.test("so it does not claim a photograph of the room", () => {
      assert.doesNotMatch(
        alt,
        /interior/i,
        `the placeholder is announced as "${alt}", which describes a room ` +
          `nobody has photographed`,
      );
      assert.doesNotMatch(
        alt,
        /unavailable/i,
        `"unavailable" is the sentence for a photograph that exists and ` +
          `would not load; this listing has none at all`,
      );
    });
  } finally {
    view.cleanup();
  }
});

// -----------------------------------------------------------------------------
test("B. a card that HAS a photograph keeps the sentence its caller wrote", async () => {
  answering([]);
  const view = await render(
    page("/browse", h(components.PropertyCard, { property: listing(2, 1) })),
  );
  try {
    const img = view.root.querySelector(".property-card img");
    assert.ok(img);
    assert.notEqual(
      img.getAttribute("src"),
      PLACEHOLDER_SRC,
      "a listing with a photograph drew the placeholder",
    );
    /* The negative half of case A. A guard that made every card say the
       placeholder's sentence would pass A and be worse than the defect. */
    assert.notEqual(
      img.getAttribute("alt"),
      DRAWN,
      `a card showing a real photograph announced it as "${DRAWN}"`,
    );
    assert.match(
      img.getAttribute("alt") ?? "",
      /Private room/,
      "a real photograph lost the description its caller passed",
    );
  } finally {
    view.cleanup();
  }
});

// -----------------------------------------------------------------------------
test("C. a listing with no photographs says the same thing in its gallery", async () => {
  answering([]);
  const view = await render(
    page("/properties/x", h(gallery.PropertyGallery, { property: listing(3, 0) })),
  );
  try {
    /* Scoped to the gallery. The site chrome carries images of its own, and
       the first img on the page is the wordmark in the header. */
    const img = view.root.querySelector(".property-gallery img");
    assert.ok(img, "the gallery rendered no image element");
    assert.equal(img.getAttribute("src"), PLACEHOLDER_SRC);
    assert.equal(
      img.getAttribute("alt"),
      DRAWN,
      `the browse card and the listing gallery must not tell a reader two ` +
        `different things about the same absent photograph`,
    );
  } finally {
    view.cleanup();
  }
});

// -----------------------------------------------------------------------------
test("D. a photograph that exists and will not load is still 'unavailable'", async () => {
  answering([]);
  const view = await render(
    page("/browse", h(components.PropertyCard, { property: listing(4, 1) })),
  );
  try {
    const img = view.root.querySelector(".property-card img") as HTMLImageElement;
    assert.ok(img);
    const React = await import("react");
    await React.act(async () => {
      img.dispatchEvent(new view.window.Event("error"));
    });
    const after = view.root.querySelector(".property-card img");
    assert.equal(
      after?.getAttribute("src"),
      PLACEHOLDER_SRC,
      "a broken photograph did not fall back to the placeholder",
    );
    assert.match(
      after?.getAttribute("alt") ?? "",
      /unavailable/i,
      `a photograph that was promised and did not arrive was announced as ` +
        `"${after?.getAttribute("alt")}". The two cases are not the same ` +
        `fact and must not collapse into one sentence.`,
    );
  } finally {
    view.cleanup();
  }
});

// -----------------------------------------------------------------------------
test("E. an API that cannot be reached is reported in the product's own words", async (t) => {
  const browserWordings = [
    "Failed to fetch", // Chrome
    "Load failed", // Safari
    "NetworkError when attempting to fetch resource", // Firefox
  ];
  try {
    for (const wording of browserWordings) {
      globalThis.fetch = (async () => {
        throw new TypeError(wording);
      }) as typeof fetch;
      await t.test(`not "${wording}"`, async () => {
        const thrown = await lib
          .api("/properties")
          .then(() => null, (e: unknown) => e);
        assert.ok(thrown instanceof Error, "api() resolved on a dead network");
        assert.notEqual(
          thrown.message,
          wording,
          `the browser's own TypeError reached a student unaltered`,
        );
        assert.match(
          thrown.message,
          /RabbitNest could not reach its API/,
          `a dead network produced "${thrown.message}"`,
        );
      });
    }
  } finally {
    answering([]);
  }
});

// -----------------------------------------------------------------------------
test("F. while the API has not answered, the page says so and keeps saying so", async () => {
  /* The browser run held /api open for 75 s and read this same region at 1, 5,
     20 and 60 s. jsdom cannot measure a second, so what is pinned here is that
     the region EXISTS, is a live region, and carries words before any answer
     arrives. A page that went blank while it waited would fail this. */
  let release: () => void = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  globalThis.fetch = (async () => {
    await held;
    return new Response("[]", {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const view = await render(page("/browse", h(pub.Browse)));
  try {
    await settle(40);
    const live = Array.from(
      view.root.querySelectorAll('[role="status"],[role="alert"],[aria-live]'),
    ).map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim());
    const whole = live.join(" | ");
    assert.ok(
      live.length > 0,
      "nothing on the waiting page is a live region, so a screen reader is " +
        "told nothing at all while the API is cold",
    );
    assert.match(
      whole,
      /Finding your next home/,
      `the waiting page's live regions said "${whole}"`,
    );
    assert.ok(
      view.root.querySelector(".spinner"),
      "a waiting page with no spinner is a page that looks finished and empty",
    );
    assert.equal(
      view.root.querySelectorAll(".property-card").length,
      0,
      "cards were drawn before any answer arrived",
    );
  } finally {
    release();
    await settle(20);
    view.cleanup();
    answering([]);
  }
});
