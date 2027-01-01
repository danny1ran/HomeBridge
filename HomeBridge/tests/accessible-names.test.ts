/* EVERY CONTROL A PERSON CAN REACH HAS A NAME, AND HEADINGS DO NOT SKIP.
 *
 * WHY THIS EXISTS. The notes carried two accessibility claims for several
 * rounds with no evidence attached: a heading-level skip on /browse, and "34
 * unnamed icons". ROUND-A11Y measured both and neither reproduced. The icons
 * come from a library and the decorative ones are explicitly hidden; there is
 * not one icon-only button without a name. The two <h1> that looked wrong are
 * on two different pages, one each.
 *
 * So there was nothing to fix. What there was, and still is, is no proof: the
 * suite had no accessibility assertion of any kind, so the next change could
 * quietly introduce exactly what the notes wrongly claimed and no test would
 * notice. This file is that proof, and it is deliberately narrow.
 *
 * WHAT IT CHECKS, on rendered pages rather than on source text, for the reason
 * rendered-text.ts gives: a control written inside a branch that never renders
 * is in the file and is not in front of anybody.
 *   1. Every button and link that a person can reach has an accessible name,
 *      from its own text, its aria-label, or an aria-labelledby.
 *   2. Heading levels descend by one. An <h4> under an <h2> leaves a screen
 *      reader's outline with a hole in it.
 *   3. Every form field has a label, which a placeholder is not.
 *
 * WHAT IT CANNOT DO. This is jsdom: no layout, no colour, no focus ring, no
 * contrast. It cannot tell whether a name is a GOOD name, only that one
 * exists, so "button" would pass. It walks the eighteen pages that render
 * signed out; signed-in-names.test.ts walks the ones behind a profile. A real
 * audit needs a browser and a person.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { renderPage } from "./rendered-text";
import {
  headingLevels,
  headingSkips,
  reachableControls,
  unlabelledFields,
  unnamedControls,
} from "./accessible";

const PAGES: [file: string, exportName: string, path: string, pattern: string][] = [
  ["public-pages.tsx", "Home", "/", "*"],
  ["public-pages.tsx", "Browse", "/browse", "*"],
  ["public-pages.tsx", "PropertyDetails", "/properties/00000000-0000-4000-8000-000000000025", "/properties/:id"],
  ["public-pages.tsx", "About", "/about", "*"],
  ["public-pages.tsx", "Safety", "/safety", "*"],
  ["public-pages.tsx", "NotFound", "/nope", "*"],
  ["v7-pages.tsx", "RentalsMap", "/map", "*"],
  ["v7-pages.tsx", "Landlords", "/landlords", "*"],
  ["start-page.tsx", "StartPage", "/start", "*"],
  ["plan-page.tsx", "PlanPage", "/u/mcmaster", "/u/:uni"],
  ["privacy-page.tsx", "Privacy", "/privacy", "*"],
  ["account-pages.tsx", "AuthPage", "/login", "*"],
  ["password-recovery-page.tsx", "PasswordRecoveryPage", "/forgot-password", "*"],
  ["workspace-pages.tsx", "SettingsPage", "/settings", "*"],
  ["messages-page.tsx", "MessagesPage", "/messages", "*"],
  ["landlord-pages.tsx", "PropertyForm", "/landlord/new", "*"],
  ["landlord-pages.tsx", "Availability", "/landlord/x/availability", "/landlord/:id/availability"],
  ["report-page.tsx", "ReportPage", "/report/x", "/report/:id"],
];

// jsdom has no ResizeObserver and the two pages that draw a map construct one.
// Nothing here measures layout, so an observer that never fires is enough.
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

for (const [file, exportName, path, pattern] of PAGES) {
  test(`${exportName}: every reachable control has an accessible name`, async (t) => {
    const view = await renderPage(file, exportName, path, pattern);
    t.after(() => view.cleanup());
    assert.ok(
      reachableControls(view.root).length > 0,
      `${exportName} rendered no controls at all, so this test would pass for the wrong reason`,
    );
    assert.deepEqual(
      unnamedControls(view.root),
      [],
      `${exportName} has reachable controls a screen reader would announce with no name`,
    );
  });

  test(`${exportName}: heading levels descend by one`, async (t) => {
    const view = await renderPage(file, exportName, path, pattern);
    t.after(() => view.cleanup());
    assert.ok(headingLevels(view.root).length > 0, `${exportName} rendered no headings`);
    assert.deepEqual(headingSkips(view.root), [], `${exportName} skips a heading level`);
  });

  test(`${exportName}: every form field has a label`, async (t) => {
    const view = await renderPage(file, exportName, path, pattern);
    t.after(() => view.cleanup());
    assert.deepEqual(unlabelledFields(view.root), [], `${exportName} has unlabelled form fields`);
  });
}
