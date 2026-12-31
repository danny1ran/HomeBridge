/* HALF A COORDINATE IS NOT A PLACE.
 *
 * `/map` draws a marker only for a listing that carries both coordinates, and
 * the form refuses to publish one that carries neither: tests/map-pin.test.ts
 * holds both of those. This file holds the case between them, which nothing
 * held.
 *
 * The pin picker has two number fields beside the map so a landlord who knows
 * his coordinates can type them instead of clicking. `setFrom` completed the
 * axis he had NOT typed from `FALLBACK_CENTRE`, the wide Southern Ontario view
 * centre, so typing a latitude alone wrote longitude -79.75 into the form for
 * him: a point in Lake Ontario west of Toronto that he never chose and was
 * never shown choosing. Both fields are `required`, so the form was then
 * satisfied, the schema parses two finite numbers, and the listing publishes a
 * pin the map will draw at a place nobody picked.
 *
 * No stored listing has ever carried it. Every pinned row of the newest
 * capture of the product's own route was checked: 88 pinned rows, 31 distinct
 * coordinate pairs, and -79.75 is not among them. So these tests close a hole
 * rather than repair a listing, and nothing here rewrites a row.
 *
 * The assertions are on the rendered form, not on the source of pin-picker.tsx
 * and not by calling its functions: a landlord types into a field and reads
 * what the form says back.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactElement } from "react";

globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-onepin-test-anon-key",
  VITE_API_URL: "",
};

/* jsdom has no ResizeObserver and the pages this form sits in reach one. Same
   stub, same reason, as tests/city-one-question.test.ts: nothing here asserts
   anything about resizing. */
class UnobservedResize {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as Record<string, unknown>).ResizeObserver ??= UnobservedResize;

const { render, client, closeDom } = await import("./dom-harness");
const { propertySchema } = await import("../shared/validation");

/* leaflet does not let a process that imported it under jsdom exit on its own.
   Tracked and taken at the end, as tests/city-one-question.test.ts does. */
let failed = false;
const check = (name: string, fn: () => void | Promise<void>) =>
  test(name, async () => {
    try {
      await fn();
    } catch (e) {
      failed = true;
      throw e;
    }
  });

type Lib = { AuthProvider: (p: { children?: unknown }) => ReactElement };
type Notices = { NoticesProvider: (p: { children?: unknown }) => ReactElement };
type Landlord = { PropertyForm: () => ReactElement };

let lib: Lib, notices: Notices, landlord: Landlord;
let router: typeof import("react-router-dom");

before(async () => {
  const warm = await render(h("div", null, "warm"));
  warm.cleanup();
  lib = await client<Lib>("lib.tsx");
  notices = await client<Notices>("notifications.tsx");
  landlord = await client<Landlord>("landlord-pages.tsx");
  router = await import("react-router-dom");
});

after(() => {
  closeDom();
  setTimeout(() => process.exit(failed ? 1 : 0), 2000).unref();
});

async function form() {
  const view = await render(
    h(router.MemoryRouter, { initialEntries: ["/listings/new"] },
      h(lib.AuthProvider, null,
        h(notices.NoticesProvider, null,
          h(router.Routes, null,
            h(router.Route, { path: "*", element: h(landlord.PropertyForm) }))))),
  );
  for (let i = 0; i < 80 && !view.root.querySelector('input[name="latitude"]'); i++)
    await new Promise((r) => setTimeout(r, 25));
  const latitude = view.root.querySelector('input[name="latitude"]') as HTMLInputElement;
  const longitude = view.root.querySelector('input[name="longitude"]') as HTMLInputElement;
  assert.ok(latitude && longitude, "the pin picker's coordinate fields did not render");
  return { view, latitude, longitude };
}

async function type(input: HTMLInputElement, value: string) {
  const React = await import("react");
  const win = input.ownerDocument.defaultView as Window & typeof globalThis;
  const setter = Object.getOwnPropertyDescriptor(
    win.HTMLInputElement.prototype, "value")!.set!;
  await React.act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new win.Event("input", { bubbles: true }));
  });
}

const stateOf = (view: { root: Element }) =>
  view.root.querySelector(".pin-picker-state")?.textContent ?? "";

describe("the form invents no coordinate the landlord did not give", () => {
  check("a new listing arrives with both coordinate fields empty", async () => {
    const { view, latitude, longitude } = await form();
    assert.equal(latitude.value, "", "a latitude is filled in before he has placed anything");
    assert.equal(longitude.value, "", "a longitude is filled in before he has placed anything");
    assert.equal(latitude.required, true);
    assert.equal(longitude.required, true);
    assert.match(stateOf(view), /No pin yet/,
      "the form claims a pin before one has been placed");
    view.cleanup();
  });

  check("typing a latitude alone does not invent a longitude", async () => {
    const { view, latitude, longitude } = await form();
    await type(latitude, "43.2609");
    assert.equal(latitude.value, "43.2609", "what he typed was not kept");
    assert.equal(longitude.value, "",
      `typing a latitude wrote ${JSON.stringify(longitude.value)} into the longitude field`);
    assert.notEqual(longitude.value, "-79.75",
      "the fallback view centre was written in as if he had chosen it");
    assert.match(stateOf(view), /No pin yet/,
      "half a coordinate is reported to him as a placed pin");
    view.cleanup();
  });

  check("typing a longitude alone does not invent a latitude", async () => {
    const { view, latitude, longitude } = await form();
    await type(longitude, "-79.9192");
    assert.equal(longitude.value, "-79.9192");
    assert.equal(latitude.value, "",
      `typing a longitude wrote ${JSON.stringify(latitude.value)} into the latitude field`);
    assert.notEqual(latitude.value, "43.6",
      "the fallback view centre was written in as if he had chosen it");
    assert.match(stateOf(view), /No pin yet/);
    view.cleanup();
  });

  check("the pin appears when, and only when, he has given both halves", async () => {
    const { view, latitude, longitude } = await form();
    await type(latitude, "43.2609");
    assert.match(stateOf(view), /No pin yet/);
    await type(longitude, "-79.9192");
    assert.match(stateOf(view), /Pin placed at 43\.2609, -79\.9192/,
      `both halves given and the form still says: ${JSON.stringify(stateOf(view))}`);
    assert.equal(latitude.value, "43.2609");
    assert.equal(longitude.value, "-79.9192");
    view.cleanup();
  });

  check("an axis given then emptied leaves nothing standing in for it", async () => {
    const { view, latitude, longitude } = await form();
    await type(latitude, "43.2609");
    await type(latitude, "");
    assert.equal(latitude.value, "");
    assert.equal(longitude.value, "");
    assert.match(stateOf(view), /No pin yet/);
    view.cleanup();
  });

  check("once a pin exists, moving one axis keeps the other as he placed it", async () => {
    const { view, latitude, longitude } = await form();
    await type(latitude, "43.2609");
    await type(longitude, "-79.9192");
    await type(latitude, "43.3");
    assert.equal(longitude.value, "-79.9192",
      "editing the latitude of a placed pin moved its longitude");
    assert.match(stateOf(view), /Pin placed at 43\.3, -79\.9192/);
    view.cleanup();
  });

  check("clearing gives both fields back empty", async () => {
    const { view, latitude, longitude } = await form();
    await type(latitude, "43.2609");
    await type(longitude, "-79.9192");
    const clear = view.root.querySelector(".pin-picker-clear") as HTMLButtonElement;
    assert.ok(clear, "the clear button did not render");
    const React = await import("react");
    const win = clear.ownerDocument.defaultView as Window & typeof globalThis;
    await React.act(async () => {
      clear.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
    });
    assert.equal(latitude.value, "");
    assert.equal(longitude.value, "");
    assert.match(stateOf(view), /No pin yet/);
    view.cleanup();
  });
});

describe("what the invented pin would have published", () => {
  /* The hole mattered because the schema cannot see it: -79.75 is a perfectly
     valid longitude, so nothing downstream of the form could refuse it. This
     is the assertion that says why the fix belongs in the form and nowhere
     else, and it is also the assertion that would have to change if anybody
     ever tried to fix this in validation instead. */
  const listing = {
    title: "Room above the fictional bakery",
    description: "A fictional room, used only by this test. Not a real home.",
    city: "Hamilton",
    address: "9 Fictional Larkspur Lane",
    monthly_rent: 900,
    room_type: "Private room",
    bedrooms: 1,
    bathrooms: 1,
    amenities: ["Wi-Fi"],
    available_from: "2027-02-01",
  };

  check("the schema accepts the fallback centre, because it is a real place", () => {
    const made = propertySchema.parse({ ...listing, latitude: 43.2609, longitude: -79.75 });
    assert.equal(made.longitude, -79.75);
  });

  check("and refuses a single axis, which is what the form now sends instead", () => {
    assert.equal(
      propertySchema.safeParse({ ...listing, latitude: 43.2609 }).success, false);
    assert.equal(
      propertySchema.safeParse({ ...listing, longitude: -79.9192 }).success, false);
  });
});
