/* Can it be spoken?
 *
 * A label that is written is not a label that is read. ARIA forbids an
 * accessible name on the roles it calls "generic", and a <div> with no role
 * attribute IS generic, so an aria-label on one is dropped: the attribute is
 * in the markup, the sentence is in the source, and the browser exposes a
 * nameless node. Nine containers in this product shipped that way, including
 * the only sentence that tells a reader who cannot see how to operate the map.
 * None of it is a styling defect and none of it changed a pixel.
 *
 * WHAT THESE TESTS DO: they render real components into a DOM and refuse a
 * name that sits on a role which cannot carry one, and an element that can be
 * focused and operated while having no role at all.
 *
 * WHAT THEY DO NOT DO, and it is the larger half:
 *   - They are not a screen reader. Nothing here has been heard. A name that
 *     exists is not a name that helps, and a correct role is not a sentence
 *     that arrives when a reader needs it.
 *   - jsdom has no layout, so contrast, overlap, tap-target size and the
 *     browser's own focus order are all invisible here. The focus order and
 *     the accessibility tree were measured separately in Chromium against the
 *     served production build; the log is make-it-work/listen-evidence/.
 *   - A role attribute is checked as markup. Whether a given screen reader
 *     then speaks it is not checked by anything in this repository.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h, type ReactElement, type ReactNode } from "react";
import {
  render,
  client,
  accessibleName,
  notShown,
  describe as name,
  closeDom,
} from "./dom-harness";

const here = path.dirname(fileURLToPath(import.meta.url));
const clientSrc = path.join(here, "..", "client", "src");

/* Element types that carry an accessible name of their own accord. Everything
   absent from this list computes as generic, or as presentation, and ARIA
   prohibits a name on both. Kept as a list of tags rather than a role lookup
   because that is exactly the question being asked: did the author put the
   name somewhere that can hold it. */
const CAN_BE_NAMED = new Set([
  "a",
  "area",
  "article",
  "aside",
  "audio",
  "button",
  "datalist",
  "details",
  "dialog",
  "fieldset",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "iframe",
  "img",
  "input",
  "li",
  "main",
  "menu",
  "meter",
  "nav",
  "object",
  "ol",
  "optgroup",
  "option",
  "output",
  "progress",
  "section",
  "select",
  "summary",
  "svg",
  "table",
  "tbody",
  "td",
  "textarea",
  "tfoot",
  "th",
  "thead",
  "tr",
  "ul",
  "video",
]);

/** Why this element's accessible name cannot be spoken, or "". */
function nameCannotBeSpoken(el: Element): string {
  const label = el.getAttribute("aria-label");
  const by = el.getAttribute("aria-labelledby");
  if (!(label && label.trim()) && !by) return "";
  if (el.getAttribute("role")) return "";
  if (CAN_BE_NAMED.has(el.tagName.toLowerCase())) return "";
  return (
    `${name(el)} carries ` +
    (label ? `aria-label="${label}"` : `aria-labelledby="${by}"`) +
    " on an element with no role, which computes as generic. ARIA prohibits a" +
    " name on generic, so this sentence is written and cannot be spoken." +
    ' role="group" fixes it and moves no pixel.'
  );
}

/** Why this element can be operated but has nothing to announce itself as. */
function operableWithNoRole(el: Element): string {
  const index = el.getAttribute("tabindex");
  if (index === null || Number(index) < 0) return "";
  if (el.getAttribute("role")) return "";
  if (CAN_BE_NAMED.has(el.tagName.toLowerCase())) return "";
  return (
    `${name(el)} is in the tab order with tabindex="${index}" and has no` +
    " role, so a reader who lands on it is told nothing about what it is."
  );
}

type Lib = {
  AuthProvider: (props: { children?: ReactNode }) => ReactElement | null;
};
type Components = {
  Layout: (props: { children?: ReactNode }) => ReactElement | null;
};
type Notifications = {
  NoticesProvider: (props: { children?: ReactNode }) => ReactElement | null;
};

let lib: Lib;
let components: Components;
let notifications: Notifications;
let router: typeof import("react-router-dom");

before(async () => {
  lib = await client<Lib>("lib.tsx");
  components = await client<Components>("components.tsx");
  notifications = await client<Notifications>("notifications.tsx");
  router = await import("react-router-dom");
});

after(() => {
  closeDom();
});

/** The product's own providers, the way main.tsx mounts a page. */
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

const pages: [string, string, string][] = [
  ["the sign-up page", "account-pages.tsx", "AuthPage"],
  ["the home page", "public-pages.tsx", "Home"],
  ["the about page", "public-pages.tsx", "About"],
  ["the safety page", "public-pages.tsx", "Safety"],
  ["the privacy page", "privacy-page.tsx", "Privacy"],
  ["the start page", "start-page.tsx", "StartPage"],
  ["the report page", "report-page.tsx", "ReportPage"],
  ["the landlords page", "v7-pages.tsx", "Landlords"],
  /* Added by this round, because six of the nine containers whose names were
     being dropped are not on any page the earlier sweep renders. The map page
     is still absent: it mounts Leaflet, which needs layout jsdom does not
     have. See section 3 of the round document for what that leaves uncovered. */
  ["the browse page", "public-pages.tsx", "Browse"],
  ["the messages page", "messages-page.tsx", "MessagesPage"],
  ["the not-found page", "public-pages.tsx", "NotFound"],
];

describe("A. a name that is written where it cannot be spoken", () => {
  for (const [label, file, exported] of pages) {
    test(`${label} speaks every name it writes`, async () => {
      const module = await client<Record<string, () => ReactElement | null>>(
        file,
      );
      const view = await render(page("/", h(module[exported])));
      try {
        const faults: string[] = [];
        for (const el of Array.from(
          view.root.querySelectorAll("[aria-label], [aria-labelledby]"),
        )) {
          if (notShown(view.window, el)) continue;
          const why = nameCannotBeSpoken(el);
          if (why) faults.push(why);
        }
        assert.deepEqual(
          faults,
          [],
          `${label} writes a name that is dropped:\n  ${faults.join("\n  ")}`,
        );
      } finally {
        view.cleanup();
      }
    });
  }

  test("the photograph carousel speaks both of its labelled groups", async () => {
    const { PropertyGallery } = await client<{
      PropertyGallery: (props: { property: unknown }) => ReactElement | null;
    }>("property-gallery.tsx");
    const property = {
      id: "listing-under-test",
      title: "A room in a fictional house",
      is_demo: false,
      property_images: [1, 2, 3].map((n) => ({
        id: `photo-${n}`,
        image_url: `/fictional-${n}.webp`,
      })),
    };
    const view = await render(h(PropertyGallery, { property }));
    try {
      const faults: string[] = [];
      for (const el of Array.from(
        view.root.querySelectorAll("[aria-label], [aria-labelledby]"),
      )) {
        const why = nameCannotBeSpoken(el);
        if (why) faults.push(why);
      }
      assert.deepEqual(
        faults,
        [],
        "the photo viewer's own instructions cannot be read out:\n  " +
          faults.join("\n  "),
      );
      // And the instruction is actually there to be read.
      const viewer = view.root.querySelector(".rental-cover") as HTMLElement;
      assert.ok(viewer, "the gallery rendered no photo viewer");
      assert.match(
        accessibleName(viewer),
        /arrow keys/i,
        "the photo viewer no longer tells a reader how to change photos",
      );
    } finally {
      view.cleanup();
    }
  });
});

describe("B. something a person can land on and operate", () => {
  test("nothing in the tab order is an unidentifiable box", async () => {
    const { PropertyGallery } = await client<{
      PropertyGallery: (props: { property: unknown }) => ReactElement | null;
    }>("property-gallery.tsx");
    const property = {
      id: "listing-under-test",
      title: "A room in a fictional house",
      is_demo: false,
      property_images: [1, 2].map((n) => ({
        id: `photo-${n}`,
        image_url: `/fictional-${n}.webp`,
      })),
    };
    const view = await render(h(PropertyGallery, { property }));
    try {
      const faults: string[] = [];
      for (const el of Array.from(view.root.querySelectorAll("[tabindex]"))) {
        const why = operableWithNoRole(el);
        if (why) faults.push(why);
      }
      assert.deepEqual(
        faults,
        [],
        "a focusable element announces itself as nothing:\n  " +
          faults.join("\n  "),
      );
    } finally {
      view.cleanup();
    }
  });

  test("the carousel says which photo it is showing", async () => {
    const { PropertyGallery } = await client<{
      PropertyGallery: (props: { property: unknown }) => ReactElement | null;
    }>("property-gallery.tsx");
    const property = {
      id: "listing-under-test",
      title: "A room in a fictional house",
      is_demo: false,
      property_images: [1, 2, 3, 4].map((n) => ({
        id: `photo-${n}`,
        image_url: `/fictional-${n}.webp`,
      })),
    };
    const view = await render(h(PropertyGallery, { property }));
    try {
      const counter = view.root.querySelector(".gallery-counter");
      assert.ok(counter, "the carousel rendered no photo counter");
      assert.equal(
        counter.getAttribute("role"),
        "status",
        "the photo counter changes silently: a reader pressing an arrow key " +
          "is told nothing about where they now are",
      );
      assert.equal(
        counter.getAttribute("aria-live"),
        "polite",
        "the photo counter lost the live region that announces it",
      );
      assert.equal(counter.textContent, "1 / 4");
      const thumbnails = Array.from(
        view.root.querySelectorAll(".gallery-thumbnails button"),
      );
      assert.equal(thumbnails.length, 4);
      assert.equal(
        thumbnails.filter((b) => b.getAttribute("aria-pressed") === "true")
          .length,
        1,
        "no thumbnail is marked as the one being shown, so a reader cannot " +
          "tell which photo they are on",
      );
      for (const thumb of thumbnails)
        assert.match(
          accessibleName(thumb),
          /photo \d/i,
          `a thumbnail has no name: ${name(thumb)}`,
        );
    } finally {
      view.cleanup();
    }
  });
});

describe("C. a confirmation that is dismissed gives focus back", () => {
  /* THIS IS A SOURCE TEST AND IT IS WEAKER THAN THE ONES ABOVE. The viewing
     confirmation only renders when the product is configured against a
     database and a slot has been chosen, neither of which a rendered test in
     this suite can arrange, so the behaviour itself was measured in Chromium
     against the served production build: pressing "Go back" unmounted the
     focused button and document.activeElement became <body>, dropping a
     reader at the top of a page with 55 tab stops in front of them. What this
     test can do is refuse the removal of the restoration that fixes it. It
     checks code, not behaviour, and it is here because the alternative was no
     guard at all. */
  test("the viewing confirmation restores focus when it closes", () => {
    const source = fs.readFileSync(
      path.join(clientSrc, "public-pages.tsx"),
      "utf8",
    );
    /* REPAIRED BY RN-PINS, 30 December 2026. This assertion used to write the
       ref variable's NAME into the pattern. Measured: renaming
       `confirmHeading` to `headingRef`, which leaves the rendered markup and
       the focus move byte-for-byte identical, turned this test red (probe
       B-P1 in ROUND-PINS.md). The fact is that SOMETHING is focused when the
       confirmation opens and that the something is a ref on an element, so
       the name is read out of the source instead of written into the test. */
    const focused =
      /if \(confirm\) ([A-Za-z_$][\w$]*)\.current\?\.focus\(\);/.exec(source);
    assert.ok(focused, "the confirmation no longer takes focus when it opens");
    assert.match(
      source,
      new RegExp(`const ${focused![1]} = useRef<HTML\\w+Element>\\(null\\)`),
      "what the confirmation focuses is not a ref on an element",
    );
    assert.match(
      source,
      /else if \(wasConfirming\.current\)/,
      "nothing restores focus when the viewing confirmation closes, so " +
        'pressing "Go back" drops the reader on <body>',
    );
    assert.match(
      source,
      /ref=\{bookButton\}/,
      "the control that opens the confirmation is no longer referenced, so " +
        "there is nothing to give focus back to",
    );
  });
});
