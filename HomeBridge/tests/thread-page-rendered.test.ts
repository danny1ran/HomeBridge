/* THE ONE SENTENCE A PERSON MUST READ BEFORE THEY TYPE, TAKEN FROM THE PAGE.
 *
 * WHY THIS FILE EXISTS. Three separate tests asserted the thread page's
 * no-filter guarantee -- "RabbitNest does not read, check or filter what you
 * write" -- and all three did it by searching the TEXT of thread-page.tsx:
 *
 *   booking-messages.test.ts  the sentence is there, and before "<form"
 *   card-weight.test.ts       the sentence is there, and said only once
 *   disclose-consequences.test.ts
 *                             the sentence is there, and the file contains
 *                             the strings "aria-describedby" and
 *                             "id=\"thread-no-filter\""
 *
 * RN-PINS classified all three as prose located in source, and the third is
 * the clearest case in the whole population of a pin that looks like it
 * protects a reader and does not. A page can contain the characters
 * `aria-describedby` and the characters `id="thread-no-filter"` and still
 * point the one at nothing, because the id can move, be renamed on the element
 * that carries it, or be rendered in a branch that this one is not in. A
 * description that points at a missing id is SILENCE, and silence is exactly
 * what that assertion cannot distinguish from a correct page.
 *
 * So the subject here is the rendered thread page, with the thread open,
 * mounted with the product's own providers and its own stylesheet, against a
 * stubbed transport. The three facts are asserted as facts: the sentence is in
 * front of a reader, it is read before the box, it is said once, and the box's
 * own description resolves to the element that carries it.
 *
 * WHAT THIS DOES NOT COVER, and it is the larger half.
 *   - It is jsdom. There is no layout: "before" below is DOCUMENT ORDER, which
 *     is reading order for a screen reader and for an unstyled page, and is
 *     not a position on a screen. The measurement that the bullet and the box
 *     sit 1041px apart at 375px was made in a browser and is not re-made here.
 *   - It is not a screen reader. Whether `aria-describedby` is ANNOUNCED is
 *     checked by nothing in this repository, and nothing in this product has
 *     ever been heard. All this file can say is that the description resolves
 *     to words rather than to nothing.
 *   - The transport is this file's, not the server's. The four answers below
 *     are stubs; what the real endpoint returns is guarded by
 *     booking-messages.test.ts against a real database.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactElement, type ReactNode } from "react";

const BOOKING = "44444444-0000-4000-8000-00000000000b";
const NO_FILTER = "RabbitNest does not read, check or filter what you write.";

/* lib.tsx decides `configured` at module scope the first time it is imported,
   and an unconfigured client renders the closed-conversation panel instead of
   a box to type in, so there would be no form to be read before. */
globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-pins2-test-anon-key",
  VITE_API_URL: "",
};

const { render, client, closeDom } = await import("./dom-harness");
const { visibleText } = await import("./rendered-text");

type Lib = {
  AuthProvider: (p: { children?: ReactNode }) => ReactElement | null;
};
type Components = {
  Layout: (p: { children?: ReactNode }) => ReactElement | null;
};
type Notifications = {
  NoticesProvider: (p: { children?: ReactNode }) => ReactElement | null;
};

let lib: Lib;
let components: Components;
let notifications: Notifications;
let router: typeof import("react-router-dom");
let ThreadPage: () => ReactElement | null;

/** Fictional answers on 127.0.0.1, for the two calls the page makes. */
function stubTransport(): void {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(
      typeof input === "string" ? input : ((input as Request).url ?? input),
    );
    const body = url.includes(`/bookings/${BOOKING}/messages`)
      ? { open: true, messages: [], swept: 0 }
      : url.includes("/bookings")
        ? [
            {
              id: BOOKING,
              title: "Quiet room on Fictional Lane",
              start_time: "2027-01-12T16:00:00.000Z",
              end_time: "2027-01-12T16:30:00.000Z",
            },
          ]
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
  stubTransport();
  lib = await client<Lib>("lib.tsx");
  components = await client<Components>("components.tsx");
  notifications = await client<Notifications>("notifications.tsx");
  router = await import("react-router-dom");
  ThreadPage = (
    await client<{ ThreadPage: () => ReactElement | null }>("thread-page.tsx")
  ).ThreadPage;
});
after(() => closeDom());

async function openThread() {
  const route = `/bookings/${BOOKING}/messages`;
  return render(
    h(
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
            h(
              router.Routes,
              null,
              h(router.Route, {
                path: "/bookings/:id/messages",
                element: h(ThreadPage),
              }),
            ),
          ),
        ),
      ),
    ),
  );
}

/** Document order of two elements, which is reading order and not position. */
function readFirst(root: ParentNode, a: Element, b: Element): boolean {
  const all = Array.from(root.querySelectorAll("*"));
  return all.indexOf(a) < all.indexOf(b);
}

describe("the thread page's no-filter guarantee, rendered", () => {
  test("a person who opens the page is told it, and told it before the box", async () => {
    const view = await openThread();
    try {
      const said = visibleText(view);
      assert.ok(
        said.includes(NO_FILTER),
        `the no-filter sentence is not in front of a reader. Page said: ${said.slice(0, 300)}`,
      );
      const box = view.root.querySelector("textarea");
      assert.ok(
        box,
        "the thread page rendered no box to type in, so there is nothing for the sentence to come before; the stub or the open-thread gate has changed",
      );
      const carrier = Array.from(view.root.querySelectorAll("strong")).find(
        (el) => (el.textContent ?? "").replace(/\s+/g, " ").includes(NO_FILTER),
      );
      assert.ok(carrier, "the sentence is on the page but not in bold");
      assert.ok(
        readFirst(view.root, carrier, box),
        "the box is read before the sentence that says what happens to what is typed into it",
      );
    } finally {
      view.cleanup();
    }
  });

  test("it is said once, in one voice, and not again under the box", async () => {
    const view = await openThread();
    try {
      const said = visibleText(view);
      // The defect this replaced a pin for: the <small> under the textarea
      // said the same guarantee in a second set of verbs, so a reader who
      // noticed had to decide which list was authoritative.
      assert.equal(
        said.split("does not read, check or filter").length - 1,
        1,
        "the no-filter guarantee is stated more than once on the rendered page",
      );
      assert.equal(
        said.split("translated").length - 1,
        1,
        "the no-translation fact is stated more than once",
      );
      assert.ok(
        !said.includes("read by anything"),
        "the second voice is back under the box",
      );
    } finally {
      view.cleanup();
    }
  });

  test("the box's own description resolves to that sentence and not to nothing", async () => {
    const view = await openThread();
    try {
      const box = view.root.querySelector("textarea");
      assert.ok(box, "no box to describe");
      const ids = (box.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .filter(Boolean);
      assert.ok(
        ids.length > 0,
        "the box has no description, so a reader who jumps by form control hears none of the block above it",
      );
      const described = ids
        .map((id) => view.document.getElementById(id))
        .filter((el): el is HTMLElement => el !== null);
      assert.equal(
        described.length,
        ids.length,
        `aria-describedby points at an id that is not on the page: ${ids.join(" ")}. A description that resolves to nothing is silence, and the source-text assertion this replaced could not tell the two apart`,
      );
      assert.ok(
        described.some((el) =>
          (el.textContent ?? "").replace(/\s+/g, " ").includes(NO_FILTER),
        ),
        `the box is described, but not by the guarantee: ${described.map((el) => el.textContent).join(" | ")}`,
      );
    } finally {
      view.cleanup();
    }
  });
});
