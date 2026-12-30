// =============================================================================
// Round Two confirm-in-place steps, measured in a real browser at a
// 375px viewport against a real local Supabase, and the two faults they shared.
//
//  1. Pressing Enter on "Cancel viewing" unmounted the button that had focus.
//     document.activeElement became <body>, and "Yes, cancel" was the 20th of
//     32 focusable things in the document, so someone cancelling without a
//     mouse had to tab to it from the top of the page. "Book a viewing" on the
//     listing page did the same thing.
//  2. A failed cancellation announced itself, because <Notice error> carries
//     role="alert". A successful one announced nothing: the card left the
//     Upcoming list, focus sat on <body>, and the page held zero live regions.
//
// These assertions read the source, in the same way the privacy-page test in
// account-log.test.ts does, because this repository has no DOM test harness.
// They pin the shape of the fix; the behaviour itself was measured in the
// browser and the numbers are in make-it-work/ROUND-DESIGN.md.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");
const uncommented = (s: string) =>
  s
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join("\n");

test("the cancellation step is operable without a mouse", async (t) => {
  const page = uncommented(await src("account-pages.tsx"));

  await t.test("the confirm question takes focus when it appears", () => {
    assert.match(page, /const confirmPrompt = useRef<HTMLParagraphElement>/);
    assert.match(
      page,
      /useEffect\(\(\) => \{\s*if \(pending\) confirmPrompt\.current\?\.focus\(\);\s*\}, \[pending\]\)/,
    );
    assert.match(
      page,
      /<p ref=\{confirmPrompt\} tabIndex=\{-1\}>\s*Cancel this viewing\?/,
    );
  });

  await t.test("a cancellation that works says so out loud", () => {
    assert.match(page, /\[actionDone, setActionDone\] = useState\(""\)/);
    // an earlier change changed this one line and nothing else about it: the
    // notice is the same <Notice>, in the same place, with the same role, and
    // it now carries the ref it is focused by. The assertion is widened to
    // exactly that and no wider, so it still fails if the notice moves, loses
    // its guard, or stops being a <Notice>.
    assert.match(
      page,
      /\{actionDone && <Notice landing=\{doneNotice\}>\{actionDone\}<\/Notice>\}/,
    );
    assert.match(page, /This viewing is cancelled\./);
    assert.match(page, /This viewing is marked completed\./);
  });

  await t.test("the announcement is cleared before the next action", () => {
    const body = page.slice(page.indexOf("async function action("));
    const cleared = body.indexOf('setActionDone("")');
    // An earlier version of this assertion compared indexOf against
    // indexOf and passed on the unfixed file, because a missing string
    // gives -1 and -1 is less than everything. It proved nothing.
    assert.notEqual(cleared, -1, "the handler must clear the last result");
    assert.ok(
      cleared < body.indexOf("await api("),
      "a stale success notice must not survive into the next attempt",
    );
  });
});

test("the booking step is operable without a mouse", async () => {
  const page = uncommented(await src("public-pages.tsx"));
  assert.match(page, /const confirmHeading = useRef<HTMLHeadingElement>/);
  /* The effect was pinned here whole until the reverse direction was measured
     in a browser: dismissing the confirmation dropped focus on <body>, so the
     same effect now restores it. Pinned as the two things it must still do,
     rather than as one exact block, because pinning the block forbids fixing
     the other half of the fault. */
  assert.match(page, /if \(confirm\) confirmHeading\.current\?\.focus\(\);/);
  assert.match(page, /\}, \[confirm\]\)/);
  assert.match(
    page,
    /<h4 ref=\{confirmHeading\} tabIndex=\{-1\}>\s*Confirm your viewing\?/,
  );
});

test("the fix borrows nothing new from the stylesheet", async (t) => {
  const css = await src("styles.css");

  await t.test(
    "focus-visible is scoped to elements the new focus targets are not",
    () => {
      const rule = css.slice(
        css.indexOf("button:focus-visible"),
        css.indexOf("button:focus-visible") + 260,
      );
      assert.match(rule, /button:focus-visible/);
      assert.ok(
        !/\bp:focus-visible\b|\bh4:focus-visible\b|\[tabindex\]:focus-visible/.test(
          rule,
        ),
        "a <p> or <h4> given tabIndex -1 must not draw a ring",
      );
    },
  );

  await t.test(
    "Notice is already role=status, so nothing was invented",
    async () => {
      const lib = await src("lib.tsx");
      assert.match(lib, /role=\{error \? "alert" : "status"\}/);
      assert.match(lib, /className=\{`notice \$\{error \? "error" : ""\}`\}/);
    },
  );

  await t.test(
    "the -1 focus target is a pattern already in the product",
    async () => {
      // Pinned as the three facts rather than as one exact line. The original
      // matched the whole opening tag, so RN-FOCUS's attribute-only
      // aria-labelledby, which does not touch the focus target at all, turned
      // this guard red. That is the third round running to find one of our own
      // source pins forbidding a change to the line it guards, and the remedy
      // is the same one: pin what must be true, not how it is spelled.
      const page = uncommented(await src("public-pages.tsx"));
      const aside = page.slice(
        page.indexOf('<aside\n            className="booking-panel"') >= 0
          ? page.indexOf('<aside\n            className="booking-panel"')
          : page.indexOf('<aside className="booking-panel"'),
      );
      const tag = aside.slice(0, aside.indexOf(">") + 1);
      assert.match(tag, /className="booking-panel"/);
      assert.match(tag, /id="viewing-times"/);
      assert.match(
        tag,
        /tabIndex=\{-1\}/,
        "the booking panel was already a programmatic focus target before this round",
      );
    },
  );
});
