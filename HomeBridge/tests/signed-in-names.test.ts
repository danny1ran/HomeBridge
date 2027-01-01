/* THE PAGES BEHIND A SIGN-IN, HELD TO THE SAME THREE RULES.
 *
 * accessible-names.test.ts walks the eighteen pages that render signed out and
 * says in its own head that it does not reach the ones behind a profile. Those
 * are the pages a student and an owner use after they commit to the product:
 * the dashboard, the appointments, the saved homes, the listings, the viewing
 * times, the record, the notices, the profile and a live thread.
 *
 * Each is rendered with the product's own <Protected>, a stored session and a
 * stubbed transport holding FICTIONAL rows, because an empty page passes every
 * one of these checks by having nothing on it. So each page also names words
 * that only its filled-in state contains.
 *
 * WHAT IT CANNOT DO is what accessible-names.test.ts cannot do. It is jsdom:
 * no layout, no focus ring, no contrast, and nobody has listened to it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { headingSkips, unlabelledFields, unnamedControls } from "./accessible";
import { open, PAGES, unstubbed } from "./signed-in";

for (const page of PAGES) {
  const who = `${page[1]} as a ${page[2]}`;
  test(`${who}: names, heading order and labels`, async (t) => {
    const view = await open(page);
    t.after(() => view.cleanup());
    assert.deepEqual(unnamedControls(view.root), [], `${who} has controls with no name`);
    assert.deepEqual(headingSkips(view.root), [], `${who} skips a heading level`);
    assert.deepEqual(unlabelledFields(view.root), [], `${who} has unlabelled form fields`);
  });
}

test("every call these pages made was answered by a fictional row", () => {
  assert.deepEqual([...new Set(unstubbed)], []);
});
