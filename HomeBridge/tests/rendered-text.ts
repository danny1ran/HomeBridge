/* THE WORDS A PERSON ACTUALLY GETS, as against the words a file spells.
 *
 * WHY THIS EXISTS. RN-PINS measured 160 long literal assertions in this
 * suite's own tests and found 129 of them brittle, 19 of those because they
 * assert a SENTENCE A STUDENT READS by searching the text of a .tsx file. A
 * pin like that is red for the right reason when the words change, and red for
 * the wrong reason when the sentence is reflowed, moved to another file,
 * split across two JSX nodes, or built from a variable. It is also GREEN for
 * the wrong reason: a sentence written inside a branch that never renders, or
 * under `display: none`, or behind an `aria-hidden`, is in the source and is
 * not in front of anybody.
 *
 * So: render the component with the product's own providers and its own
 * stylesheet, take the text, and flatten the whitespace. A sentence that
 * survives this survived React.
 *
 * WHAT IT STILL CANNOT DO, and it is the larger half. This is jsdom. There is
 * no layout, so nothing here knows whether the sentence fits, where it sits,
 * or whether it is above or below anything on the screen; `before()` below is
 * DOCUMENT ORDER, which is reading order for a screen reader and for an
 * unstyled page and is not a position. And there is no voice: nothing in this
 * repository has ever been heard.
 */
import { createElement as h, type ReactElement, type ReactNode } from "react";
import { render, client, type Rendered } from "./dom-harness";

type Lib = { AuthProvider: (p: { children?: ReactNode }) => ReactElement | null };
type Components = { Layout: (p: { children?: ReactNode }) => ReactElement | null };
type Notifications = {
  NoticesProvider: (p: { children?: ReactNode }) => ReactElement | null;
};

/** The product's own providers, so a page renders the way main.tsx renders it.
 *
 *  `pattern` is the route path main.tsx registers the page under, and it
 *  matters for any page that reads a route parameter: a page mounted under
 *  "*" gets `useParams()` with nothing in it, so a listing page renders its
 *  own not-found arm and a test asserting on that page is asserting on the
 *  wrong one while passing. Pass "/properties/:id" with a path of
 *  "/properties/<some id>" to render the page a reader actually reaches.
 */
export async function renderPage(
  file: string,
  exportName: string,
  path = "/",
  pattern = "*",
): Promise<Rendered> {
  const lib = await client<Lib>("lib.tsx");
  const components = await client<Components>("components.tsx");
  const notifications = await client<Notifications>("notifications.tsx");
  const router = await import("react-router-dom");
  const module = await client<Record<string, () => ReactElement | null>>(file);
  const Page = module[exportName];
  if (!Page) throw new Error(`${exportName} is not exported from ${file}`);
  return render(
    h(
      router.MemoryRouter,
      { initialEntries: [path] },
      h(
        lib.AuthProvider,
        null,
        h(
          notifications.NoticesProvider,
          null,
          h(
            components.Layout,
            null,
            h(
              router.Routes,
              null,
              h(router.Route, { path: pattern, element: h(Page) }),
            ),
          ),
        ),
      ),
    ),
  );
}

/** Everything the rendered page says, on one line. */
export function text(view: Rendered): string {
  return (view.root.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Only what a reader would be given: nothing under aria-hidden, nothing the
 *  cascade does not draw. A sentence that is in the markup and hidden is not a
 *  sentence anybody has been told. */
export function visibleText(view: Rendered): string {
  const parts: string[] = [];
  const walk = (node: Element) => {
    if (node.getAttribute("aria-hidden") === "true") return;
    if (node.hasAttribute("inert")) return;
    const style = view.window.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return;
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) parts.push(child.nodeValue ?? "");
      else if (child.nodeType === 1) walk(child as Element);
    }
  };
  walk(view.root);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** True when `first` is read before `second`, with BOTH asserted present.
 *  indexOf returns -1 for an absent string and -1 is less than every real
 *  index, so an order check passes loudest when its subject is missing; this
 *  file's callers are not allowed to repeat that. */
export function before(whole: string, first: string, second: string): boolean {
  const a = whole.indexOf(first);
  const b = whole.indexOf(second);
  if (a === -1) throw new Error(`not on the page at all: ${first}`);
  if (b === -1) throw new Error(`not on the page at all: ${second}`);
  return a < b;
}

/** The words `aria-describedby` really puts on a control, resolved against the
 *  rendered document.
 *
 *  A source-text assertion can see that a file contains `aria-describedby="x"`
 *  and that it contains `id="x"` and still be looking at a page where the two
 *  are in branches that never render together, or where the id moved to
 *  another element. A description that resolves to nothing is SILENCE for the
 *  reader it exists for, and silence is what those assertions cannot tell from
 *  a correct page. This returns one string per id, and throws naming the id
 *  when one is not on the page at all.
 */
export function describedBy(view: Rendered, control: Element): string[] {
  const ids = (control.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean);
  return ids.map((id) => {
    const el = view.document.getElementById(id);
    if (!el)
      throw new Error(
        `aria-describedby="${id}" points at an element that is not on the ` +
          `rendered page, so this control has no description`,
      );
    return (el.textContent ?? "").replace(/\s+/g, " ").trim();
  });
}
