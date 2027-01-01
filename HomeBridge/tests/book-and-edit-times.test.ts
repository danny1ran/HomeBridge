/* THE TWO STEPS NO TEST HAD PRESSED: booking a viewing, and editing a viewing time.
 *
 * On a phone the editor sits above the list it edits, so a press that changes
 * only the form, or reports only inside the form, looks like nothing happened.
 * Fictional rows, and jsdom: this says where focus is, not that anybody heard it.
 */
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { act, listingPage, open, PAGES, refused, sent, type Page } from "./signed-in";

const times = PAGES.find((p) => p[1] === "Availability")!;
type View = Awaited<ReturnType<typeof open>>;
async function show(t: TestContext, page: Page) {
  const view = await open(page);
  t.after(() => { view.cleanup(); refused.clear(); });
  sent.length = 0;
  return view;
}
const find = (view: View, label: string) =>
  Array.from(view.root.querySelectorAll("button")).find((b) => (b.textContent ?? "").trim() === label);
const press = (view: View, label: string) =>
  act(() => {
    const b = find(view, label);
    assert.ok(b, `no button reads "${label}"`);
    b.focus();
    b.click();
  });
const focused = (view: View) => {
  const el = view.document.activeElement;
  return !el || el === view.document.body ? "nothing" : (el.textContent ?? "").trim();
};
const has = (view: View, words: string) => (view.root.textContent ?? "").includes(words);

test("Edit takes the owner to the form, and Cancel edit brings them back", async (t) => {
  const view = await show(t, times);
  await press(view, "Edit");
  assert.equal(focused(view), "Edit viewing time");
  await press(view, "Cancel edit");
  assert.equal(focused(view), "Edit");
});

test("saving an edited time lands on the sentence that says so", async (t) => {
  const view = await show(t, times);
  await press(view, "Edit");
  await press(view, "Update time");
  assert.deepEqual(sent, ["PATCH /api/slots/s1"]);
  assert.equal(focused(view), "Viewing availability saved.");
});

test("a refused edit keeps what the owner typed", async (t) => {
  const view = await show(t, times);
  await press(view, "Edit");
  const url = () => view.root.querySelector<HTMLInputElement>("input[name=url]")!;
  url().value = "https://meet.example.invalid/new";
  refused.set("PATCH /api/slots/s1", "That time overlaps another viewing.");
  await press(view, "Update time");
  assert.ok(has(view, "That time overlaps another viewing."));
  assert.equal(url().value, "https://meet.example.invalid/new");
});

test("removing the time being edited closes its form", async (t) => {
  const view = await show(t, times);
  await press(view, "Edit");
  await press(view, "Remove");
  await press(view, "Confirm");
  assert.ok(!find(view, "Update time"), "the form still edits a time that is gone");
  assert.equal(focused(view), "That viewing time is removed.");
});

test("a removal the server refuses is reported beside the list, not up in the form", async (t) => {
  const view = await show(t, times);
  refused.set("DELETE /api/slots/s1", "A student has booked this time.");
  await press(view, "Remove");
  await press(view, "Confirm");
  assert.equal(focused(view), "A student has booked this time.");
  assert.ok(!view.root.querySelector("form")!.textContent!.includes("A student has booked"));
});

test("booking: confirm, go back, confirm again, and one booking is sent", async (t) => {
  const view = await show(t, listingPage("student"));
  await act(() => view.root.querySelector<HTMLButtonElement>(".slots button")!.click());
  await press(view, "Book a viewing");
  assert.equal(focused(view), "Confirm your viewing?");
  await press(view, "Go back");
  assert.equal(focused(view), "Book a viewing");
  assert.deepEqual(sent, []);
  await press(view, "Book a viewing");
  await press(view, "Confirm reservation");
  assert.deepEqual(sent, ["POST /api/bookings"]);
});

test("booking: a time somebody else took says so and leaves the other times", async (t) => {
  const view = await show(t, listingPage("student"));
  refused.set("POST /api/bookings", "That time has just been taken.");
  await act(() => view.root.querySelector<HTMLButtonElement>(".slots button")!.click());
  await press(view, "Book a viewing");
  await press(view, "Confirm reservation");
  assert.ok(has(view, "That time has just been taken."));
  assert.equal(view.document.activeElement?.id, "viewing-times");
  assert.equal(view.root.querySelectorAll(".slots button").length, 2);
});

test("booking: an owner is told why the button is off", async (t) => {
  const view = await show(t, listingPage("landlord"));
  await act(() => view.root.querySelector<HTMLButtonElement>(".slots button")!.click());
  assert.equal(find(view, "Book a viewing")!.disabled, true);
  assert.ok(has(view, "Only student accounts can book a viewing."));
});
