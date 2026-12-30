/* The front door, as a rendered page, and where its controls actually go.
 *
 * WHAT THIS PINS, AND WHY IT IS NOT A COPY TEST WITH EXTRA STEPS
 *
 * A round reported that the home page "has no search box, and its primary call
 * to action, its five campus cards and all but a footer link point at the map,
 * which cannot show a real listing". Half of that is right. Driven headless on
 * the served production build at 390x844 and 1440x900, the home page has zero
 * text inputs, the five campus cards do go to /map?city=, and the only
 * home-page link to /browse is in the footer.
 *
 * The inference from it is wrong, and this file exists so that nobody acts on
 * it. Measured on the served build:
 *
 *   /map                151 listing links, 2 map markers
 *   /map?city=Hamilton  137 listing links, 30 markers
 *   /browse               6 listing links
 *
 * All three carry the same eight filter fields. On /map the panel is collapsed
 * to 0px, opacity 0, aria-hidden and inert at both widths until "Filters" is
 * pressed; on /browse it is visibility:hidden at 390px and open on arrival at
 * 1440px. A first pass of this measurement counted the map's eight fields as
 * visible because it read each field's own computed style and not its
 * ancestors'; that was wrong and is corrected here.
 *
 * The /map route's list is built from the API with no pin test anywhere in it
 * (client/src/v7-pages.tsx builds `homes`, then `cityHomes`; `hasMapPin` is
 * used only to COUNT what the map pane cannot draw, and to say so in words).
 * So the map page is the product's strongest search surface and not its
 * weakest: the empty map is the owner's Gate B item, and it bounds the pane,
 * not the page. Re-pointing the primary call to action or the campus cards at
 * /browse would take a student from 137 to 151 filterable listings down to 6,
 * and would be a regression dressed as a fix.
 *
 * So the invariants worth holding are about DESTINATIONS, not about which of
 * the two listing surfaces wins:
 *
 *   1. the hero keeps a link to a listing surface that is not scoped to one
 *      city, so "show me everything" is reachable without scrolling to the
 *      footer, and that link names the homes rather than only the map pane;
 *   2. every campus card still carries its city to a listing surface, so a
 *      broad re-point cannot quietly drop the scope the card advertised;
 *   3. the footer keeps both listing surfaces.
 *
 * This is a DOM, not a browser: read tests/dom-harness.ts for what it cannot
 * do. There is no layout here, so nothing in this file knows what is above the
 * fold or how large a control is; those were measured in a browser. No
 * assertion here reads a source file.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactElement, type ReactNode } from "react";
import { render, accessibleName, closeDom } from "./dom-harness";
import { demoProperties } from "../shared/demo";

type Landing = {
  LandingV7: (props: {
    homes: typeof demoProperties;
    demo: boolean;
    support?: ReactNode;
  }) => ReactElement | null;
};
type Lib = { AuthProvider: (props: { children?: ReactNode }) => ReactElement | null };
type Components = { Layout: (props: { children?: ReactNode }) => ReactElement | null };
type Notifications = { NoticesProvider: (props: { children?: ReactNode }) => ReactElement | null };

let landing: Landing;
let lib: Lib;
let components: Components;
let notifications: Notifications;
let router: typeof import("react-router-dom");

before(async () => {
  const mod = await import("./dom-harness");
  landing = await mod.client<Landing>("landing-v7.tsx");
  lib = await mod.client<Lib>("lib.tsx");
  components = await mod.client<Components>("components.tsx");
  notifications = await mod.client<Notifications>("notifications.tsx");
  router = await import("react-router-dom");
});

after(() => closeDom());

/** The home page inside the providers main.tsx gives it, so the header and the
 *  footer are rendered too and their links can be read. */
function home(): ReactElement {
  return h(
    router.MemoryRouter,
    { initialEntries: ["/"] },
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
              path: "*",
              element: h(landing.LandingV7, { homes: demoProperties, demo: true }),
            }),
          ),
        ),
      ),
    ),
  );
}

/** A destination that answers "show me rooms": either listing surface, with or
 *  without a query. The saved tab is not one: it lists what this person already
 *  kept, which for somebody who has just landed is nothing. */
function listingSurface(href: string): "every home" | "scoped" | null {
  const [path, query = ""] = href.split("?");
  if (path !== "/map" && path !== "/browse") return null;
  const params = new URLSearchParams(query);
  if (params.get("tab") === "saved") return null;
  return [...params.keys()].some((k) => k !== "sort" && k !== "tab")
    ? "scoped"
    : "every home";
}

const hrefs = (root: ParentNode, selector: string) =>
  [...root.querySelectorAll(selector)].map((a) => a.getAttribute("href") ?? "");

describe("the front door reaches a surface that can answer a searching student", () => {
  test("the hero keeps one link to every home, and names the homes", async () => {
    const view = await render(home());
    try {
      const hero = view.root.querySelector(".v7-hero");
      assert.ok(hero, "the hero did not render, so nothing below is meaningful");
      const toEverything = [...hero.querySelectorAll("a[href]")].filter(
        (a) => listingSurface(a.getAttribute("href") ?? "") === "every home",
      );
      assert.ok(
        toEverything.length >= 1,
        "the hero has no link to a listing surface holding every home. The " +
          "only other home-page route to one is the footer, which a student " +
          "reaches by scrolling past the whole page. Hero links: " +
          JSON.stringify(hrefs(hero, "a[href]")),
      );
      for (const link of toEverything) {
        const name = accessibleName(link);
        assert.match(
          name,
          /home|room|listing|rental/i,
          `the hero's link to ${link.getAttribute("href")} is named ${JSON.stringify(name)}. ` +
            "That page lists every active home and the map pane beside the " +
            "list can draw only the pinned ones (151 listed, 2 drawn, " +
            "measured). A name that mentions only the map tells a student the " +
            "page is the part of it that cannot show them most of the homes.",
        );
      }
    } finally {
      view.cleanup();
    }
  });

  test("every campus card carries its city to a listing surface", async () => {
    const view = await render(home());
    try {
      const cards = [...view.root.querySelectorAll("a.v7-city-card")];
      assert.ok(cards.length > 0, "the campus cards did not render");
      for (const card of cards) {
        const href = card.getAttribute("href") ?? "";
        assert.equal(
          listingSurface(href),
          "scoped",
          `the campus card ${JSON.stringify(accessibleName(card).slice(0, 40))} ` +
            `points at ${JSON.stringify(href)}. A card that advertises one ` +
            "city must land on that city's homes: sending it to an unscoped " +
            "list throws away the only thing the card promised.",
        );
        assert.ok(
          new URLSearchParams(href.split("?")[1] ?? "").get("city"),
          `the campus card points at ${JSON.stringify(href)}, which carries no city`,
        );
      }
    } finally {
      view.cleanup();
    }
  });

  test("the footer keeps both listing surfaces", async () => {
    const view = await render(home());
    try {
      const footer = view.root.querySelector("footer");
      assert.ok(footer, "the footer did not render");
      const paths = hrefs(footer, "a[href]").map((href) => href.split("?")[0]);
      assert.ok(paths.includes("/browse"), "the footer lost its link to /browse");
      assert.ok(paths.includes("/map"), "the footer lost its link to /map");
    } finally {
      view.cleanup();
    }
  });

  test("no control on the front door leads toward rooms by a dead route", async () => {
    const view = await render(home());
    try {
      const everywhere = hrefs(view.root, "a[href^='/']");
      const known = new Set([
        "/", "/map", "/browse", "/start", "/login", "/register", "/dashboard",
        "/about", "/safety", "/privacy", "/landlords", "/bookings", "/saved",
        "/messages", "/settings",
      ]);
      for (const href of everywhere) {
        const path = href.split("?")[0];
        assert.ok(
          known.has(path) || path.startsWith("/u/") || path.startsWith("/properties/"),
          `the home page links ${JSON.stringify(href)}, which is not a route ` +
            "the product serves",
        );
      }
      assert.ok(
        everywhere.some((href) => listingSurface(href) !== null),
        "the home page links no listing surface at all",
      );
    } finally {
      view.cleanup();
    }
  });
});
