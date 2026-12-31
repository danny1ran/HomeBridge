/* RN-FOREIGN probe. Not a test: it renders the product's own pages with the
 * fifteen is_demo rows read out of the local database as the ONLY catalogue,
 * and prints what each surface actually draws. No row is created anywhere.
 *
 * Run from the project root: npx tsx tests/foreign-probe.mts
 */
import { readFileSync } from "node:fs";
import { createElement as h, type ReactElement, type ReactNode } from "react";
import { render, closeDom } from "./dom-harness";

const ROWS = JSON.parse(
  readFileSync(
    new URL(
      "../../../foreign-evidence/owner-fifteen.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as Record<string, unknown>[];

const say = (...parts: unknown[]) => console.log(...parts);
const text = (el: Element | null | undefined) =>
  (el?.textContent ?? "").replace(/\s+/g, " ").trim();

let fetched: string[] = [];
function answering(rows: Record<string, unknown>[]) {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(
      typeof input === "string" ? input : ((input as Request).url ?? input),
    );
    fetched.push(url);
    const path = url.replace(/^.*\/api/, "");
    let body: unknown = null;
    if (/\/owner$/.test(path))
      // The shape public.listing_owner actually returns, read from the local
      // database for 00000000-0000-4000-8000-000000000004.
      body = { given_name: "Demo", member_since: "2026-12-01", active_listings: 9 };
    else if (/^\/properties\/[0-9a-f-]+\/slots/.test(path)) body = [];
    else if (/^\/properties\/[0-9a-f-]+$/.test(path)) {
      const id = path.split("/")[2];
      body = rows.find((r) => r.id === id) ?? null;
      if (!body)
        return new Response(JSON.stringify({ error: "Property not found." }), {
          status: 404,
          headers: { "content-type": "application/json" },
        });
      body = { ...(body as object), ad_prices: [] };
    } else if (path.startsWith("/properties")) body = rows;
    else if (path.startsWith("/saved")) body = [];
    else if (path.startsWith("/listings")) body = rows;
    else body = [];
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

const realFetch = globalThis.fetch;
answering(ROWS);
(globalThis as Record<string, unknown>).__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:54321",
  VITE_SUPABASE_ANON_KEY: "fictional-anon-key-for-the-probe",
  VITE_API_URL: "",
};

const { client } = await import("./dom-harness");
// jsdom 31 ships no ResizeObserver and leaflet needs one. A harness gap, not a
// product defect: NO TEST IN THIS REPOSITORY HAS EVER RENDERED PropertyMap.
if (typeof (globalThis as Record<string, unknown>).ResizeObserver !== "function")
  (globalThis as Record<string, unknown>).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
const router = await import("react-router-dom");
const React = await import("react");
const lib = await client<{
  AuthProvider: (p: { children?: ReactNode }) => ReactElement | null;
  configured: boolean;
}>("lib.tsx");
const components = await client<{
  Layout: (p: { children?: ReactNode }) => ReactElement | null;
}>("components.tsx");
const notifications = await client<{
  NoticesProvider: (p: { children?: ReactNode }) => ReactElement | null;
}>("notifications.tsx");
const pub = await client<Record<string, () => ReactElement | null>>(
  "public-pages.tsx",
);
const v7 = await client<Record<string, () => ReactElement | null>>(
  "v7-pages.tsx",
);
const views = await client<{
  hasMapPin: (h: unknown) => boolean;
  groupByPin: (h: unknown[]) => unknown[];
}>("listing-views.ts");

say("configured =", lib.configured, "| rows =", ROWS.length);
say(
  "hasMapPin true on",
  ROWS.filter((r) => views.hasMapPin(r)).length,
  "of",
  ROWS.length,
  "| groupByPin groups =",
  views.groupByPin(ROWS).length,
);

function page(route: string, element: ReactElement, pattern = "*"): ReactElement {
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
          h(router.Routes, null, h(router.Route, { path: pattern, element })),
        ),
      ),
    ),
  );
}
const settle = async (ms = 120) => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
};

async function surface(label: string, route: string, element: ReactElement, look: (v: Awaited<ReturnType<typeof render>>) => void, pattern = "*") {
  say("\n==================== " + label + "  [" + route + "]");
  fetched = [];
  let view;
  try {
    view = await render(page(route, element, pattern));
    await settle();
  } catch (err) {
    say("THREW WHILE RENDERING:", (err as Error).message);
    say((err as Error).stack?.split("\n").slice(0, 12).join("\n"));
    return;
  }
  try {
    look(view);
  } catch (err) {
    say("THREW WHILE INSPECTING:", (err as Error)?.stack?.split("\n").slice(0, 4).join("\n"));
  } finally {
    view.cleanup();
  }
}

// ---------------------------------------------------------------- /browse
await surface("BROWSE", "/browse", h(pub.Browse), (v) => {
  const cards = v.root.querySelectorAll(".property-card");
  say("cards drawn:", cards.length);
  const status = Array.from(v.root.querySelectorAll('[role="status"], .results-count, .subtitle'))
    .map((e) => text(e))
    .filter(Boolean);
  say("counts / status lines:", JSON.stringify(status.slice(0, 6)));
  say("first card:", text(cards[0]).slice(0, 160));
  const errs = Array.from(v.root.querySelectorAll('[role="alert"]')).map(text);
  say("alerts:", JSON.stringify(errs));
});

// ---------------------------------------------------------------- /map
await surface("MAP", "/map", h(v7.RentalsMap), (v) => {
  say("count line:", text(v.root.querySelector(".v7-map-count")));
  say("pin note:", text(v.root.querySelector(".v7-map-pin-note")));
  const chips = Array.from(
    v.root.querySelectorAll('.v7-map-cities button'),
  ).map((b) => `${text(b)}${b.getAttribute("data-unpinned") ? "[unpinned]" : ""}`);
  say("city chips:", JSON.stringify(chips));
  say("chip aria-labels:", JSON.stringify(Array.from(v.root.querySelectorAll('.v7-map-cities button[aria-label]')).map((b) => b.getAttribute("aria-label"))));
  say("list items:", v.root.querySelectorAll(".v7-map-list-item").length);
  say("map canvas present:", Boolean(v.root.querySelector(".geographic-map-canvas")));
  say("map note:", text(v.root.querySelector(".geographic-map-note")));
  say("city badges drawn:", v.root.querySelectorAll(".v7-map-city-badge").length);
  say("leaflet markers:", v.root.querySelectorAll(".leaflet-marker-icon").length);
});

// ------------------------------------------------- /properties/<demo row>
const one = ROWS[3];
await surface(
  "LISTING PAGE (owner demo row)",
  `/properties/${one.id}`,
  h(pub.PropertyDetails),
  (v) => {
    say("h1:", text(v.root.querySelector("h1")));
    say("location blurb:", text(v.root.querySelector(".rental-location-section .muted")));
    say("map canvas present:", Boolean(v.root.querySelector(".geographic-map-canvas")));
    say("map note:", text(v.root.querySelector(".listing-map-note")));
    say("leaflet markers:", v.root.querySelectorAll(".leaflet-marker-icon").length);
    const titles = Array.from(v.root.querySelectorAll(".leaflet-marker-icon")).map((m) => m.getAttribute("title"));
    say("marker titles:", JSON.stringify(titles));
    say("area select options:", JSON.stringify(Array.from(v.root.querySelectorAll(".listing-map-area option")).map(text)));
    say("listing-map-city:", text(v.root.querySelector(".listing-map-city")));
    say("booking panel:", text(v.root.querySelector("#viewing-times"))?.slice(0, 220));
    say("requests:", JSON.stringify(fetched.map((u) => u.replace(/^.*\/api/, "")).slice(0, 8)));
  },
  "/properties/:id",
);

// ---------------------------------------------------------------- home page
await surface("HOME", "/", h(pub.Home), (v) => {
  const counts = Array.from(v.root.querySelectorAll(".area-count")).map(text);
  say("city card counts:", JSON.stringify(counts));
  say("areas heading:", text(v.root.querySelector(".area-rental-results h3")));
  say("map canvas present:", Boolean(v.root.querySelector(".geographic-map-canvas")));
  say("map note:", text(v.root.querySelector(".geographic-map-note")));
  say("choice buttons:", v.root.querySelectorAll(".area-rental-choices li").length);
  say("leaflet markers:", v.root.querySelectorAll(".leaflet-marker-icon").length);
  say("html bytes:", v.root.innerHTML.length);
  say("sections:", JSON.stringify(Array.from(v.root.querySelectorAll("section")).map((s) => s.getAttribute("class")).slice(0, 14)));
});

// ------------------------------------------------- /u/mcmaster/housing
const housing = await client<Record<string, () => ReactElement | null>>(
  "features/housing/housing-page.tsx",
);
await surface(
  "HOUSING NEAR CAMPUS (McMaster, 3 of the fifteen are in Hamilton)",
  "/u/mcmaster/housing",
  h(housing.HousingPage),
  (v) => {
    const all = v.root.textContent?.replace(/\s+/g, " ") ?? "";
    say("near-campus cards:", v.root.querySelectorAll(".property-card, .housing-home-card").length);
    const headings = Array.from(v.root.querySelectorAll("h1,h2,h3")).map(text);
    say("headings:", JSON.stringify(headings.slice(0, 10)));
    for (const needle of ["homes near", "nearest", "no homes", "No homes", "within", "km"])
      if (all.includes(needle)) {
        const at = all.indexOf(needle);
        say(`  says "${needle}":`, all.slice(Math.max(0, at - 90), at + 110));
      }
    say("empty states:", JSON.stringify(Array.from(v.root.querySelectorAll(".empty, .muted")).map(text).filter(Boolean).slice(0, 6)));
  },
  "/u/:uni/housing",
);

// ------------------------------------- /browse again, but look at the pager
await surface("BROWSE PAGER", "/browse", h(pub.Browse), (v) => {
  say("cards drawn:", v.root.querySelectorAll(".property-card").length);
  const pager = v.root.querySelector(".pagination, nav[aria-label*='age'], .pager");
  say("pager present:", Boolean(pager), "|", text(pager).slice(0, 160));
  say("every button:", JSON.stringify(Array.from(v.root.querySelectorAll("button, a")).map(text).filter((t) => /page|next|previous|\d+/i.test(t)).slice(0, 12)));
});

globalThis.fetch = realFetch;
closeDom();
