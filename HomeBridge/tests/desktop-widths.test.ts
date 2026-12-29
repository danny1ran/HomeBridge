// =============================================================================
// Round The three dashboard surfaces nobody had ever opened wider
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

/**
 * There are now TWO desktop blocks, not one, and this helper takes
 * the query as an argument instead of hard-coding 1100.
 *
 * an earlier change wrote one block at min-width: 1100px and recorded, as a fault
 * against itself, that 1100 was a chosen number and that nothing between 820
 * and 1100 had been looked at. Measured at 1099px, one pixel under it, the
 * landlord's notification list still wrapped a notice body at 151 characters
 * and its own subtitle at 154 - the subtitle WORSE than the 138 that an earlier change
 * reported at 1280 as the defect. A text cap needs no room, so it has no
 * business waiting for 1100px; `.desk-split` needs room, because at 901px its
 * main column would be about 377px wide. One query was carrying two rules with
 * two different natural widths, so the feed's four rules moved to
 * min-width: 901px, which is the owner's own desktop floor and already in
 * landing-v7.css and in styles.css. Nothing in either block reaches below
 * 901px, which is what the first test below still holds.
 */
async function blockAt(query: string) {
  const css = (await src("styles.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  const at = css.lastIndexOf(`@media (min-width: ${query})`);
  assert.notEqual(at, -1, `the ${query} desktop block is gone`);
  let depth = 0;
  let i = css.indexOf("{", at);
  const start = i;
  for (; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) break;
  }
  return css.slice(start, i + 1);
}
const deskBlock = () => blockAt("1100px");
const capBlock = () => blockAt("901px");

/**
 * an earlier change REWRITES THIS TEST RATHER THAN DELETING IT, because the claim it
 * used to make is no longer the claim worth holding, and the reason is
 * measured.
 *
 * It used to say that every rule these rounds added sits inside a desktop
 * media query, "so it reaches a phone" being the failure it guarded. Opened at
 * real tablet viewports, that guard was protecting a phone from a rule that
 * cannot touch it. The three text caps are `max-width: 580px`, and a 580px cap
 * is self-limiting: on any viewport where the element is already narrower than
 * 580px it does nothing at all. Measured on the running stack, those elements
 * are 255 to 496px wide at 375 to 540, and characters per line AND document
 * height are identical at 375, 390, 430, 540 and 600 before and after the
 * caps lost their query. What the query was actually doing was leaving the
 * band from 601 to 900 uncapped, where the same four elements ran to 97, 103,
 * 119, 125, 127 and 133 characters.
 *
 * So the division this test now holds is the one that survived measurement:
 * LAYOUT rules need room and stay behind a query; TEXT CAPS need none and must
 * not be behind one, because a query on a self-limiting cap can only ever
 * exclude widths that needed it. A later round that tidies the caps back into
 * the 901px block would silently restore 119 characters at 900px, so the
 * second half of this test fails if they go back.
 */
test("layout rules stay behind a query and text caps stay out of one", async () => {
  const split = await deskBlock();
  const caps = await capBlock();
  const css = (await src("styles.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  // Layout, and it needs the room. Still at 1100px.
  for (const selector of [
    ".desk-split",
    ".desk-split-head",
    ".desk-split-aside",
    ".desk-split-main",
  ]) {
    assert.ok(split.includes(selector), `${selector} left the 1100px block`);
    assert.ok(
      !css.split(split).join("").includes(selector),
      `${selector} also appears outside the block, so it reaches a phone`,
    );
  }
  // The notice row's grid is layout too, and it is what still needs 901px.
  assert.ok(
    caps.includes(".notice-feed .notice-item > div"),
    "the notice row's grid left the 901px block",
  );
  // The text caps, which must NOT be inside either block.
  for (const selector of [
    ".notice-feed-heading .subtitle",
    ".notice-feed .notice-item > div > p:not(.eyebrow)",
    ".record-heading .subtitle",
    ".narrow.left.wide .notice",
  ]) {
    assert.ok(css.includes(selector), `${selector} is gone from the file`);
    assert.ok(
      !split.includes(selector) && !caps.includes(selector),
      `${selector} went back inside a media query, which leaves 601 to 900 uncapped`,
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
  // an earlier change CORRECTS an earlier change'S CAP, NOT ITS IDEA, AND THIS TEST IS WHERE
  // THAT IS RECORDED. 720px is right for the line above, which really is 14px
  // and really does land at 103 characters. The two below compute to 12px,
  // because `.section-heading p:not(.eyebrow)` sets that, and at 720px they
  // measured 118 and 115 characters - still most of the way to the defect.
  // 580px is this file's own proven figure for 12px text: it is the text
  // column of the notice row, whose body measures 89. Measured per element
  // after the change, because borrowing a neighbour's figure is how the 720
  // arrived here: the feed's subtitle 118 -> 92, /record's intro 197 -> 98.
  //
  // an earlier change: these three are still 580px and still measured per element.
  // They are no longer looked for inside the 901px block, because they are no
  // longer inside it - see the test above for why, and ROUND-TABLET.md for the
  // figures. The values and the per-element reasoning are unchanged.
  const css = await src("styles.css");
  assert.match(
    css,
    /\.notice-feed-heading \.subtitle\s*\{\s*max-width:\s*580px/,
    "the notification feed's subtitle is back to a 12px line over 100 characters",
  );
  assert.match(
    css,
    /\.record-heading \.subtitle\s*\{\s*max-width:\s*580px/,
    "/record's intro is uncapped again, which is a 197 character line at 1440",
  );
  assert.match(
    css,
    /\.narrow\.left\.wide \.notice\s*\{\s*max-width:\s*580px/,
    "the listing form's notice is uncapped again, which is 134 characters at 900px",
  );
  // an earlier change adds the fourth. Until this round the notice BODY had no cap at
  // all below 901px: the grid caps the column, not the paragraph, so at 820px
  // the body read 103 characters and at 900px 119. Measured after: 89 at
  // every width from 601 up, and unchanged at 375, 390, 430, 540 and 600.
  assert.match(
    css,
    /\.notice-feed \.notice-item > div > p:not\(\.eyebrow\)\s*\{\s*max-width:\s*580px/,
    "the notice body lost its own cap, which is 119 characters at 900px again",
  );
});

test("a notice body cannot run the whole card again", async () => {
  const block = await capBlock();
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
  // an earlier change extends this to the text caps now that they sit outside both
  // media blocks: the rules moved, so the guard has to move with them or it
  // stops covering the thing it was written to cover.
  const css = await src("styles.css");
  const tail = css.slice(css.lastIndexOf(".notice-feed-heading .subtitle"));
  const block = (await deskBlock()) + (await capBlock()) + tail;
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

// =============================================================================
// The owner's own reading cap on the appointments page, which had
// never once taken effect.
//
// MEASURED on the real local stack at 1440x900, signed in through the
// product's own login form as a fictional student and a fictional landlord:
// getComputedStyle on `.page.v7-bookings-content` answered max-width 1280px,
// while every sibling rule in the same block of landing-v7.css applied - the
// label painted rgb(174, 53, 45) from `--v7-accent-ink`, the h1 resolved to
// 57.6px from its clamp. `.v7-bookings-content` and `.page` are both one
// class, so the later sheet won and the owner's 1044px lost, at every width
// above 1044, for the whole life of the project. The element measured 1280px
// wide at 1280 and 1280px wide at 1440.
//
// The repair is the selector and nothing else: `.page.v7-bookings-content`.
// The value is still the owner's, still written once, still in his file. It
// reverts by deleting `.page` from the selector. After: the content column
// measures 1044px at both 1280 and 1440, and the card inside it 948px.
//
// THIS IS THE ONE CHANGE THIS ROUND MADE OUTSIDE THE DESKTOP MEDIA BLOCKS, and
// it is deliberate: a cascade defect has no breakpoint, and hiding the repair
// behind one would have left the bug alive between 1045 and 1099 for no
// reason anybody could state. Measured, its whole footprint below 1100px is
// that 55px band; at 768, 820, 900, 901, 950, 999, 1000 and 1044 the page's
// geometry is identical before and after, because the element is narrower
// than the cap there.
// =============================================================================
test("the appointments page's reading cap is the owner's and now applies", async () => {
  const v7 = await src("landing-v7.css");
  assert.match(
    v7,
    /\.page\.v7-bookings-content\s*\{\s*max-width:\s*1044px/,
    "the appointments cap lost its specificity again, so .page's 1280px wins",
  );
  assert.ok(
    !/(^|[^.a-zA-Z-])\.v7-bookings-content\s*\{/m.test(v7),
    "a one-class .v7-bookings-content rule is back, and .page will beat it",
  );
  const styles = await src("styles.css");
  assert.ok(
    !styles.includes("1044px"),
    "1044px has been copied into styles.css, so the owner's value now has two homes",
  );
});

test("/record's heading carries the one class its cap is scoped by", async () => {
  const page = await src("record-page.tsx");
  assert.ok(
    page.includes('className="section-heading record-heading"'),
    "the record page's heading lost the class, so its 197 character line is back",
  );
  // Scoped on purpose. `.section-heading` is the shared heading pattern on
  // /listings, /saved and the dashboards, and capping the paragraph under all
  // of them would be a product-wide typographic decision taken off one page's
  // measurement. One class, one page, one measured defect.
  const styles = await src("styles.css");
  assert.ok(
    !/\.section-heading \.subtitle\s*\{\s*max-width/.test(styles),
    "the cap was widened to every .section-heading, which no measurement supports",
  );
});
