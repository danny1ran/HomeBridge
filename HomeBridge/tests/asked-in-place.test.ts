/* A QUESTION THAT REPLACES ITS OWN BUTTON MUST NOT DROP THE PERSON WHO PRESSED IT.
 *
 * The appointments page asks "Cancel this viewing?" in place of the button that
 * was pressed, and account-pages.tsx records what was measured there: the button
 * with focus is unmounted, document.activeElement falls to <body>, and somebody
 * without a mouse starts again from the top of the page having heard nothing.
 * That was fixed on that one page. Three other questions have the same shape:
 * replacing a name and email on /profile, removing a viewing time, and removing
 * a photograph.
 *
 * The photograph had a second fault, and it loses work: the reload that follows
 * swapped the whole form for a spinner, so whatever the owner had typed and not
 * yet saved was thrown away.
 *
 * jsdom has a real activeElement and no screen reader. This says where focus
 * is, and not that anybody heard it.
 */
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { act, open, PAGES, sent } from "./signed-in";

const page = (name: string) => PAGES.find((p) => p[1] === name)!;
type View = Awaited<ReturnType<typeof open>>;

const button = (view: View, label: string) => {
  const hit = Array.from(view.root.querySelectorAll("button")).find(
    (b) => (b.textContent ?? "").trim() === label,
  );
  assert.ok(hit, `no button reads "${label}"`);
  return hit;
};
const press = (view: View, label: string) =>
  act(() => {
    const b = button(view, label);
    b.focus();
    b.click();
  });
const focused = (view: View) => {
  const el = view.document.activeElement;
  return !el || el === view.document.body ? "nothing" : (el.textContent ?? "").trim();
};
async function show(t: TestContext, name: string) {
  const view = await open(page(name));
  t.after(() => view.cleanup());
  return view;
}

const QUESTIONS = [
  { page: "ProfileSettings", opener: "Replace my name and email", asks: "Replace your name and email address now?",
    no: "Keep them", yes: "Yes, replace them", done: /^Your name now reads/, write: "POST /api/profile/withdraw" },
  { page: "Availability", opener: "Remove", asks: "Remove this time?",
    no: "Keep", yes: "Confirm", done: /^That viewing time is removed\.$/, write: "DELETE /api/slots/s1" },
  { page: "PropertyForm", opener: "Remove", asks: "Remove photo?",
    no: "Keep", yes: "Confirm removal", done: /^That photo is removed\.$/, write: "DELETE /api/images/p1" },
];

for (const q of QUESTIONS) {
  test(`${q.page}: the question takes focus, and "${q.no}" gives it back`, async (t) => {
    const view = await show(t, q.page);
    await press(view, q.opener);
    assert.equal(focused(view), q.asks);
    await press(view, q.no);
    assert.equal(focused(view), q.opener);
  });

  test(`${q.page}: "${q.yes}" lands on the sentence that says it happened`, async (t) => {
    const view = await show(t, q.page);
    await press(view, q.opener);
    sent.length = 0;
    await press(view, q.yes);
    assert.deepEqual(sent, [q.write]);
    assert.match(focused(view), q.done);
  });
}

test("PropertyForm: removing a photograph keeps what the owner had typed", async (t) => {
  const view = await show(t, "PropertyForm");
  const box = () => view.root.querySelector<HTMLTextAreaElement>("textarea[name=description]")!;
  const typed = "Typed, and not saved yet: the kitchen was redone in May.";
  box().value = typed;
  await press(view, "Remove");
  await press(view, "Confirm removal");
  assert.equal(box().value, typed);
});

test("the theme button does not say one thing and its state another", async (t) => {
  // "Use light mode, pressed" tells a listener light mode is on when it is off.
  const view = await show(t, "Dashboard");
  const toggle = view.root.querySelector(".theme-toggle")!;
  assert.match(toggle.getAttribute("aria-label") ?? "", /^Use (light|dark) mode$/);
  assert.equal(toggle.hasAttribute("aria-pressed"), false);
});
