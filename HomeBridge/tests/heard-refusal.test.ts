/* WHERE A REFUSAL LEAVES A KEYBOARD, AND WHAT A PHOTOGRAPH COUNTER SAYS.
 *
 * WHY THIS FILE EXISTS. Rounds have added live regions, a polite status on the
 * carousel counter and an alert on refusals, and nothing in this repository had
 * ever been driven and listened to. It has now been: the real accessibility
 * tree of five surfaces was read out of Chromium over the DevTools protocol at
 * 390x844, every stop of a Tab walk was recorded, and every change to every
 * live region was recorded in the order the page made it. Two things that
 * measurement found are pinned here.
 *
 *   1. A refused sign-up left `document.activeElement` at `<body>`. The button
 *      the student pressed is disabled in the same render that starts the mail
 *      cooldown, and a browser does not keep focus on a disabled control. The
 *      comment above `faulty` in account-pages.tsx says a reader who tabs back
 *      into the email box is told that it is the thing that failed; from
 *      `<body>` there was no box to tab back into.
 *
 *   2. The photograph counter is a `role="status"` region whose text is the
 *      position. Chromium computes `atomic=true` on it, so the whole of
 *      "2 / 5" is spoken and not the single changed digit. That is the piece
 *      three rounds have called the best-built thing in the product, and it
 *      does hold up. It is pinned so it keeps holding up.
 *
 * WHAT THIS FILE IS NOT. It is jsdom. There is no layout and no voice: it
 * cannot tell anybody that a sentence was heard, only that the node a reader
 * would read is in the tree, is reachable, and holds the words. Nothing here
 * asserts against the text of a source file. Read tests/dom-harness.ts for the
 * rest of the limits.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactElement, type ReactNode } from "react";
import {
  render,
  client,
  closeDom,
  accessibleName,
  hiddenFromAssistiveTech,
  controls,
} from "./dom-harness";

type Lib = {
  AuthProvider: (props: { children?: ReactNode }) => ReactElement | null;
};
type Components = {
  Layout: (props: { children?: ReactNode }) => ReactElement | null;
};
type Notifications = {
  NoticesProvider: (props: { children?: ReactNode }) => ReactElement | null;
};
type Account = {
  AuthPage: (props: { register?: boolean }) => ReactElement | null;
};
type Gallery = {
  PropertyGallery: (props: { property: unknown }) => ReactElement | null;
};

let lib: Lib;
let components: Components;
let notifications: Notifications;
let account: Account;
let gallery: Gallery;
let router: typeof import("react-router-dom");

before(async () => {
  lib = await client<Lib>("lib.tsx");
  components = await client<Components>("components.tsx");
  notifications = await client<Notifications>("notifications.tsx");
  account = await client<Account>("account-pages.tsx");
  gallery = await client<Gallery>("property-gallery.tsx");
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

/** A listing with five invented photographs, which is what the counter needs. */
function room(photos: number) {
  return {
    id: "00000000-0000-4000-8000-0000000000aa",
    landlord_id: "00000000-0000-4000-8000-0000000000bb",
    title: "Fictional heard room",
    description: "An invented listing.",
    city: "Hamilton",
    province: "Ontario",
    address: "5 Fictional Heard Lane",
    monthly_rent: 845,
    room_type: "Private room",
    bedrooms: 1,
    bathrooms: 1,
    amenities: [],
    available_from: "2027-01-01",
    status: "active",
    is_demo: false,
    created_at: "2026-12-30T00:00:00.000Z",
    latitude: 43.26,
    longitude: -79.92,
    property_images: Array.from({ length: photos }, (_, i) => ({
      id: `img-${i + 1}`,
      property_id: "00000000-0000-4000-8000-0000000000aa",
      image_url: `https://photos.fictional.invalid/heard/${i + 1}.png`,
    })),
  };
}

async function submitRefusedSignUp(register: boolean) {
  const view = await render(
    page(register ? "/register" : "/login", h(account.AuthPage, { register })),
  );
  const form = view.root.querySelector("form.form-stack");
  assert.ok(form, "the account form did not render at all");
  const React = await import("react");
  await React.act(async () => {
    form.dispatchEvent(
      new view.window.Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  /* The handler sets state once and returns; this second, empty act flushes
     the effect that moves focus, so the assertions read a settled tree. */
  await React.act(async () => {});
  return { view, form };
}

describe("A. a refusal has somewhere to land", () => {
  test("the refused sign-up is an alert, and focus is on it rather than nowhere", async () => {
    const { view } = await submitRefusedSignUp(true);
    try {
      const notice = view.root.querySelector(".notice.error");
      assert.ok(notice, "a refused sign-up said nothing at all");
      assert.equal(
        notice.getAttribute("role"),
        "alert",
        "the refusal is not an alert, so it is not announced when it arrives",
      );
      assert.equal(
        hiddenFromAssistiveTech(view.window, notice),
        "",
        "the refusal is on the screen and out of the accessibility tree",
      );
      const active = view.document.activeElement;
      assert.notEqual(
        active,
        view.document.body,
        "a refused sign-up left focus on <body>: the student is nowhere, and " +
          "the next Tab begins the document again at the skip link",
      );
      assert.equal(
        active,
        notice,
        `focus went to ${active ? active.nodeName : "nothing"} and not to the refusal`,
      );
      assert.equal(
        (notice as HTMLElement).tabIndex,
        -1,
        "the refusal is focusable by Tab as well, which adds a stop nobody asked for",
      );
      assert.match(
        (notice.textContent ?? "").replace(/\s+/g, " ").trim(),
        /\S/,
        "the thing focus landed on has no words in it",
      );
    } finally {
      view.cleanup();
    }
  });

  test("and a refused sign-in lands the same way", async () => {
    const { view } = await submitRefusedSignUp(false);
    try {
      const notice = view.root.querySelector(".notice.error");
      assert.ok(notice, "a refused sign-in said nothing at all");
      assert.equal(view.document.activeElement, notice);
    } finally {
      view.cleanup();
    }
  });

  test("the sentence is said once: one alert on the page, not two", async () => {
    const { view } = await submitRefusedSignUp(true);
    try {
      const alerts = Array.from(view.root.querySelectorAll('[role="alert"]'));
      assert.equal(
        alerts.length,
        1,
        `${alerts.length} alerts on one refusal: a reader is told the same thing twice`,
      );
    } finally {
      view.cleanup();
    }
  });

  test("before a refusal nothing is focused and no alert exists", async () => {
    const view = await render(
      page("/register", h(account.AuthPage, { register: true })),
    );
    try {
      assert.equal(
        view.root.querySelectorAll('[role="alert"]').length,
        0,
        "an alert is on the page before anything was refused",
      );
      assert.equal(
        view.document.activeElement,
        view.document.body,
        "something took focus on load, before the student asked for anything",
      );
    } finally {
      view.cleanup();
    }
  });
});

describe("B. what the photograph counter tells a student", () => {
  test("the counter is a polite status whose text is the position", async () => {
    const view = await render(
      page("/", h(gallery.PropertyGallery, { property: room(5) })),
    );
    try {
      const counter = view.root.querySelector(".gallery-counter");
      assert.ok(counter, "a room with five photographs has no counter");
      assert.equal(counter.getAttribute("role"), "status");
      assert.equal(counter.getAttribute("aria-live"), "polite");
      assert.equal(
        hiddenFromAssistiveTech(view.window, counter),
        "",
        "the counter is on the screen and out of the accessibility tree, so " +
          "moving through the photographs says nothing",
      );
      assert.equal(
        (counter.textContent ?? "").replace(/\s+/g, " ").trim(),
        "1 / 5",
      );
    } finally {
      view.cleanup();
    }
  });

  test("pressing Next moves it, and moves the photograph's own description with it", async () => {
    const view = await render(
      page("/", h(gallery.PropertyGallery, { property: room(5) })),
    );
    try {
      const next = Array.from(view.root.querySelectorAll("button")).find(
        (b) => accessibleName(b) === "Next photo",
      );
      assert.ok(next, "there is no named control for the next photograph");
      const React = await import("react");
      await React.act(async () => {
        (next as HTMLElement).click();
      });
      await React.act(async () => {});
      const counter = view.root.querySelector(".gallery-counter");
      assert.equal(
        (counter?.textContent ?? "").replace(/\s+/g, " ").trim(),
        "2 / 5",
        "the counter did not follow the photograph a student is looking at",
      );
      const slides = Array.from(view.root.querySelectorAll(".gallery-slide"));
      const shown = slides.filter(
        (s) => s.getAttribute("aria-hidden") !== "true",
      );
      assert.equal(
        shown.length,
        1,
        `${shown.length} of ${slides.length} photographs are in the accessibility ` +
          "tree at once, so a reader is read photographs nobody is looking at",
      );
      const img = shown[0]?.querySelector("img");
      assert.ok(img, "the photograph a student is looking at has no image");
      assert.equal(
        img.getAttribute("alt"),
        "Fictional heard room — photo 2",
        "the photograph in the tree is not the one the counter names",
      );
    } finally {
      view.cleanup();
    }
  });

  test("every control in the photo viewer has a name a reader can say", async () => {
    const view = await render(
      page("/", h(gallery.PropertyGallery, { property: room(5) })),
    );
    try {
      const unnamed = controls(view.root)
        .filter((el) => hiddenFromAssistiveTech(view.window, el) === "")
        .filter((el) => accessibleName(el) === "");
      assert.deepEqual(
        unnamed.map((el) => el.outerHTML.slice(0, 90)),
        [],
        "a control in the photo viewer is announced as nothing but its role",
      );
    } finally {
      view.cleanup();
    }
  });

  test("one photograph draws no counter and no arrows, so the guard cannot be satisfied by always drawing them", async () => {
    const view = await render(
      page("/", h(gallery.PropertyGallery, { property: room(1) })),
    );
    try {
      assert.equal(view.root.querySelector(".gallery-counter"), null);
      const named = controls(view.root).map((el) => accessibleName(el));
      assert.ok(
        !named.includes("Next photo"),
        "a room with one photograph offers a control for the next one",
      );
    } finally {
      view.cleanup();
    }
  });
});
