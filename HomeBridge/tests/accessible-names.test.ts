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
 *
 * WHAT IT CANNOT DO. This is jsdom: no layout, no colour, no focus ring, no
 * contrast. It cannot tell whether a name is a GOOD name, only that one
 * exists, so "button" would pass. It does not walk every page, only the four
 * public pages a student meets before signing in. A real audit needs a browser and a person.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { renderPage } from "./rendered-text";

const PAGES: [file: string, exportName: string, path: string, pattern: string][] = [
  ["public-pages.tsx", "Browse", "/browse", "*"],
  ["public-pages.tsx", "Home", "/", "*"],
  ["public-pages.tsx", "About", "/about", "*"],
  ["public-pages.tsx", "Safety", "/safety", "*"],
];

/** The name a screen reader would announce, or "" when there is none. */
function accessibleName(el: Element): string {
  const label = el.getAttribute("aria-label");
  if (label && label.trim()) return label.trim();
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const named = by
      .split(/\s+/)
      .map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
    if (named) return named;
  }
  const title = el.getAttribute("title");
  if (title && title.trim()) return title.trim();
  const own = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  if (own) return own;
  // A link wrapping a picture is named by that picture. textContent does not
  // see an alt attribute, and reporting such a link as unnamed is this test
  // being wrong about the product rather than the product being wrong: on
  // /browse every listing card is exactly this shape.
  const alt = Array.from(el.querySelectorAll<HTMLImageElement>("img[alt]"))
    .map((img) => (img.getAttribute("alt") ?? "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
  return alt;
}

/** A control nobody can reach does not need a name. */
function reachable(el: Element): boolean {
  if (el.getAttribute("aria-hidden") === "true") return false;
  if (el.hasAttribute("hidden")) return false;
  if (el.getAttribute("tabindex") === "-1") return false;
  return !el.closest('[aria-hidden="true"]');
}

for (const [file, exportName, path, pattern] of PAGES) {
  test(`${exportName}: every reachable control has an accessible name`, async (t) => {
    const view = await renderPage(file, exportName, path, pattern);
    t.after(() => view.cleanup());

    const controls = Array.from(
      view.root.querySelectorAll<Element>("button, a[href], [role='button'], [role='link']"),
    ).filter(reachable);

    assert.ok(
      controls.length > 0,
      `${exportName} rendered no controls at all, so this test would pass for the wrong reason`,
    );

    const unnamed = controls
      .filter((el) => !accessibleName(el))
      .map((el) => `<${el.tagName.toLowerCase()}> ${el.outerHTML.slice(0, 120)}`);

    assert.deepEqual(
      unnamed,
      [],
      `${exportName} has ${unnamed.length} reachable control(s) a screen reader would announce with no name`,
    );
  });

  test(`${exportName}: heading levels descend by one`, async (t) => {
    const view = await renderPage(file, exportName, path, pattern);
    t.after(() => view.cleanup());

    const levels = Array.from(view.root.querySelectorAll<Element>("h1, h2, h3, h4, h5, h6"))
      .filter(reachable)
      .map((el) => Number(el.tagName[1]));

    assert.ok(levels.length > 0, `${exportName} rendered no headings`);

    const skips: string[] = [];
    for (let i = 1; i < levels.length; i++)
      if (levels[i] > levels[i - 1] + 1)
        skips.push(`h${levels[i - 1]} is followed by h${levels[i]}`);

    assert.deepEqual(skips, [], `${exportName} skips a heading level: ${skips.join("; ")}`);
  });
}
