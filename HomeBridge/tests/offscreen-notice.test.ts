// =============================================================================
// Round The defect eight rounds walked past.
//
// Measured in Chrome at 375x812 against a real local Supabase, with a real
// booking, before anything was changed:
//
//   after "Yes, cancel", two upcoming cards, the second one cancelled:
//     the role="status" notice  getBoundingClientRect().top = -281
//     scrollY 690, innerHeight 812, document.activeElement = BODY
//   after "Mark completed", owner, one past card:
//     the same notice at top = -105, bottom = -35, activeElement = BODY
//
// So the one sentence confirming that a viewing at a stranger's address is
// called off rendered above the top of the screen and nothing scrolled to it.
// Eight rounds argued about whether that sentence is ANNOUNCED to a screen
// reader. None of them checked whether it was ON SCREEN. A sighted student
// pressed the button and saw nothing happen at all.
//
// One change serves both readers: focus it. The browser scrolls a focused
// element into view, and focus is the reliable channel for the spoken half
// where a live region inserted with its text already inside it is not.
//
// These assertions read the source, like confirm-steps.test.ts beside them and
// for the same reason: this repository has no DOM test harness. They pin the
// shape. THE NUMBERS ABOVE AND BELOW WERE MEASURED IN A BROWSER, and a passing
// run of this file is not evidence that anything is on screen. The after
// measurements are in make-it-work/offscreen-evidence/03-after-fix.txt.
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

test("the result of cancelling or completing is taken to the person", async (t) => {
  await t.test(
    "Notice can be a focus target, and only when asked",
    async () => {
      const lib = uncommented(await src("lib.tsx"));
      assert.match(lib, /landing\?: RefObject<HTMLDivElement \| null>/);
      assert.match(lib, /ref=\{landing\}/);
      assert.match(lib, /tabIndex=\{landing \? -1 : undefined\}/);
      // The eighteen other callers must render exactly what they rendered
      // before, so the attribute has to be absent rather than present-and-empty.
      assert.ok(
        !/tabIndex=\{-1\}/.test(
          lib.slice(lib.indexOf("export function Notice")),
        ),
        "an unasked Notice must not become focusable",
      );
    },
  );

  await t.test(
    "the bookings page moves focus there on completion",
    async () => {
      const page = uncommented(await src("account-pages.tsx"));
      assert.match(page, /const doneNotice = useRef<HTMLDivElement>\(null\)/);
      assert.match(
        page,
        /useEffect\(\(\) => \{\s*if \(actionDone\) doneNotice\.current\?\.focus\(\);\s*\}, \[actionDone\]\)/,
      );
      // One handler serves both the student cancelling and the owner marking a
      // viewing completed, so one effect covers both. If that ever splits, the
      // two sentences below have to be re-measured separately.
      const body = page.slice(page.indexOf("async function action("));
      assert.match(body, /This viewing is cancelled\./);
      assert.match(body, /This viewing is marked completed\./);
    },
  );

  await t.test(
    "Chrome's own ring is suppressed, by the house rule",
    async () => {
      const css = await src("styles.css");
      const rule = css.slice(
        css.indexOf('.appointment-actions > p[tabindex="-1"]:focus'),
      );
      const head = rule.slice(0, rule.indexOf("}") + 1);
      // Measured: confirming by KEYBOARD made the notice match :focus-visible
      // and Chrome painted outline-style "auto", rgb(238,238,238). an earlier change
      // two existing selectors do not match a .notice, so this is one more
      // selector on the same rule and not a new rule.
      assert.match(head, /\.notice\[tabindex="-1"\]:focus/);
      assert.match(head, /outline: none;/);
      assert.ok(
        !/#[0-9a-fA-F]{3,8}|rgb|var\(/.test(head),
        "the rule must introduce no colour",
      );
    },
  );
});

test("a reader jumping by control is not carried past the warnings", async (t) => {
  // an earlier change proved linear reading hears both warnings first, and the
  // tests pinning that order pass. They passed while this hole was open, which
  // is worth saying out loud: pinned DOM order says nothing about where a
  // rotor jump lands. Measured in Chrome: on /report the first form control is
  // the <select>, accessible name "What happened" (NOT the textarea, which
  // ROUND-VOICEOVER.md section 3 item 4 says; corrected in ROUND-OFFSCREEN.md)
  // and its description was empty.
  // THE REPAIR. Two sub-tests here asserted the WIRING by looking for three
  // strings in report-page.tsx and two in thread-page.tsx: a `<strong id=...>`
  // written exactly that way, and an `aria-describedby="..."` written exactly
  // that way. Four of the ten pins RN-PINS measured in this file were those,
  // and they are the clearest example of the whole problem. They go red when
  // prettier moves a line break inside the <strong>, when the element becomes
  // a <b> or a <span>, or when the id is set from a constant instead of a
  // literal, none of which a reader can tell. They stay GREEN when the
  // description points at an id that has moved to another element, which is
  // the one failure this test exists to catch and the one it cannot see.
  //
  // Both are now resolved against the rendered document, where a description
  // either produces words or throws naming the id:
  //   /report  tests/report-and-withdraw.test.ts, "the page says what happens
  //            to a report, before the box"
  //   /thread  tests/thread-page-rendered.test.ts, "the box's own description
  //            resolves to that sentence and not to nothing"
  // Measured both ways as probes R4-T1 and R4-T2 in
  // make-it-work/pins2-evidence. Removed here.

  await t.test(
    "neither page gained a second copy of a settled sentence",
    async () => {
      for (const [file, sentence] of [
        ["report-page.tsx", "Nobody reads it."],
        [
          "thread-page.tsx",
          "RabbitNest does not read, check or filter what you write.",
        ],
      ] as const) {
        const page = await src(file);
        const hits = page.split(sentence).length - 1;
        assert.equal(hits, 1, `${sentence} must exist once in ${file}`);
      }
    },
  );
});

test("an appointment card says which viewing it is", async () => {
  const page = uncommented(await src("account-pages.tsx"));
  // an earlier change: role article, aria-label null, so a rotor held a run of text
  // and no card. Named from the two things already on it, by reference, so no
  // word is duplicated and the name follows the card when the card changes.
  assert.match(
    page,
    /aria-labelledby=\{`appointment-\$\{a\.id\}-home appointment-\$\{a\.id\}-when`\}/,
  );
  assert.match(page, /<h2 className="card-title" id=\{`appointment-\$\{a\.id\}-home`\}>/);
  assert.match(page, /<p id=\{`appointment-\$\{a\.id\}-when`\}>/);
  assert.ok(
    !/aria-label="[^"]*viewing/i.test(page),
    "the name must be borrowed, not retyped",
  );
});
