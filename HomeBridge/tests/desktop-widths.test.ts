// =============================================================================
// Round RN-DESK. The three dashboard surfaces nobody had ever opened wider
// than a phone, and the one rule that decides whether they stay opened.
//
// MEASURED IN A REAL BROWSER before any of this was written, signed in as a
// fictional student and a fictional landlord against the running local
// Supabase, at 768, 1280 and 1440 by 900. Characters counted off the rendered
// line boxes with a Range per character, not estimated from a font size:
//
//   /notifications  a notice body wrapped at 163 characters on its longest
//                   line, 1045px inside a card 1184px wide. 92 at 768.
//   /bookings/:id/messages
//                   the reading column was 760px glued to the left of an
//                   1184px shell, so 424px carried nothing down a page 2560px
//                   tall, and the box a person writes in began at 1940px.
//   /report         the same 424px, and at 1440 by 900 with the page at the
//                   top, the form's first field began 408px below the fold
//                   and Save 731px below it.
//
// After: 88 characters, a box that begins at 1381px instead of 1940px, and a
// form whose Save button ends at viewport y 879 of 900, so the whole of it is
// above the fold. The numbers and the screenshots are in
// make-it-work/ROUND-DESK.md.
//
// WHAT THESE TESTS ARE FOR. Not the pixels, which no test here can see. Two
// things that a later round could undo without noticing:
//
//   1. that every one of these rules is inside a desktop media query, so the
//      phone and the tablet render exactly what they rendered at 76a829e;
//   2. that the honest block is still the FIRST thing in the DOM on both
//      pages that have one. Moving it into a side column is the whole of this
//      round's layout change, and it is only defensible while linear reading
//      and tab order still reach it before the box. A later round that
//      reorders the JSX to match the visual columns would break that silently.
//
// Source-reading, like card-hierarchy.test.ts and confirm-steps.test.ts,
// because this repository has no DOM test harness.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");

/** The one media block this round added, returned without its comment. */
async function deskBlock() {
  const css = (await src("styles.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  const at = css.lastIndexOf("@media (min-width: 1100px)");
  assert.notEqual(at, -1, "the RN-DESK desktop block is gone");
  let depth = 0;
  let i = css.indexOf("{", at);
  const start = i;
  for (; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) break;
  }
  return css.slice(start, i + 1);
}

test("every rule this round added is behind a desktop media query", async () => {
  const block = await deskBlock();
  const css = (await src("styles.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  for (const selector of [
    ".desk-split",
    ".desk-split-head",
    ".desk-split-aside",
    ".desk-split-main",
    ".notice-feed ",
    ".notice-feed-heading",
  ]) {
    assert.ok(
      block.includes(selector),
      `${selector} is not in the desktop block`,
    );
    const outside = css.split(block).join("");
    assert.ok(
      !outside.includes(selector),
      `${selector} also appears outside the desktop block, so it reaches a phone`,
    );
  }
});

test("the sentence under a heading is capped even where the heading is not", async () => {
  // My own regression, caught by measuring after the change rather than
  // before it: spanning the head across both columns took the report page's
  // subtitle from 107 characters on its longest line to 128, because the
  // element went from 760px wide to 1184px. With the cap it is 103.
  const block = await deskBlock();
  assert.match(
    block,
    /\.desk-split-head \.subtitle\s*\{\s*max-width:\s*720px/,
    "the head's subtitle is no longer capped, so it runs the full shell",
  );
  assert.match(
    block,
    /\.notice-feed-heading \.subtitle\s*\{\s*max-width:\s*720px/,
    "the notification feed's subtitle is no longer capped",
  );
});

test("a notice body cannot run the whole card again", async () => {
  const block = await deskBlock();
  const rule = block.slice(block.indexOf(".notice-feed .notice-item > div"));
  assert.match(
    rule,
    /grid-template-columns:\s*minmax\(0,\s*580px\)\s*auto/,
    "the notice body is no longer capped, which is the 163 character line",
  );
});

test("the honest block is still the first thing on both pages", async () => {
  for (const [file, honest, box] of [
    ["thread-page.tsx", "desk-split-aside", "Write to the other person"],
    ["report-page.tsx", "desk-split-aside", "In your own words"],
  ] as const) {
    const page = await src(file);
    const aside = page.indexOf(honest);
    const main = page.indexOf("desk-split-main");
    const control = page.indexOf(box);
    assert.ok(aside > 0 && main > 0 && control > 0, `${file}: markers missing`);
    assert.ok(
      aside < main && main < control,
      `${file}: the honest block no longer comes before the box in the DOM`,
    );
  }
});

test("both sides of a thread are told apart by more than a word", async () => {
  const page = await src("thread-page.tsx");
  assert.match(
    page,
    /data-mine=\{m\.mine \? "true" : "false"\}/,
    "the message list no longer says which side each message is on",
  );
  const block = await deskBlock();
  assert.ok(
    block.includes('.notice-item[data-mine="true"]'),
    "nothing styles the sent side, so the thread draws as one column again",
  );
  // The tag and the name are what a screen reader hears, and the layout step
  // is for the eye only. Neither replaces the other, so both stay.
  assert.ok(
    page.includes('<span className="tag">them</span>'),
    "the them tag was dropped in favour of the visual step",
  );
});

test("no colour, font or dependency arrived with the layout", async () => {
  const block = await deskBlock();
  for (const forbidden of [
    "#",
    "rgb",
    "hsl",
    "font-family",
    "box-shadow",
    "border-radius",
  ])
    assert.ok(
      !block.includes(forbidden),
      `the desktop block contains ${forbidden}, which is art direction and not layout`,
    );
});
