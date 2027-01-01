/* Three questions asked of a rendered page, shared by accessible-names.test.ts
 * (signed out) and signed-in-names.test.ts so the two cannot drift apart. What
 * they can and cannot tell is written at the top of accessible-names.test.ts. */

/** The name a screen reader would announce, or "" when there is none. */
export function accessibleName(el: Element): string {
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
export function reachable(el: Element): boolean {
  if (el.getAttribute("aria-hidden") === "true") return false;
  if (el.hasAttribute("hidden")) return false;
  if (el.getAttribute("tabindex") === "-1") return false;
  return !el.closest('[aria-hidden="true"]');
}

const snip = (el: Element) => el.outerHTML.slice(0, 120);

export function reachableControls(root: ParentNode): Element[] {
  return Array.from(
    root.querySelectorAll<Element>("button, a[href], [role='button'], [role='link']"),
  ).filter(reachable);
}

/** Every reachable control a screen reader would announce with no name. */
export function unnamedControls(root: ParentNode): string[] {
  return reachableControls(root).filter((el) => !accessibleName(el)).map(snip);
}

export function headingLevels(root: ParentNode): number[] {
  return Array.from(root.querySelectorAll<Element>("h1, h2, h3, h4, h5, h6"))
    .filter(reachable)
    .map((el) => Number(el.tagName[1]));
}

/** Every place the outline drops by more than one level. */
export function headingSkips(root: ParentNode): string[] {
  const levels = headingLevels(root);
  return levels.flatMap((level, i) =>
    i && level > levels[i - 1] + 1 ? [`h${levels[i - 1]} is followed by h${level}`] : [],
  );
}

/** Every form field with no label. A placeholder is not one: it goes away as
 *  soon as somebody types. */
export function unlabelledFields(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll<Element>("input, select, textarea"))
    .filter((el) => el.getAttribute("type") !== "hidden" && reachable(el))
    .filter(
      (el) =>
        !el.getAttribute("aria-label")?.trim() &&
        !el.getAttribute("aria-labelledby") &&
        !el.closest("label") &&
        !(el.id && root.querySelector(`label[for="${el.id}"]`)),
    )
    .map(snip);
}
