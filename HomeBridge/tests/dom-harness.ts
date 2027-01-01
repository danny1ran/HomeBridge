/* A render harness for the client.
 *
 * Every other test in this repository either stands up a database or reads a
 * source file as text. None of them has ever rendered a component, so a change
 * that keeps the source looking right and breaks the page it produces has
 * always passed. This file renders real components into a real DOM with the
 * product's real stylesheet attached, so the computed style and the
 * accessibility attributes of an element that actually exists can be asserted.
 *
 * It is a DOM, not a browser and not a screen reader. There is no layout here:
 * jsdom computes the cascade but gives every box a zero size, so nothing in
 * this file can tell whether two elements overlap, whether text fits, or
 * whether a person can hear a message. Widths are measured in a browser by
 * other work; being heard has never been measured at all.
 */
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { ReactElement } from "react";

const here = dirname(fileURLToPath(import.meta.url));
const clientDir = join(here, "..", "client", "src");

registerHooks(
  (await import(new URL("./dom-env.mjs", import.meta.url).href)) as Parameters<
    typeof registerHooks
  >[0],
);

/** The product's own stylesheet, with Tailwind's @import dropped.
 *  Dropping it means Tailwind's utility classes are absent, so a rule this
 *  harness cannot see is always a rule that does nothing, never one that
 *  hides something. The hand-written rules, which is where the component
 *  classes live, are parsed exactly as written. */
export function productStylesheet(): string {
  return readFileSync(join(clientDir, "styles.css"), "utf8").replace(
    /@import\s+["'][^"']*["'];?/g,
    "",
  );
}

export type Rendered = {
  window: Window & typeof globalThis;
  document: Document;
  root: HTMLElement;
  html: string;
  cleanup: () => void;
};

type Dom = {
  window: Window & typeof globalThis;
  close: () => void;
};
let dom: Dom | null = null;

/** One document per test file. A page keeps timers and promises running after
 *  it is unmounted, and tearing the globals down under them turned a warning
 *  into an uncaught "window is not defined". */
async function domOnce(): Promise<Dom> {
  if (dom) return dom;
  const { JSDOM } = await import("jsdom");
  const instance = new JSDOM(
    `<!doctype html><html><head><style>${productStylesheet()}</style></head>` +
      `<body><div id="main"></div></body></html>`,
    { pretendToBeVisual: true, url: "http://127.0.0.1/" },
  );
  const win = instance.window as unknown as Window & typeof globalThis;
  const globals = globalThis as unknown as Record<string, unknown>;
  const names = [
    "window",
    "document",
    "navigator",
    "location",
    "history",
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "HTMLElement",
    "HTMLInputElement",
    "HTMLAnchorElement",
    "Element",
    "Node",
    "Event",
    "CustomEvent",
    "MouseEvent",
    "KeyboardEvent",
    "MutationObserver",
    "ResizeObserver",
    "IntersectionObserver",
    "matchMedia",
    "scrollTo",
  ];
  for (const key of names) {
    const value = (win as unknown as Record<string, unknown>)[key];
    if (value === undefined) continue;
    try {
      globals[key] = value;
    } catch {
      Object.defineProperty(globals, key, {
        value,
        configurable: true,
        writable: true,
      });
    }
  }
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  /* jsdom implements no scrolling, so Element.scrollTo is simply absent and a
     component that scrolls its own log on mount throws before it renders. That
     is a gap in the harness and not a defect in the product, so it is stubbed
     rather than reported: a guard that fails a correct page is worse than no
     guard. Nothing here can assert that any scrolling happened. */
  for (const proto of [win.Element.prototype, win.HTMLElement.prototype])
    for (const method of ["scrollTo", "scrollBy", "scrollIntoView"])
      if (typeof (proto as unknown as Record<string, unknown>)[method] !==
        "function")
        Object.defineProperty(proto, method, {
          value: () => {},
          configurable: true,
          writable: true,
        });
  dom = {
    window: win,
    close() {
      instance.window.close();
      dom = null;
    },
  };
  return dom;
}

/** Close the document. Call it from after() so the run can exit. */
export function closeDom(): void {
  dom?.close();
}

/** Render a React element into the DOM with the product stylesheet attached. */
export async function render(element: ReactElement): Promise<Rendered> {
  const active = await domOnce();
  const doc = active.window.document;
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(container as unknown as Element);
  await React.act(async () => {
    root.render(element);
  });
  return {
    window: active.window,
    document: doc as unknown as Document,
    root: container as unknown as HTMLElement,
    html: container.innerHTML,
    cleanup() {
      try {
        root.unmount();
      } catch {
        /* a component that throws on unmount must not hide the assertion */
      }
      container.remove();
    },
  };
}

/** Import a client module after the env hook is in place. */
export async function client<T = Record<string, unknown>>(
  file: string,
): Promise<T> {
  globalThis.__RN_CLIENT_ENV__ ??= {};
  return (await import(join(clientDir, file))) as T;
}

declare global {
  // eslint-disable-next-line no-var
  var __RN_CLIENT_ENV__: Record<string, string> | undefined;
}

function ancestors(el: Element): Element[] {
  const chain: Element[] = [];
  let node: Element | null = el;
  while (node) {
    chain.push(node);
    node = node.parentElement;
  }
  return chain;
}

/** Elements a person is meant to be able to operate. */
export function controls(root: ParentNode): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href], button, input:not([type="hidden"]), select, textarea,' +
        ' [role="button"], [role="link"], [role="switch"], [role="tab"]',
    ),
  );
}

/** Why assistive technology would not reach this element, or "". */
export function hiddenFromAssistiveTech(win: Window, el: Element): string {
  for (const node of ancestors(el)) {
    if (node.getAttribute("aria-hidden") === "true")
      return `aria-hidden="true" on ${describe(node)}`;
    if (node.hasAttribute("inert")) return `inert on ${describe(node)}`;
    const style = win.getComputedStyle(node);
    if (style.display === "none") return `display: none on ${describe(node)}`;
    if (style.visibility === "hidden")
      return `visibility: hidden on ${describe(node)}`;
  }
  return "";
}

/** True when the element is not shown at this viewport at all. The header
 *  carries a narrow-width navigation that is display:none !important on a
 *  desktop document on purpose, so a control that is not drawn is not a
 *  control that was broken. It is excluded from the operability sweep and
 *  covered instead by the rules asserted class by class. */
export function notShown(win: Window, el: Element): boolean {
  for (const node of ancestors(el)) {
    const style = win.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return true;
  }
  return false;
}

/** Why a pointer would not reach this element, or "". */
export function unclickable(win: Window, el: Element): string {
  for (const node of ancestors(el)) {
    const style = win.getComputedStyle(node);
    if (style.pointerEvents === "none")
      return `pointer-events: none on ${describe(node)}`;
    if (style.display === "none") return `display: none on ${describe(node)}`;
    if (style.visibility === "hidden")
      return `visibility: hidden on ${describe(node)}`;
    if (style.opacity !== "" && Number(style.opacity) === 0)
      return `opacity: 0 on ${describe(node)}`;
  }
  return "";
}

/** Why the keyboard would not reach this element, or "". */
export function unreachableByKeyboard(el: Element): string {
  const index = el.getAttribute("tabindex");
  if (index !== null && Number(index) < 0 && !isLandingPoint(el))
    return `tabindex="${index}" on ${describe(el)}`;
  return "";
}

function isLandingPoint(el: Element): boolean {
  // A container that exists to be focused programmatically is allowed to be
  // outside the tab order; a control is not.
  return !el.matches(
    'a[href], button, input, select, textarea, [role="button"], [role="link"]',
  );
}

/** The name a screen reader would read, as far as markup alone decides it. */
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
  if (el.matches('input:not([type="hidden"]), textarea, select')) {
    const id = el.getAttribute("id");
    const wrapping = el.closest("label")?.textContent?.trim();
    if (wrapping) return wrapping;
    if (id) {
      const bound = Array.from(
        el.ownerDocument.querySelectorAll("label[for]"),
      ).find((candidate) => candidate.getAttribute("for") === id);
      const text = bound?.textContent?.trim();
      if (text) return text;
    }
    const placeholder = el.getAttribute("placeholder");
    if (placeholder && placeholder.trim()) return placeholder.trim();
  }
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  if (text) return text;
  const title = el.getAttribute("title");
  if (title && title.trim()) return title.trim();
  const alt = el.querySelector("img[alt]")?.getAttribute("alt");
  if (alt && alt.trim()) return alt.trim();
  return "";
}

/** Elements whose whole purpose is to be announced. */
export function liveRegions(root: ParentNode): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      '[role="alert"], [role="status"], [aria-live]',
    ),
  );
}

export function describe(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const cls = el.getAttribute("class");
  const role = el.getAttribute("role");
  return (
    tag +
    (role ? `[role=${role}]` : "") +
    (cls ? `.${cls.trim().split(/\s+/).join(".")}` : "")
  );
}
