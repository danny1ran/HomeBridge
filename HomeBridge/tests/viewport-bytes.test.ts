// =============================================================================
// RN-VIEWPORT. WHAT THE MARKUP COMMITS A DEVICE TO DOWNLOAD.
//
// Three rounds running ended by saying the same thing: nobody had opened a
// browser, so nobody knew how many of a room's twenty-four photographs a real
// viewport actually fetches. RN-BYTES2 handed on a band of 1 to 24 and an
// estimate of "5 to 13 on first paint", labelled a guess at a browser
// threshold rather than data.
//
// It was measured. Headless Chromium over the DevTools protocol, against the
// served production build, with every photograph answered locally at a known
// size (make-it-work/viewport-evidence/):
//
//   one listing page, 24 photographs
//     phone  390x844   21 of 24 before a finger moves, 24 of 24 once the
//                      thumbnail strip is scrolled
//     desktop 1280x900 24 of 24 before a finger moves; scrolling adds nothing
//
//   browse, fifteen cards each with its own cover
//     phone  390x844    7 at rest, 15 after scrolling to the end
//     desktop 1280x900 15 at rest; loading="lazy" defers nothing at all
//
// So the real figure is 21 to 24, not 5 to 13, and on a desktop lazy loading
// is not a brake on either page. What a browser decides is not reachable from
// node. What IS reachable, and is the thing that decides it, is the markup:
// how many distinct photograph URLs a rendered page puts in front of the
// browser at all. That is the ceiling the browser then fetches most of, and
// nothing in this repository asserted it.
//
// WHAT THIS FILE PINS. It renders the real components into a real DOM with the
// product's real stylesheet and counts what it finds. It never reads a client
// source file as text and there is no assert.match against a source file
// anywhere in it, which is the standard RN-PINS2 set. Every number it asserts
// is counted off the rendered tree.
//
// WHAT IT DOES NOT PIN. Not the browser's own lazy-loading threshold: jsdom
// has no layout and no viewport, so the 21-of-24 above is measured outside
// this suite and guarded by nothing in it. Not the photograph bytes
// themselves; the per-photograph size below is the size used in the browser
// run, stated so the arithmetic is readable, and the assertions are about
// counts and about bytes derived from counts.
// =============================================================================
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactElement, type ReactNode } from "react";
import { render, closeDom } from "./dom-harness";

/* The size of one photograph in the browser run. Not a product constant: it is
   a 2000px web export, the middle of the band RN-BYTES2 bracketed. Stated here
   so every byte figure below can be read back to a count. */
const PHOTO_BYTES = 800_000;
/* The product's own enforced per-object ceiling, 001 and 016. */
const CEILING_BYTES = 5_242_880;
/* The route's own top-level bound, and the per-listing photograph ceiling. */
const CATALOGUE = 200;
const IMAGES_PER_LISTING = 24;
/* The largest "Homes per page" the product offers. */
const LARGEST_PAGE = 15;

const LANDLORD = "33333333-0000-4000-8000-000000000001";
const id = (n: number) =>
  `${String(n).padStart(8, "0")}-0000-4000-8000-000000000001`;

function listing(n: number, images: number) {
  return {
    id: id(n),
    landlord_id: LANDLORD,
    title: `Fictional room ${n}`,
    description: "A sufficiently detailed fictional listing description.",
    city: "Hamilton",
    province: "Ontario",
    university: "McMaster University",
    address: `${n} Fictional Juniper Street`,
    monthly_rent: 900,
    room_type: "Private room",
    bedrooms: 1,
    bathrooms: 1,
    available_from: "2027-01-01",
    amenities: ["Wi-Fi"],
    status: "active",
    is_demo: false,
    created_at: `2026-12-01T00:00:${String(n % 60).padStart(2, "0")}.000Z`,
    latitude: 43.2609,
    longitude: -79.9192,
    property_images: Array.from({ length: images }, (_, i) => ({
      id: `${id(n)}-${i}`,
      image_url: `https://photos.fictional.invalid/${id(n)}/photo-${i}.jpg`,
    })),
    ad_prices: [],
  };
}

const CATALOGUE_ROWS = Array.from({ length: CATALOGUE }, (_, i) =>
  listing(i + 1, 1),
);

/* Every answer the browse page asks for, and a loud refusal for anything else,
   so a route this file forgot shows up as a failure and not as empty state. */
function stubTransport() {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(
      typeof input === "string" ? input : ((input as Request).url ?? input),
    );
    const body = url.includes("/api/properties")
      ? CATALOGUE_ROWS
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
type Components = {
  Layout: (p: { children?: ReactNode }) => ReactElement | null;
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

before(async () => {
  realFetch = globalThis.fetch;
  stubTransport();
  globalThis.__RN_CLIENT_ENV__ = {
    VITE_SUPABASE_URL: "http://127.0.0.1:54321",
    VITE_SUPABASE_ANON_KEY: "fictional-anon-key-for-the-render",
    VITE_API_URL: "http://127.0.0.1:4319/api",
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

/** Every photograph the rendered tree puts in front of the browser. The
 *  placeholder is not a photograph: it is one local SVG the product ships. */
function photographs(root: ParentNode | ParentNode[]) {
  const roots = Array.isArray(root) ? root : [root];
  const imgs = roots.flatMap((r) => Array.from(r.querySelectorAll("img")));
  const photos = imgs.filter((i) => {
    const src = i.getAttribute("src") || "";
    return src !== "" && !src.endsWith("/room.svg");
  });
  const urls = new Set(photos.map((i) => i.getAttribute("src")!));
  return {
    elements: imgs.length,
    photographElements: photos.length,
    distinctUrls: urls.size,
    urls: [...urls],
    placeholders: imgs.filter((i) => (i.getAttribute("src") || "").endsWith("/room.svg")).length,
    lazy: photos.filter((i) => i.getAttribute("loading") === "lazy").length,
    notLazy: photos.filter((i) => i.getAttribute("loading") !== "lazy"),
    bytes: urls.size * PHOTO_BYTES,
  };
}

// -----------------------------------------------------------------------------
test("A. a browse page commits a device to ONE PAGE of covers, not to the catalogue", async (t) => {
  const view = await render(page("/browse?size=15", h(pub.Browse)));
  /* The answer arrives after the first render; settle it inside act so the
     state update that draws the cards is not reported as an escaped one. */
  const React = await import("react");
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, 60));
  });
  /* Scoped to the cards. The site chrome carries images of its own - the
     measured page has 17 image elements where 15 are covers - and a guard that
     counted them would be measuring the header, not the listings. */
  const cards = Array.from(view.root.querySelectorAll(".property-card"));
  const p = photographs(cards);

  await t.test("the catalogue the route sends is not the page that is rendered", () => {
    assert.ok(
      cards.length > 0,
      `the browse page rendered no cards at all; the ${CATALOGUE}-row stub did not reach it`,
    );
    assert.ok(
      cards.length <= LARGEST_PAGE,
      `the browse page rendered ${cards.length} cards from a ${CATALOGUE}-row answer; ` +
        `the largest page the product offers is ${LARGEST_PAGE}. ` +
        `At ${PHOTO_BYTES.toLocaleString()} bytes a photograph that is ` +
        `${(cards.length * PHOTO_BYTES).toLocaleString()} bytes committed where ` +
        `${(LARGEST_PAGE * PHOTO_BYTES).toLocaleString()} is the bound.`,
    );
  });

  await t.test("and exactly one cover a card, which is what the route's embed limit is for", () => {
    const withPhoto = cards.filter(
      (c) => photographs(c).photographElements > 0,
    ).length;
    assert.equal(
      p.distinctUrls,
      withPhoto,
      `${cards.length} cards carrying ${withPhoto} covers put ${p.distinctUrls} distinct ` +
        `photograph URLs in front of the browser. A card shows one photograph; ` +
        `every extra URL here is a download no card displays.`,
    );
    assert.equal(
      p.photographElements,
      withPhoto,
      `${p.photographElements} photograph elements for ${withPhoto} cards with a cover`,
    );
  });

  await t.test("so the page's photograph cost is bounded by the page size and not by the answer", () => {
    const bound = LARGEST_PAGE * PHOTO_BYTES;
    const whole = CATALOGUE * PHOTO_BYTES;
    assert.ok(
      p.bytes <= bound,
      `this browse page commits ${p.bytes.toLocaleString()} bytes of photographs; ` +
        `the bound is ${bound.toLocaleString()} (${LARGEST_PAGE} x ${PHOTO_BYTES.toLocaleString()})`,
    );
    assert.ok(
      p.bytes * 10 <= whole,
      `a browse page costs ${p.bytes.toLocaleString()} bytes against ` +
        `${whole.toLocaleString()} for the whole ${CATALOGUE}-listing answer; ` +
        `pagination is meant to keep that under a tenth`,
    );
  });

  await t.test("and every cover is deferred, because it is the only brake the page has", () => {
    assert.equal(
      p.notLazy.length,
      0,
      `${p.notLazy.length} cover(s) on the browse page are not loading="lazy". ` +
        `Measured in Chromium, a 1280x900 viewport fetches every cover on the page ` +
        `before a finger moves even WITH the attribute; without it a 390x844 phone ` +
        `fetches all ${LARGEST_PAGE} instead of 7.`,
    );
  });
  view.cleanup();
});

// -----------------------------------------------------------------------------
// RN-SLIDES REPLACED THE B THAT WAS HERE, AND SAYS SO RATHER THAN QUIETLY
// EDITING IT.
//
// RN-VIEWPORT's B asserted that the gallery draws exactly 48 image elements
// over exactly 24 distinct URLs. Its own section 5.1 says, at length, that a
// guard written as an equality forbids the fix it half-guards, and takes one
// such assertion back out of this very file. The assertion two lines above the
// one it fixed was the same fault: equality on the element count. It went red
// on the first correct change anybody made to the gallery, which is the change
// the next brief was written to ask for.
//
// WHAT CHANGED IN THE PRODUCT. A carousel shows one photograph at a time and a
// strip shows a handful, so the document now carries an image element for the
// photograph on screen, the one either side of it, and the thumbnails near the
// strip's own scroll position. Measured in Chromium against the served build,
// a listing page at the 24-photograph ceiling:
//
//                        before            after
//   phone  390x844   21 of 24 at rest   11 of 24 at rest
//   desktop 1280x900 24 of 24 at rest   19 of 24 at rest
//
// WHAT THIS FILE CAN AND CANNOT SEE. jsdom has no layout, so the strip's own
// width is zero here and the layout effect that widens the window to what is
// near cannot run. What is asserted below is therefore the FIRST-RENDER set,
// which is the floor the browser starts from, plus the two facts that decide
// whether the saving costs a student anything: the photograph under their eye
// is never missing, and the photograph one press away is already in the
// document. The browser's own figure is measured outside this suite, in
// make-it-work/slides-evidence/, and is guarded by nothing in it.
//
// WRITTEN AS CEILINGS. Every bound below is <=, so a narrower window, a
// smaller stored asset or a resized URL passes it, and only putting the
// photographs back fails it. Probes P1 and P2 in ROUND-SLIDES.md are the proof
// that it permits a correct change, which is the check RN-VIEWPORT published
// and then did not apply to this assertion.
// -----------------------------------------------------------------------------
test("B. a listing page commits a device to the photographs a student can reach, not to the folder", async (t) => {
  const room = listing(1, IMAGES_PER_LISTING);
  const React = await import("react");
  const view = await render(h(gallery.PropertyGallery, { property: room }));
  const p = photographs(view.root);

  const slides = () => Array.from(view.root.querySelectorAll(".gallery-slide"));
  const thumbs = () =>
    Array.from(view.root.querySelectorAll(".gallery-thumbnails button"));
  const onScreen = () =>
    slides().find((s) => s.getAttribute("aria-hidden") !== "true") ?? null;
  const chosen = () =>
    thumbs().find((b) => b.getAttribute("aria-pressed") === "true") ?? null;
  const press = async (selector: string) => {
    await React.act(async () => {
      view.root.querySelector<HTMLElement>(selector)!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
  };

  await t.test("the strip still shows every photograph, in order, in its own place", () => {
    /* The saving must not be bought out of the strip's shape. Twenty-four
       buttons, labelled one to twenty-four, exactly one of them pressed: the
       same strip, scrolling the same distance, with the same thumbnail under
       the same finger. Only what is INSIDE a button that is scrolled far out
       of sight is deferred. */
    assert.equal(
      thumbs().length,
      IMAGES_PER_LISTING,
      `the strip drew ${thumbs().length} thumbnails for ${IMAGES_PER_LISTING} photographs; ` +
        `a student scrolls past all ${IMAGES_PER_LISTING} of them and picks by position`,
    );
    assert.deepEqual(
      thumbs().map((b) => b.getAttribute("aria-label")),
      Array.from({ length: IMAGES_PER_LISTING }, (_, i) => `View photo ${i + 1}`),
      "the strip's thumbnails are labelled in order, one per photograph",
    );
    assert.equal(
      thumbs().filter((b) => b.getAttribute("aria-pressed") === "true").length,
      1,
      "exactly one thumbnail is the chosen one",
    );
    assert.equal(
      slides().length,
      IMAGES_PER_LISTING,
      `the track holds ${slides().length} slide positions for ${IMAGES_PER_LISTING} photographs. ` +
        `The track is translated by index x 100% of its own width, so every slide ` +
        `position is part of that arithmetic and removing one moves the photograph ` +
        `a student is looking at.`,
    );
  });

  await t.test("but it does NOT hand the browser the whole folder before anything is touched", () => {
    assert.ok(
      p.photographElements <= IMAGES_PER_LISTING,
      `the gallery put ${p.photographElements} photograph elements in the document at ` +
        `first render. A carousel shows one photograph at a time and a strip shows a ` +
        `handful: ${IMAGES_PER_LISTING * 2} elements for ${IMAGES_PER_LISTING} photographs ` +
        `is what made a 390x844 phone fetch 21 of them before a finger moved.`,
    );
    assert.ok(
      p.distinctUrls * 2 <= IMAGES_PER_LISTING,
      `${p.distinctUrls} of ${IMAGES_PER_LISTING} distinct photograph URLs are in the ` +
        `document at first render, which is more than half the room's folder. ` +
        `At ${PHOTO_BYTES.toLocaleString()} bytes a photograph that is ` +
        `${(p.distinctUrls * PHOTO_BYTES).toLocaleString()} bytes offered to the browser ` +
        `before a student has decided they want the room.`,
    );
    t.diagnostic(
      `first render: ${p.photographElements} photograph elements over ` +
        `${p.distinctUrls} distinct URLs, of a ${IMAGES_PER_LISTING}-photograph room. ` +
        `jsdom has no layout, so the strip's own window cannot widen here; measured ` +
        `in Chromium the page fetches 11 of ${IMAGES_PER_LISTING} on a phone and 19 on a desktop.`,
    );
  });

  await t.test("exactly one of them is not deferred, and it is the first slide", () => {
    assert.equal(
      p.notLazy.length,
      1,
      `${p.notLazy.length} of ${p.photographElements} photograph elements are not ` +
        `loading="lazy". One eager first slide is the design.`,
    );
    assert.equal(
      p.notLazy[0].getAttribute("fetchpriority"),
      "high",
      "the one element that is not deferred should be the one the page wants first",
    );
  });

  await t.test("the photograph under a student's eye is never missing, at any position", async () => {
    /* The whole risk of the saving, asserted rather than assumed. Walk the
       carousel the way the arrow does, all the way round, and at every stop
       the slide that is showing and the thumbnail that is chosen must both
       carry an image. A window that forgets the current index shows a student
       an empty box. */
    for (let step = 0; step < IMAGES_PER_LISTING; step++) {
      const showing = onScreen();
      assert.ok(showing, `no slide is showing at step ${step}`);
      assert.ok(
        showing!.querySelector("img"),
        `at photograph ${step + 1} of ${IMAGES_PER_LISTING} the slide on screen holds no ` +
          `image element at all. A carousel that drops the photograph it is showing has ` +
          `saved bytes by not showing the product.`,
      );
      const pressed = chosen();
      assert.ok(
        pressed && pressed.querySelector("img"),
        `at photograph ${step + 1} the chosen thumbnail is an empty tile`,
      );
      await press(".gallery-next");
    }
  });

  await t.test("and the photograph one press away is already in the document, so moving is not a wait", async () => {
    const at = thumbs().findIndex((b) => b.getAttribute("aria-pressed") === "true");
    for (const direction of [1, -1]) {
      const neighbour = (at + direction + IMAGES_PER_LISTING) % IMAGES_PER_LISTING;
      assert.ok(
        slides()[neighbour]?.querySelector("img"),
        `the slide ${direction > 0 ? "after" : "before"} the one showing carries no image. ` +
          `It is one press, one arrow key or one swipe away, and a student who presses ` +
          `would watch it load. Keeping the immediate neighbours mounted is the whole ` +
          `reason this is a saving and not a stutter.`,
      );
    }
  });

  await t.test("and the page's photograph bill is at most the room's whole folder", () => {
    /* A CEILING, NOT AN EQUALITY, AND DELIBERATELY SO. Inherited from
       RN-VIEWPORT, which is right about this: written as a prohibition it
       would fail the day somebody ships the resized asset RN-MONEY priced and
       RN-BYTES2 costed out. A smaller asset lowers this and passes. A third
       copy of every photograph raises it and fails. */
    const sized = p.urls.filter((u) =>
      /[?&](width|w|height|h|resize|quality|q|format|render|transform)=/.test(u),
    ).length;
    t.diagnostic(
      `${sized} of ${p.urls.length} photograph URLs ask the host for anything ` +
        `smaller than the original`,
    );
    assert.ok(
      p.bytes <= IMAGES_PER_LISTING * PHOTO_BYTES,
      `one listing page commits ${p.bytes.toLocaleString()} bytes at ` +
        `${PHOTO_BYTES.toLocaleString()} a photograph, above the ` +
        `${(IMAGES_PER_LISTING * PHOTO_BYTES).toLocaleString()} a room's whole folder ` +
        `costs. At the bucket ceiling this product enforces that folder is ` +
        `${(IMAGES_PER_LISTING * CEILING_BYTES).toLocaleString()} bytes.`,
    );
  });

  view.cleanup();
});

// -----------------------------------------------------------------------------
test("C. a room with no photograph costs nothing and still renders something", async (t) => {
  const room = listing(2, 0);
  const view = await render(h(gallery.PropertyGallery, { property: room }));
  const p = photographs(view.root);

  await t.test("one element, and it is the placeholder the product ships", () => {
    assert.equal(p.photographElements, 0, "a room with no photographs fetched a photograph");
    assert.equal(
      p.placeholders,
      1,
      `a room with no photographs drew ${p.placeholders} placeholder(s); one is the design`,
    );
  });
  await t.test("and no bytes are committed", () => {
    assert.equal(p.bytes, 0, `an empty gallery committed ${p.bytes} bytes`);
  });
  view.cleanup();
});
