/* HOW MANY OF THE HOMES THE PRODUCT HAS CAN A STUDENT ON /browse ACTUALLY REACH.
 *
 * MEASURED FIRST IN A BROWSER, not here. Headless Chromium over the DevTools
 * protocol at 390x844 and 1440x900 against the served production build, with
 * 271 invented active listings in a local Supabase, clicking only controls a
 * student can see and never typing an address:
 *
 *   /browse                        6 cards at rest, 6 after scrolling to the
 *                                  bottom, 34 pages, 200 homes REACHED by
 *                                  pressing Next 33 times
 *   /browse?city=Hamilton          6 at rest, 33 pages, 197 reached of 197
 *   /browse?room_type=Private+room 6 at rest, 34 pages, 200 reached of 250
 *
 * So SIX IS A PAGE AND THE PAGE TURNS, and the page says so in three places at
 * once: "200 homes to explore", "Showing 1-6 of 200 homes", "Page 1 of 34".
 * Nothing is lost to the layout. Raw captures in make-it-work/reach-evidence.
 *
 * WHAT IS LOST IS LOST ON THE SERVER AND SAID NOWHERE. GET /api/properties ends
 * in .limit(200) and publishes no total, so with 271 active homes the route
 * answers exactly 200 rows and the page prints 200 as though it were the whole
 * answer. 71 homes are unreachable by any control, and no sentence on the page
 * mentions them. THAT DEFECT IS NOT GUARDED BY THIS FILE and it is not guarded
 * anywhere: the cap is a number on a PostgREST query and the only honest test
 * of it needs a database with more than 200 rows in it, which this harness has
 * none of. It is written up in ROUND-REACH.md with its measurement, and the
 * line it lives on is the owner's.
 *
 * WHAT THESE TESTS DO. They render the real Browse page against a stubbed
 * transport and press its real controls, so what is asserted is what React
 * produced. NO ASSERTION READS A SOURCE FILE. There are four:
 *
 *   A  every home the route sends is reachable by pressing Next alone
 *   B  the default page is SIX, which is the quiet change RN-VIEWPORT's probe
 *      P2 made from 6 to 15 and watched pass all 822 tests in this repository
 *   C  the page publishes the size of the answer and the student's place in it
 *   D  and it does not pretend there is a second page when there is not
 *
 * WHAT THEY CANNOT DO, and it is the larger half. This is jsdom: no layout, so
 * nothing here knows whether a student can see the Next control, whether it
 * fits, or where on the screen it sits. Those were measured in Chromium at two
 * widths, above. The transport is this file's; the component tree, the
 * product's own api(), its router and its pager are the product's. And nothing
 * here can see the server's row cap, for the reason given four paragraphs up.
 */
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-reach-test-anon-key",
  VITE_API_URL: "",
};

const { render, client, closeDom } = await import("./dom-harness");

const LANDLORD = "44444444-7777-4888-8999-eeeeeeeeeeee";

/** An invented listing. Nothing about it is a real person or a real address. */
const home = (n: number) => ({
  id: `55555555-7777-4888-8999-${String(n).padStart(12, "0")}`,
  landlord_id: LANDLORD,
  title: `Fictional reach room ${n}`,
  description: "A sufficiently detailed fictional listing description.",
  city: "Hamilton",
  province: "Ontario",
  university: "McMaster University",
  address: `${n} Fictional Reach Row`,
  monthly_rent: 700 + n,
  room_type: "Private room",
  bedrooms: 1,
  bathrooms: 1,
  available_from: "2027-02-01",
  amenities: ["Wi-Fi"],
  status: "active",
  is_demo: false,
  created_at: `2026-12-01T00:00:${String(n % 60).padStart(2, "0")}.000Z`,
  latitude: 43.2609,
  longitude: -79.9192,
  property_images: [],
  ad_prices: [],
});

let answer: ReturnType<typeof home>[] = [];

function stubTransport() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(
      typeof input === "string" ? input : ((input as Request).url ?? input),
    );
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    if (url.includes("/api/properties")) return json(answer);
    if (url.includes("/auth/v1")) return json({ data: { session: null } });
    return json({ error: `no stub for ${url}` }, 500);
  }) as typeof fetch;
}

type Page = { Browse: () => unknown };
let React: typeof import("react");
let pages: Page;
let router: typeof import("react-router-dom");
type Wrapper = (p: { children?: unknown }) => unknown;
let providers: {
  AuthProvider: Wrapper;
  NoticesProvider: Wrapper;
  Layout: Wrapper;
};

before(async () => {
  stubTransport();
  React = await import("react");
  router = await import("react-router-dom");
  pages = await client<Page>("public-pages.tsx");
  const lib = await client<{ AuthProvider: Wrapper }>("lib.tsx");
  const notices = await client<{ NoticesProvider: Wrapper }>("notifications.tsx");
  const components = await client<{ Layout: Wrapper }>("components.tsx");
  providers = {
    AuthProvider: lib.AuthProvider,
    NoticesProvider: notices.NoticesProvider,
    Layout: components.Layout,
  };
});
after(() => closeDom());
beforeEach(() => stubTransport());

const settle = async (ticks = 6) => {
  for (let i = 0; i < ticks; i++)
    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
};

/** The Browse page inside the providers main.tsx gives it. */
async function browse(path = "/browse") {
  const h = React.createElement;
  const view = await render(
    h(
      router.MemoryRouter,
      { initialEntries: [path] } as never,
      h(
        providers.AuthProvider as never,
        null,
        h(
          providers.NoticesProvider as never,
          null,
          h(
            providers.Layout as never,
            null,
            h(
              router.Routes,
              null,
              h(router.Route, {
                path: "*",
                element: h(pages.Browse as never),
              } as never),
            ),
          ),
        ),
      ),
    ) as never,
  );
  await settle();
  return view;
}

/** The DISTINCT homes a student can press on this page. A card carries three
 *  links to the same room (its cover, its title and its "View" control), so a
 *  raw link count is three times the card count and is not a count of homes. */
const cardHrefs = (root: ParentNode) => [
  ...new Set(
    [...root.querySelectorAll("a[href^='/properties/']")].map((a) =>
      a.getAttribute("href"),
    ),
  ),
];

const textOf = (root: ParentNode, selector: string) =>
  (root.querySelector(selector)?.textContent ?? "").replace(/\s+/g, " ").trim();

/** The visible Next control, or null. Found by its own words, the way a
 *  student finds it, and not by a class name this round could rename. */
function nextControl(root: ParentNode): HTMLButtonElement | null {
  for (const b of [...root.querySelectorAll("button")])
    if (/^next\b/i.test((b.textContent ?? "").replace(/\s+/g, " ").trim()))
      return b as HTMLButtonElement;
  return null;
}

describe("A. every home the product sends is reachable by pressing what is on the page", () => {
  test("forty-three homes, and a student reaches all forty-three", async () => {
    answer = Array.from({ length: 43 }, (_, i) => home(i + 1));
    const view = await browse();
    try {
      const seen = new Set<string | null>();
      let presses = 0;
      for (let i = 0; i < 200; i++) {
        cardHrefs(view.root).forEach((hr) => seen.add(hr));
        const next = nextControl(view.root);
        if (!next || next.disabled) break;
        await React.act(async () => {
          next.click();
        });
        await settle(4);
        presses++;
      }
      assert.equal(
        seen.size,
        answer.length,
        `a student pressing only the controls on the page reached ${seen.size}` +
          ` of the ${answer.length} homes the route sent. A list page is the one` +
          ` surface a coordinate-free database can serve completely, so a home` +
          ` the pager cannot reach is a home nobody can read.`,
      );
      assert.equal(
        presses,
        Math.ceil(answer.length / 6) - 1,
        "the number of presses it took is not the number of pages minus one," +
          " so either a page was skipped or a page was repeated",
      );
    } finally {
      view.cleanup();
    }
  });
});

describe("B. the page a student lands on costs six homes, not fifteen", () => {
  test("with a surplus answer and no size asked for, exactly six cards render", async () => {
    answer = Array.from({ length: 43 }, (_, i) => home(i + 1));
    const view = await browse();
    try {
      assert.equal(
        cardHrefs(view.root).length,
        6,
        "the browse page's first paint rendered a different number of cards." +
          " RN-VIEWPORT measured in Chromium that six covers are fetched before" +
          " a finger moves and fifteen are too, so raising this default raises" +
          " what every arriving phone pays, and its probe P2 made exactly this" +
          " change from 6 to 15 and watched it pass all 822 tests here.",
      );
    } finally {
      view.cleanup();
    }
  });

  test("and asking for a bigger page still gets one, so this is a default and not a ceiling", async () => {
    answer = Array.from({ length: 43 }, (_, i) => home(i + 1));
    const view = await browse("/browse?size=15");
    try {
      assert.equal(
        cardHrefs(view.root).length,
        15,
        "a student who asked the page's own control for fifteen homes a page" +
          " did not get fifteen, so the control lies",
      );
    } finally {
      view.cleanup();
    }
  });
});

describe("C. the page says how big the answer is and where in it the student is", () => {
  test("the count, the range and the page number all agree with what was sent", async () => {
    answer = Array.from({ length: 43 }, (_, i) => home(i + 1));
    const view = await browse();
    try {
      const heading = textOf(view.root, ".search-results-heading strong");
      const showing = textOf(view.root, ".search-result-tools span");
      const pager = textOf(view.root, ".search-pagination span");
      const cards = cardHrefs(view.root).length;
      assert.match(
        heading,
        new RegExp(`\\b${answer.length}\\b`),
        `the page told the student "${heading}" while the route had sent` +
          ` ${answer.length} homes. A student who is shown part of an answer and` +
          ` not told the size of it is reading a truncated answer as a complete one.`,
      );
      const range = showing.match(/(\d+)\s*\D\s*(\d+)\s*of\s*(\d+)/);
      assert.ok(
        range,
        `the page published no "showing a to b of n" line at all; it said "${showing}"`,
      );
      assert.equal(Number(range![1]), 1, "the first page does not start at the first home");
      assert.equal(
        Number(range![2]),
        cards,
        "the range the page claims to be showing is not the number of cards it drew",
      );
      assert.equal(
        Number(range![3]),
        answer.length,
        "the total in the range line is not the size of the answer the route sent",
      );
      assert.match(
        pager,
        new RegExp(`\\b${Math.ceil(answer.length / 6)}\\b`),
        `the pager said "${pager}", which does not name the number of pages the` +
          ` answer needs at the size the page is actually drawing`,
      );
      const next = nextControl(view.root);
      assert.ok(next, "there are more homes than fit on one page and no Next control");
      assert.equal(next!.disabled, false, "the Next control is present and refuses to be pressed");
    } finally {
      view.cleanup();
    }
  });
});

describe("D. and it does not invent a second page", () => {
  test("four homes: four cards, no pager, no Next", async () => {
    answer = Array.from({ length: 4 }, (_, i) => home(i + 1));
    const view = await browse();
    try {
      assert.equal(cardHrefs(view.root).length, 4, "four homes did not draw four cards");
      assert.equal(
        view.root.querySelectorAll(".search-pagination").length,
        0,
        "the whole answer fits on one page and the page still offered to turn it",
      );
      assert.equal(
        nextControl(view.root),
        null,
        "there is nothing after this page and the page offers a Next anyway",
      );
    } finally {
      view.cleanup();
    }
  });
});
