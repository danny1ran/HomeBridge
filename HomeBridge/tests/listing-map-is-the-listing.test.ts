/* THE MAP ON A LISTING PAGE DRAWS THAT LISTING, and nothing else.
 *
 * RN-FOREIGN exercised the product against the only data in the catalogue
 * that this work did not create: the fifteen `is_demo` rows the owner's own
 * `scripts/seed.ts` inserts. All fifteen carry `latitude` null, because that
 * script destructures latitude and longitude away before the upsert and the
 * rows predate `003_coordinates.sql`.
 *
 * The listing page drew a pin for every one of them anyway. `public-pages.tsx`
 * passed `demoProperties` to PropertyMap whenever the row was is_demo, and
 * that is a constant in `shared/demo.ts`, not the catalogue:
 *
 *   - it holds 25 homes where the seed script inserts 15, so ten of the pins
 *     a student could click were listings no database has ever held, and
 *     "Show home details" on one of them navigated to a 404;
 *   - every one of its rows carries a coordinate, so a row the database
 *     records with no pin was drawn at a point regardless, which is the
 *     claim `007_pin_required.sql` was added to stop a listing making.
 *
 * The suite that existed when this was found passed 1011 of 1011 both before
 * and after the fix, so these are the assertions that were missing rather
 * than assertions that moved. They are made against a rendered page, because
 * the defect is in what a reader is given and not in what a file spells: the
 * sentence "Explore the surrounding area" was in the source the whole time
 * and nothing asserted it, and the dataset substitution is a prop and not a
 * sentence, so no source-text pin could have seen it at all.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-foreign-test-anon-key",
  VITE_API_URL: "",
};

/* jsdom ships no ResizeObserver and leaflet needs one. Stubbed, not reported:
   nothing here asserts anything about resizing, and the same stub is in
   tests/city-one-question.test.ts for the same reason. */
class UnobservedResize {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as Record<string, unknown>).ResizeObserver ??= UnobservedResize;

const { renderPage, text } = await import("./rendered-text");
const { closeDom } = await import("./dom-harness");
const React = await import("react");

/* This file renders leaflet under jsdom, and a process that has imported
   leaflet under jsdom does not exit on its own. Tracked and taken at the end,
   exactly as tests/bookable-time.test.ts and tests/city-one-question.test.ts
   do. */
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

/** One of the owner's fifteen, as his seed script leaves it: active, is_demo,
 *  and with no pin. Fictional, and the id is his own demo id for that row. */
const OWNER_ROW = {
  id: "00000000-0000-4000-8000-000000000004",
  landlord_id: "00000000-0000-4000-8000-000000000099",
  title: "The Hamilton shared home",
  description:
    "A fictional shared room in the Westdale area of Hamilton. This sample is for demonstrating RabbitNest only; it is not a real rental.",
  city: "Hamilton",
  province: "Ontario",
  university: "McMaster University",
  address: "Fictional 4 Sample Lane · Westdale (not a real address)",
  monthly_rent: 750,
  room_type: "Shared room",
  bedrooms: 1,
  bathrooms: 1,
  amenities: ["Wi-Fi", "Laundry"],
  available_from: "2027-01-01",
  status: "active",
  is_demo: true,
  created_at: "2026-11-04T12:00:00Z",
  latitude: null,
  longitude: null,
  property_images: [],
  ad_prices: [],
};

let realFetch: typeof globalThis.fetch;
let asked: string[] = [];

/** Answers only what the listing page asks for, with the row given. */
function answering(row: Record<string, unknown>) {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const href =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const path = href.replace(/^.*\/api/, "");
    asked.push(path);
    let body: unknown = [];
    if (/\/owner$/.test(path))
      body = { given_name: "Demo", member_since: "2026-12-01", active_listings: 9 };
    else if (/\/slots$/.test(path)) body = [];
    else if (/^\/properties\/[0-9a-f-]+$/.test(path)) body = row;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

async function listingPage(row: Record<string, unknown>) {
  asked = [];
  answering(row);
  const view = await renderPage(
    "public-pages.tsx",
    "PropertyDetails",
    `/properties/${row.id}`,
    "/properties/:id",
  );
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, 120));
  });
  return view;
}

before(() => {
  realFetch = globalThis.fetch;
});
after(() => {
  globalThis.fetch = realFetch;
  closeDom();
  setTimeout(() => process.exit(failed ? 1 : 0), 2000).unref();
});

describe("A. the owner's own demo row, which has no pin", () => {
  check("the page is the listing it was asked for, not the not-found arm", async () => {
    const view = await listingPage(OWNER_ROW);
    try {
      assert.equal(
        view.root.querySelector("h1")?.textContent,
        "The Hamilton shared home",
      );
      assert.ok(
        asked.includes("/properties/00000000-0000-4000-8000-000000000004"),
        `the page asked for its row; it asked for ${JSON.stringify(asked)}`,
      );
    } finally {
      view.cleanup();
    }
  });

  check("no pin is drawn, because the row holds no coordinate", async () => {
    const view = await listingPage(OWNER_ROW);
    try {
      assert.equal(
        view.root.querySelectorAll(".leaflet-marker-icon").length,
        0,
        "a row with latitude null was drawn at a point on the map",
      );
    } finally {
      view.cleanup();
    }
  });

  check("and the page says so, in words a reader is given", async () => {
    const view = await listingPage(OWNER_ROW);
    try {
      const said = text(view);
      assert.ok(
        said.includes("No pin yet."),
        "a pinless listing's Location section does not say that it has no pin",
      );
      assert.ok(
        !said.includes("This sample pin is approximate"),
        "a listing with no pin still calls an absent pin approximate",
      );
      assert.ok(
        !said.includes("Location provided by the property owner"),
        "a listing with no pin says the owner provided its location",
      );
    } finally {
      view.cleanup();
    }
  });

  check(
    "no home other than this one is offered, so no marker can open a 404",
    async () => {
      const view = await listingPage(OWNER_ROW);
      try {
        const titles = Array.from(
          view.root.querySelectorAll(".leaflet-marker-icon"),
        ).map((m) => m.getAttribute("title") ?? "");
        assert.deepEqual(
          titles.filter((t) => t && !t.includes("The Hamilton shared home")),
          [],
          `the map offered homes the page was never asked about: ${JSON.stringify(titles)}`,
        );
        /* The ten that used to appear. None of them is a row any database
           holds: shared/demo.ts rows 16 to 25 exist in code only, and the
           owner's seed script inserts fifteen. */
        const said = text(view);
        for (const phantom of [
          "York University Heights garden room",
          "Jane and Finch shared flat",
          "Kensington Market room",
          "Westdale village room",
          "Uptown Waterloo studio",
        ])
          assert.ok(
            !said.includes(phantom),
            `the page named "${phantom}", which no database holds`,
          );
      } finally {
        view.cleanup();
      }
    },
  );
});

describe("B. the same row once somebody places a pin on it", () => {
  const pinned = { ...OWNER_ROW, latitude: 43.262, longitude: -79.902 };

  check("exactly one pin is drawn, and it is this listing's", async () => {
    const view = await listingPage(pinned);
    try {
      const markers = Array.from(
        view.root.querySelectorAll(".leaflet-marker-icon"),
      ).map((m) => m.getAttribute("title") ?? "");
      /* City markers carry a city name and are not listing pins; the listing
         pins are the ones that name a listing. */
      const homes = markers.filter((t) => t.includes("The Hamilton shared home"));
      assert.equal(
        homes.length,
        1,
        `one listing, one pin; the map drew ${JSON.stringify(markers)}`,
      );
    } finally {
      view.cleanup();
    }
  });

  check("and the sentence changes to the one about a sample pin", async () => {
    const view = await listingPage(pinned);
    try {
      const said = text(view);
      assert.ok(said.includes("This sample pin is approximate"));
      assert.ok(!said.includes("No pin yet."));
    } finally {
      view.cleanup();
    }
  });

  check("a pinned listing that is NOT a sample names its owner instead", async () => {
    const view = await listingPage({ ...pinned, is_demo: false });
    try {
      const said = text(view);
      assert.ok(said.includes("Location provided by the property owner"));
      assert.ok(!said.includes("This sample pin is approximate"));
      assert.ok(!said.includes("No pin yet."));
    } finally {
      view.cleanup();
    }
  });
});
