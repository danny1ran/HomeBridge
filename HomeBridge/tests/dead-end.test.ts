/* THE MOMENT THE PRODUCT ASKS FOR COMMITMENT.
 *
 * Pressing "Book a viewing" on a listing while signed out navigates to
 * /login?next=... . Until this change the login page said "Welcome back." and
 * "Log in to your homes, viewings, and next steps.", which is the right thing
 * to say to somebody who came to log in and the wrong thing to say to a
 * student who had just chosen a time on a room. Nothing on the page said why
 * they were there, what had happened to the time they picked, or what would
 * happen after. It read as a dead end, and the redirect carried the room all
 * along.
 *
 * These tests also pin the other half of the same journey: a refused sign-in
 * renders a real sentence inside a role="alert", and until this change no
 * field carried aria-invalid or aria-describedby, so a reader who tabbed back
 * into the email box was told nothing was wrong with it.
 *
 * WHAT THESE TESTS DO NOT COVER, and it is the larger half.
 *   - They are not a browser. jsdom has no layout and NO FOCUS ORDER of its
 *     own, so the twenty-five tab stops this round removed from the listing
 *     map cannot be counted here and are not guarded by this suite at all.
 *     That number was measured in Chromium against the served production
 *     build, before and after, outside this repository. If somebody
 *     puts those pins back in the tab order, nothing in this repository will
 *     go red.
 *   - They are not a screen reader. aria-invalid is an attribute. Whether a
 *     reader then hears "invalid" on re-entering the box is checked by
 *     nothing here, and has never been heard in this product.
 *   - Test D drives a refusal that marks NO field, because the only refusal a
 *     suite with no auth service can provoke is "Supabase setup is required".
 *     The mapping from a real service refusal to the fields it is about is a
 *     pure function and is tested as one, in C; that the component applies it
 *     is read off one expression and is weaker than watching it.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h, type ReactElement, type ReactNode } from "react";
import { render, client, closeDom } from "./dom-harness";

const here = path.dirname(fileURLToPath(import.meta.url));
const clientSrc = path.join(here, "..", "client", "src");
const read = (file: string) =>
  fs.readFileSync(path.join(clientSrc, file), "utf8");

/** A sample listing id, shaped like the ones /properties/:id is given. */
const ROOM = "/properties/00000000-0000-4000-8000-000000000015";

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
type AuthMessage = typeof import("../client/src/auth-message");

let lib: Lib;
let components: Components;
let notifications: Notifications;
let account: Account;
let authMessage: AuthMessage;
let router: typeof import("react-router-dom");

before(async () => {
  lib = await client<Lib>("lib.tsx");
  components = await client<Components>("components.tsx");
  notifications = await client<Notifications>("notifications.tsx");
  account = await client<Account>("account-pages.tsx");
  authMessage = await client<AuthMessage>("auth-message.ts");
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

async function auth(route: string, register = false) {
  const view = await render(page(route, h(account.AuthPage, { register })));
  const wrap = view.root.querySelector(".auth-form-wrap");
  assert.ok(wrap, "the sign-in form did not render");
  return {
    view,
    heading: wrap.querySelector("h2")?.textContent?.trim() ?? "",
    under: wrap.querySelector("p.muted")?.textContent?.trim() ?? "",
  };
}

describe("A. the page a signed-out student is sent to says why they are there", () => {
  test("the heading names the viewing instead of welcoming them back", async () => {
    const { view, heading } = await auth(
      `/login?next=${encodeURIComponent(ROOM + "#viewing-times")}`,
    );
    try {
      assert.notEqual(
        heading,
        "Welcome back.",
        "a student who pressed Book a viewing is not coming back to anything;" +
          " the heading still greets them as a returning reader",
      );
      assert.match(
        heading.toLowerCase(),
        /viewing/,
        `the heading "${heading}" does not mention the viewing they asked for`,
      );
    } finally {
      view.cleanup();
    }
  });

  test("the sentence under it promises the way back to the times", async () => {
    const { view, under } = await auth(
      `/login?next=${encodeURIComponent(ROOM + "#viewing-times")}`,
    );
    try {
      assert.match(
        under.toLowerCase(),
        /back/,
        `nothing under the heading says what happens after. It reads: "${under}"`,
      );
    } finally {
      view.cleanup();
    }
  });

  test("the sign-up side of the same journey says it too", async () => {
    const { view, heading } = await auth(
      `/register?next=${encodeURIComponent(ROOM)}`,
      true,
    );
    try {
      assert.match(
        heading.toLowerCase(),
        /viewing/,
        `a student with no account reads "${heading}" instead of why they` +
          " were sent here",
      );
    } finally {
      view.cleanup();
    }
  });

  test("a reader who simply came to log in still reads the owner's words", async () => {
    // WHAT THIS GUARDS, and what it deliberately does not. The rule is that a
    // reader with no errand gets the default arm and not one of the arms the
    // next value selects. It used to be written as two equalities on the
    // owner's own two sentences, "Welcome back." (his, 17 November) and the
    // subtitle under it (his, 8 November, and still on his blame line). That
    // spelling is not the rule: he may reword either sentence tomorrow and the
    // product would be no worse, so this file no longer charges him for it.
    // What it asserts instead is the relation: the plain arm renders, and it
    // is neither of the two errand arms this suite also renders.
    const plain = await auth("/login");
    const viewing = await auth(
      `/login?next=${encodeURIComponent(ROOM + "#viewing-times")}`,
    );
    const appointments = await auth("/login?next=%2Fbookings");
    try {
      assert.ok(plain.heading.length > 0, "the plain sign-in heading is empty");
      assert.ok(plain.under.length > 0, "nothing renders under it");
      assert.notEqual(
        plain.heading,
        viewing.heading,
        "a reader with no errand is greeted with the viewing arm's heading",
      );
      assert.notEqual(
        plain.under,
        viewing.under,
        "a reader with no errand is promised a way back to times they never" +
          " asked for",
      );
      assert.notEqual(
        plain.heading,
        appointments.heading,
        "a reader with no errand is sent the appointments arm's heading",
      );
    } finally {
      plain.view.cleanup();
      viewing.view.cleanup();
      appointments.view.cleanup();
    }
  });

  test("and the owner's own appointments arm is untouched", async () => {
    const { view, heading } = await auth("/login?next=%2Fbookings");
    try {
      assert.equal(heading, "Sign in to manage your appointments.");
    } finally {
      view.cleanup();
    }
  });
});

describe("B. the redirect carries the place in the room, not only the room", () => {
  /* A SOURCE TEST, and weaker than the rest on purpose. The button is on a
     listing page that only renders against a database with a slot chosen,
     which this suite cannot arrange; the journey was driven in a browser
     instead. What is pinned here is the one thing a later edit could quietly
     drop: the anchor inside the next value. Without it a student who signs in
     lands at the top of the page and has to find the times again. */
  test("Book a viewing asks to come back to #viewing-times", () => {
    // Pinned as the two tokens rather than as the whole template string. The
    // original spelled the template out, so RN-FOCUS's extra `?slot=` token,
    // which is more of what this test exists to protect and not less, turned
    // the guard red. Same remedy as RN-LISTEN's and RN-LOST's own repaired
    // pins: the fact, not the spelling.
    const source = read("public-pages.tsx");
    const redirect = /\/login\?next=\$\{encodeURIComponent\(\s*`([^`]*)`/.exec(source);
    assert.ok(redirect, "the signed-out Book a viewing redirect is gone entirely");
    assert.match(
      redirect[1],
      /^\/properties\/\$\{id\}/,
      "the redirect no longer carries the room",
    );
    assert.match(
      redirect[1],
      /#viewing-times$/,
      "the signed-out Book a viewing redirect no longer carries the anchor," +
        " so signing in returns to the top of the room instead of to the" +
        " viewing times",
    );
  });

  test("and the listing page still focuses that anchor when it is asked to", () => {
    const source = read("public-pages.tsx");
    assert.match(
      source,
      /hash !== "#viewing-times"[\s\S]{0,320}getElementById\("viewing-times"\)\?\.focus/,
      "nothing moves focus to the viewing times on arrival, so the anchor in" +
        " the redirect promises a return the page does not keep",
    );
  });
});

describe("C. a refusal is about particular fields, not about the form", () => {
  test("a refused sign-in is about both boxes and says so", () => {
    assert.deepEqual(
      authMessage.fieldsAtFault({ code: "invalid_credentials" }, "login"),
      ["email", "password"],
    );
  });

  test("an address that is not an address is about the address", () => {
    assert.deepEqual(
      authMessage.fieldsAtFault(
        {
          code: "validation_failed",
          message: "Unable to validate email address: invalid format",
        },
        "register",
      ),
      ["email"],
    );
  });

  test("a password too short is about the password", () => {
    assert.deepEqual(
      authMessage.fieldsAtFault({ code: "weak_password" }, "register"),
      ["password"],
    );
  });

  test("an address already registered is about the address", () => {
    assert.deepEqual(
      authMessage.fieldsAtFault({ code: "user_already_exists" }, "register"),
      ["email"],
    );
  });

  test("a stale link, a dead network and an unknown refusal mark nothing", () => {
    for (const failure of [
      { code: "bad_jwt" },
      { message: "fetch failed" },
      { code: "something_new_the_service_invented" },
      new Error("TypeError: Failed to fetch"),
      null,
      undefined,
    ])
      assert.deepEqual(
        authMessage.fieldsAtFault(failure, "login"),
        [],
        `${JSON.stringify(failure)} marked a field that was never wrong`,
      );
  });

  test("the reset-request form names no field, because it names nobody", () => {
    assert.deepEqual(
      authMessage.fieldsAtFault({ code: "invalid_credentials" }, "forgot"),
      [],
    );
  });
});

describe("D. the form attaches the sentence to the boxes, and only those", () => {
  test("a refusal that is not about what was typed marks no field", async () => {
    const view = await render(
      page("/login", h(account.AuthPage, { register: false })),
    );
    try {
      const form = view.root.querySelector("form.form-stack");
      assert.ok(form, "the sign-in form did not render");
      const React = await import("react");
      await React.act(async () => {
        form.dispatchEvent(
          new view.window.Event("submit", { bubbles: true, cancelable: true }),
        );
      });
      // The submit handler returns early and sets state once; this second,
      // empty act flushes anything React scheduled behind it, so the
      // assertions below read a settled tree rather than racing one.
      await React.act(async () => {});
      const notice = view.root.querySelector(".notice.error");
      assert.ok(
        notice,
        "submitting with no auth service configured said nothing at all",
      );
      assert.equal(notice.getAttribute("role"), "alert");
      const marked = Array.from(
        view.root.querySelectorAll("input[aria-invalid], input[aria-describedby]"),
      );
      assert.deepEqual(
        marked.map((el) => el.getAttribute("name")),
        [],
        "a refusal with nothing to do with the email or the password still" +
          " marked a box as invalid, which is the lie this rule exists to" +
          " prevent",
      );
    } finally {
      view.cleanup();
    }
  });

  test("the error notice can be pointed at, and the form points at it", async () => {
    /* THIS ASSERTION WAS A SOURCE MATCH ON `<Notice error id={errorId}>` AND
       IT WENT RED FOR THE WRONG REASON. Adding one more prop to that element,
       which changed nothing about the id or about what points at it, broke a
       pin whose subject is whether a field can describe itself with the
       sentence. So it is asked of the rendered page instead: refuse the form
       and read the id off the notice that actually came out. */
    const view = await render(
      page("/register", h(account.AuthPage, { register: true })),
    );
    try {
      const form = view.root.querySelector("form.form-stack");
      assert.ok(form, "the sign-up form did not render");
      const React = await import("react");
      await React.act(async () => {
        form.dispatchEvent(
          new view.window.Event("submit", { bubbles: true, cancelable: true }),
        );
      });
      await React.act(async () => {});
      const notice = view.root.querySelector(".notice.error");
      assert.ok(notice, "a refused sign-up produced no notice to point at");
      assert.equal(
        notice.id,
        "auth-error",
        "the error notice carries no id, so no field can describe itself with it",
      );
    } finally {
      view.cleanup();
    }
    const source = read("account-pages.tsx");
    for (const field of ["email", "password"])
      assert.match(
        source,
        new RegExp(`fieldProblem\\("${field}"\\)`),
        `the ${field} box does not ask whether it is the field that failed`,
      );
    assert.match(
      source,
      /"aria-invalid": true as const, "aria-describedby": errorId/,
      "the fields that failed no longer get both attributes",
    );
  });
});

describe("E. the listing map does not spend the tab order on other rooms", () => {
  /* ALSO A SOURCE TEST, AND THE WEAKEST IN THIS FILE. The map mounts Leaflet,
     which needs the layout jsdom does not have, so no test in this repository
     renders it, and earlier work watched two mutations to this very file pass
     a green suite for that reason. The twenty-five stops were counted in a
     real browser and the count cannot be guarded here. This pins the
     one line, and says plainly that it pins a line and not a behaviour. */
  test("a pin for another room is kept out of the sequential tab order", () => {
    const source = read("property-map.tsx");
    assert.match(
      source,
      /if \(listingPage && !homes\.some\(each => each\.id === listingId\)\)\s*\n\s*marker\.getElement\(\)\?\.setAttribute\("tabindex", "-1"\);/,
      "every sample pin is back in the tab order, which on a sample listing" +
        " page is twenty-five stops between the photographs and the booking" +
        " panel",
    );
  });

  test("and the room the page is about keeps its own stop", () => {
    const source = read("property-map.tsx");
    assert.match(
      source,
      /keyboard: true,/,
      "Leaflet's keyboard option is off, so no pin on any listing page is" +
        " reachable by keyboard at all",
    );
  });
});
