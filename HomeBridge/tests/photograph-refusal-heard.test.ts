/* WHAT A LANDLORD IS TOLD WHEN A PHOTOGRAPH IS REFUSED ON A BRAND-NEW LISTING.
 *
 * WHY THIS FILE EXISTS. Measured on the served build at 390 x 844 on
 * 30 December 2026, against the local Supabase: a landlord filled the
 * create-listing form, placed the map pin, attached one photograph and pressed
 * "Create listing & add viewings". The bytes reached the bucket (200), the
 * route that puts a photograph on a listing refused the row (400, with the
 * https sentence from server/src/app.ts), the file was rolled back (200), and
 * the landlord was moved to "Edit your listing." with no photograph and
 * `document.querySelector(".notice.error")` NULL. The product had a sentence
 * for exactly this and the sentence reached nobody.
 * supply-evidence/report-photograph.json is that run.
 *
 * The cause is the shape of the routes, not the words: main.tsx declares
 * /listings/new and /listings/:id/edit as two different <Route> elements, so
 * navigating between them REMOUNTS the form and anything in useState goes with
 * it. The sentence was set with setFormError AFTER the navigate, into a
 * component that no longer existed.
 *
 * WHAT THIS FILE CANNOT DO, said first because it is the larger half.
 *   NOTHING IN THIS HARNESS CAN IMPORT landlord-pages.tsx. A `tsx --test` run
 *   that imports it never exits, measured on 30 December 2026 on the file
 *   exactly as it stood BEFORE this round touched it, so the limit is the
 *   harness's and is not new; tests/disclose-consequences.test.ts:332 already
 *   falls back to reading that file as text for the same reason. So the three
 *   lines inside PropertyForm that use the two pieces below -- reading the
 *   carried sentence, seeding the notice with it, and handing it to the
 *   navigation -- ARE NOT GUARDED BY ANYTHING HERE. A change that reverts any
 *   of them leaves every test in this repository green. They are pinned only
 *   by the browser runs in supply-evidence/, and ROUND-SUPPLY.md section 6
 *   publishes the mutation that proves it.
 *
 *   It is also jsdom. There is no layout, so whether the notice is ON SCREEN
 *   after the focus is a browser fact: report-photograph-after.json has it at
 *   317px of an 844 viewport, reached by scrolling to 2835. And it is not a
 *   screen reader; nothing in this repository has ever been heard.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, createRef } from "react";

const HTTPS_SENTENCE =
  "RabbitNest could not put that photograph on your listing. This database " +
  "only accepts photograph addresses that begin with https, and this site is " +
  "serving its files over http.";

globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-supply-test-anon-key",
  VITE_API_URL: "",
};

const { render, client, closeDom } = await import("./dom-harness");
const { visibleText } = await import("./rendered-text");

type Refusal = {
  CREATED_WITHOUT_PHOTOGRAPH: string;
  photographRefusal: (cause: string) => string;
  carriedFormError: (state: unknown) => string;
};
type Lib = {
  Notice: (p: {
    children?: unknown;
    error?: boolean;
    landing?: { current: HTMLDivElement | null };
  }) => ReturnType<typeof h> | null;
};
let refusal: Refusal;
let lib: Lib;

before(async () => {
  refusal = await client<Refusal>("photograph-refusal.ts");
  lib = await client<Lib>("lib.tsx");
});
after(() => closeDom());

describe("A. the sentence a refused landlord is given", () => {
  test("it says the listing was saved AND why the photograph was not", () => {
    const said = refusal.photographRefusal(HTTPS_SENTENCE);
    assert.ok(
      said.includes("Listing created, but an image upload failed"),
      "the landlord is not told the listing itself survived",
    );
    assert.ok(
      said.includes("begin with https"),
      "the only half a landlord can act on is missing, so they are told to " +
        "retry a thing that cannot succeed",
    );
    assert.ok(
      said.indexOf("Listing created") < said.indexOf("begin with https"),
      "the cause is read before the fact it explains",
    );
  });

  test("with no cause to give it still says what happened to the listing", () => {
    assert.equal(
      refusal.photographRefusal(""),
      refusal.CREATED_WITHOUT_PHOTOGRAPH,
      "an empty cause left the landlord with a dangling sentence",
    );
    assert.ok(
      !refusal.photographRefusal("").endsWith(" "),
      "an empty cause left a trailing space where a sentence should be",
    );
  });
});

describe("B. what the router is allowed to carry", () => {
  test("a sentence handed over in navigation state is read back whole", () => {
    const whole = refusal.photographRefusal(HTTPS_SENTENCE);
    assert.equal(refusal.carriedFormError({ formError: whole }), whole);
  });

  test("the negative control: every other way of arriving says nothing", () => {
    for (const state of [
      null,
      undefined,
      {},
      { formError: "" },
      { formError: 7 },
      { somethingElse: "x" },
      "a string, not an object",
    ])
      assert.equal(
        refusal.carriedFormError(state),
        "",
        `a refusal was shown to a landlord who arrived with ${JSON.stringify(state)}`,
      );
  });
});

describe("C. the notice can be taken to, rendered", () => {
  test("a landing notice is focusable and takes focus when it is given", async () => {
    const ref = createRef<HTMLDivElement>();
    const view = await render(
      h(lib.Notice, { error: true, landing: ref }, "a fictional refusal"),
    );
    try {
      const notice = view.root.querySelector(".notice.error");
      assert.ok(notice, "the refusal rendered no notice at all");
      assert.equal(
        notice.getAttribute("tabindex"),
        "-1",
        "the notice cannot be focused, so nothing can take a landlord to " +
          "it, and on the create-listing form it sits below the whole form",
      );
      assert.equal(
        notice.getAttribute("role"),
        "alert",
        "the refusal is not announced as one",
      );
      assert.equal(ref.current, notice, "the landing ref points elsewhere");
      ref.current?.focus();
      assert.equal(
        view.document.activeElement,
        notice,
        "focusing the landing ref did not move focus to the notice",
      );
      assert.ok(visibleText(view).includes("a fictional refusal"));
    } finally {
      view.cleanup();
    }
  });

  test("the negative control: a notice with no landing ref holds no focus", async () => {
    const view = await render(h(lib.Notice, { error: true }, "no landing"));
    try {
      const notice = view.root.querySelector(".notice.error");
      assert.ok(notice, "the control rendered nothing, so it proves nothing");
      assert.equal(
        notice.getAttribute("tabindex"),
        null,
        "a notice nothing refers to was made focusable anyway, so the " +
          "tabindex above would pass whatever this round did",
      );
      assert.notEqual(view.document.activeElement, notice);
    } finally {
      view.cleanup();
    }
  });
});
