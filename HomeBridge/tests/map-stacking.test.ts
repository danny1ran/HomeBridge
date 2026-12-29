// =============================================================================
// Round What a map pin stands for, what the count beside it counts,
// and the three measured layout defects an earlier change photographed.
//
// What was measured in a real browser before any of this was written, at
// 2317555, against the local Supabase:
//
//   - 50 of the 54 pinned Hamilton listings carried the coordinate pair
//     43.2609, -79.9192 exactly, and 3 more carried 43.26, -79.92. The badge
//     read 54 and resolved to two visible dots. Clicking one opened a popup
//     for one of 53 homes, with nothing saying the other 52 were underneath.
//     They cannot separate at any zoom, because the coordinates are equal.
//   - 64 of the 119 active listings had no pin at all.
//   - the list said "105 homes" beside a map drawing 54, unexplained.
//   - three city chips led to empty maps.
//   - .back-to-top sat wholly inside .rental-book-mobile at 375px, 38x38 of
//     overlap, and was itself under the 44x44 touch minimum.
//   - the withdrawal counter left 4px between "2/6" and "You".
//   - two a.text-link siblings on the booking card met at x=307 with no gap.
//
// Source-reading for the CSS and the markup, like card-hierarchy.test.ts,
// because this repository has no DOM test harness. The pixel numbers live in
// make-it-work/ROUND-DESIGN2.md with the screenshots. The grouping itself is a
// pure function and is tested as one.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { groupByPin, hasMapPin } from "../client/src/listing-views.js";

const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");

const at = (id: string, latitude: number | null, longitude: number | null) => ({
  id,
  latitude,
  longitude,
});

test("homes pinned at the same point become one group, in order", () => {
  const groups = groupByPin([
    at("a", 43.2609, -79.9192),
    at("b", 43.2609, -79.9192),
    at("c", 43.26, -79.92),
    at("d", 43.2609, -79.9192),
  ]);
  assert.equal(groups.length, 2, "two coordinate pairs, two dots");
  assert.deepEqual(
    groups[0].homes.map((h) => h.id),
    ["a", "b", "d"],
    "every home at the point is in the group, in the order given",
  );
  assert.deepEqual(
    groups[1].homes.map((h) => h.id),
    ["c"],
  );
  // The group carries the owners' own coordinates, unchanged.
  assert.equal(groups[0].latitude, 43.2609);
  assert.equal(groups[0].longitude, -79.9192);
});

test("near is not the same as at: nothing is merged by proximity", () => {
  // 43.2609 and 43.26 are about 100m apart. They were two separate dots on the
  // screen an earlier change photographed and they stay two.
  assert.equal(
    groupByPin([at("a", 43.2609, -79.9192), at("b", 43.26, -79.92)]).length,
    2,
  );
  // Six decimal places is about 11cm. Below that, two owners placed one pin.
  assert.equal(
    groupByPin([at("a", 43.26, -79.92), at("b", 43.2600000001, -79.92)]).length,
    1,
  );
});

test("a home on its own is a group of one, and a pinless home is no group", () => {
  const groups = groupByPin([
    at("alone", 43.3, -79.8),
    at("nopin", null, null),
    at("halfpin", 43.3, null),
    at("offworld", 91, -79.8),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(
    groups[0].homes.map((h) => h.id),
    ["alone"],
  );
  // Grouping admits exactly what the map already admitted, and no more.
  assert.equal(hasMapPin(at("nopin", null, null)), false);
});

test("no coordinate is invented to make the map look fuller", async () => {
  const map = await src("property-map.tsx");
  // The marker's position comes from the group, which comes from the owner.
  assert.match(map, /L\.marker\(\[group\.latitude, group\.longitude\]/);
  // No jitter, no scatter, no random offset anywhere in the map.
  assert.doesNotMatch(map, /Math\.random/);
});

test("a pin that covers more than one home says how many, and reaches them", async () => {
  const map = await src("property-map.tsx");
  assert.match(map, /const stacked = homes\.length > 1;/);
  // The count is painted on the pin.
  assert.match(map, /count\.textContent = String\(homes\.length\);/);
  // And spoken, not only painted: an earlier change found a counter that was painted
  // and never spoken, so this one carries its own accessible name.
  assert.match(map, /\$\{homes\.length\} homes at one map pin/);
  // The popup names the number and lists every home under the dot.
  assert.match(map, /\$\{homes\.length\} homes at this pin/);
  assert.match(
    map,
    /for \(const each of homes\) \{[\s\S]*?callbacks\.current\.onDetails\(each\.id\)/,
  );
  // The honest sentence survives in both shapes, singular and plural.
  assert.match(map, /"Listing location supplied by the owner\."/);
  assert.match(map, /"Listing locations supplied by the owners\."/);
});

test("one marker can answer to several homes without fighting itself", async () => {
  const map = await src("property-map.tsx");
  // Every home at a point resolves to the marker that covers it.
  assert.match(
    map,
    /for \(const each of homes\) markers\.current\.set\(each\.id, marker\);/,
  );
  // And the two loops that used to run per id now run per marker, because a
  // shared marker would otherwise be added then removed, or highlighted then
  // unhighlighted, within one pass.
  assert.match(
    map,
    /for \(const marker of new Set\(markers\.current\.values\(\)\)\) \{\n\s+if \(visibleMarkers\.has\(marker\)\)/,
  );
  assert.match(
    map,
    /for \(const marker of new Set\(markers\.current\.values\(\)\)\) \{\n\s+const on =/,
  );
});

test("the count beside the map says what it counts", async () => {
  const page = await src("v7-pages.tsx");
  assert.match(
    page,
    /const pinnedCityHomes = cityHomes\.filter\(hasMapPin\)\.length;/,
  );
  assert.match(
    page,
    /const unpinnedCityHomes = cityHomes\.length - pinnedCityHomes;/,
  );
  // It appears only when the two numbers actually differ.
  assert.match(page, /\{unpinnedCityHomes > 0 && \(/);
  // It says how many are on the map, how many are not, and why not.
  assert.match(
    page,
    /of them are on the map\. The other \$\{unpinnedCityHomes\} have no pin from their owner yet/,
  );
  assert.match(
    page,
    /no owner has placed a pin, so the map beside this list is empty\. The list is complete\./,
  );
});

test("a city chip that leads to an empty map says so before it is pressed", async () => {
  const page = await src("v7-pages.tsx");
  assert.match(page, /data-unpinned=\{pinnedIn\(name\) === 0 \|\| undefined\}/);
  assert.match(page, /nothing on the map yet, list only/);
  assert.match(page, /has no homes on the map yet\. The list still works\./);
  const css = await readFile(
    new URL("../client/src/landing-v7.css", import.meta.url),
    "utf8",
  );
  /* A cue beyond colour that costs no width. A leading dot was tried first and
     measured at 12px per chip, 36px across the three, which overflowed the
     473px row at 1024 with a filter on and clipped the last chip. */
  assert.match(
    css,
    /\.v7-map-cities button\[data-unpinned\] \{\n\s+text-decoration: underline dotted;/,
  );
  assert.doesNotMatch(css, /\.v7-map-cities button\[data-unpinned\]::before/);
});

test("the back-to-top button clears the booking bar and meets 44x44", async () => {
  const css = await readFile(
    new URL("../client/src/styles.css", import.meta.url),
    "utf8",
  );
  // Conditional on the bar being on the page, which keeps an earlier change reason
  // for taking the global 72px away intact.
  assert.match(
    css,
    /body:has\(\.rental-book-mobile\) \.back-to-top \{\n\s+bottom: calc\(14px \+ 48px \+ 8px \+ env\(safe-area-inset-bottom\)\);/,
  );
  // At the bar's own breakpoint, not the button's.
  const conditional = css.indexOf("body:has(.rental-book-mobile) .back-to-top");
  const guard = css.lastIndexOf("@media (max-width: 767px)", conditional);
  assert.ok(
    guard > -1 && conditional - guard < 1400,
    "the rule sits inside the bar's breakpoint",
  );
  // 44x44 of target under a 38px circle, so no extra pixel is painted over the
  // reading column an earlier change measured.
  /* Explicit width and height, not `inset: -3px`. Measured in Chrome on the
     real button: as an absolutely positioned child of a `display: grid`
     element, the inset shorthand extended the hit area at the top and left and
     NOT at the right and bottom, so elementFromPoint 2px below the circle
     still returned the page behind it. 44x44 stated outright hits on all six
     points tested. */
  assert.match(
    css,
    /\.back-to-top::after \{\n\s+content: "";\n\s+position: absolute;\n\s+top: -3px;\n\s+left: -3px;\n\s+width: 44px;\n\s+height: 44px;\n\s+\}/,
  );
  // The circle itself is still 38px: the fix adds reach, not paint.
  assert.match(css, /\.back-to-top \{\n\s+width: 38px;\n\s+height: 38px;/);
});

test("the withdrawal counter does not touch the words after it", async () => {
  const css = await readFile(
    new URL("../client/src/styles.css", import.meta.url),
    "utf8",
  );
  const rule = css.slice(
    css.indexOf('content: counter(withdraw-fact) "/6" / ""'),
  );
  const left = /left: (-\d+)px;/.exec(rule);
  const width = /width: (\d+)px;/.exec(rule);
  assert.ok(left && width);
  const gap = Number(left![1]) * -1 - Number(width![1]);
  assert.equal(gap, 8, "8px between the numeral and the first word, not 4px");
  // And the numeral is unchanged in everything else: still generated, still
  // with empty alternative text, so the accessibility tree does not move.
  assert.match(rule, /counter\(withdraw-fact\) "\/6" \/ ""/);
});

test("the booking card's two links are two rows, not one run of words", async () => {
  const css = await readFile(
    new URL("../client/src/styles.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /\.appointment-info > \.text-link \{\n\s+display: flex;\n\s+width: fit-content;\n\}/,
  );
  assert.match(
    css,
    /\.appointment-info > \.text-link \+ \.text-link \{\n\s+margin-top: 8px;\n\}/,
  );
  // Neither link's words moved.
  const page = await src("account-pages.tsx");
  assert.match(page, /Messages about this viewing/);
  assert.match(page, /Write down what happened at this viewing/);
});
