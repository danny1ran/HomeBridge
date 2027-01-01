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
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactElement, type ReactNode } from "react";

const HOME = "11111111-0000-4000-8000-00000000000a";
const BOOKING = "44444444-0000-4000-8000-00000000000b";
const OWNER = "22222222-0000-4000-8000-00000000000c";
const STUDENT = "33333333-0000-4000-8000-00000000000d";
const day = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * day).toISOString();

globalThis.__RN_CLIENT_ENV__ = {
  VITE_SUPABASE_URL: "http://127.0.0.1:1/",
  VITE_SUPABASE_ANON_KEY: "rn-signed-in-test-anon-key",
  VITE_API_URL: "",
};
/* supabase-js reads the session from localStorage under a key made from the
   host. Nothing is sent anywhere: fetch is replaced below. */
const store = new Map<string, string>([
  [
    "sb-127-auth-token",
    JSON.stringify({
      access_token: "fictional",
      refresh_token: "fictional",
      token_type: "bearer",
      expires_in: 86_400,
      expires_at: Math.floor(Date.now() / 1000) + 86_400,
      user: { id: STUDENT, aud: "authenticated", email: "sam@example.invalid" },
    }),
  ],
]);
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});
/* supabase-js opens a channel to other tabs and never closes it, which keeps
   the run from exiting. There are no other tabs here. */
(globalThis as { BroadcastChannel?: unknown }).BroadcastChannel = undefined;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { render, client, closeDom } = await import("./dom-harness");
const { text } = await import("./rendered-text");
const { unnamedControls, headingSkips, unlabelledFields } = await import("./accessible");

const property = {
  id: HOME, landlord_id: OWNER, title: "Quiet room on Fictional Lane",
  description: "A fictional room.", city: "Hamilton", province: "ON",
  university: "McMaster University", address: "1 Fictional Lane", monthly_rent: 700,
  room_type: "private", bedrooms: 1, bathrooms: 1, amenities: ["Wi-Fi"],
  available_from: "2027-05-01", status: "active", is_demo: false, created_at: at(-40),
  latitude: null, longitude: null, property_images: [], viewing_slots: [],
};
const booking = (id: string, days: number, status: string) => ({
  id, property_id: HOME, title: property.title, address: property.address, status,
  start_time: at(days), end_time: at(days + 0.02), viewing_type: "virtual",
  meeting_url: "https://meet.example.invalid/x",
  student_name: "Sam Example", student_email: "sam@example.invalid",
  student_contact_withdrawn: false, landlord_name: "Ola Example",
  landlord_email: "ola@example.invalid", landlord_contact_withdrawn: false,
});

let role: "student" | "landlord" = "student";
const ANSWERS: [RegExp, () => unknown][] = [
  [/\/bookings\/[^/]+\/messages$/, () => ({
    open: true, swept: 0,
    messages: [{ id: "m1", mine: false, sender_name: "Ola Example", body: "See you then.", created_at: at(-1) }],
  })],
  [/\/bookings$/, () => [booking(BOOKING, 3, "confirmed"), booking(BOOKING.replace(/b$/, "e"), 5, "confirmed")]],
  [/\/listings\/[^/]+\/slots$/, () => [{ id: "s1", start_time: at(4), end_time: at(4.02), viewing_type: "virtual" }]],
  [/\/listings$/, () => [property]],
  [/\/saved$/, () => [{ property_id: HOME, properties: property }]],
  [/\/profile$/, () => ({
    id: role === "student" ? STUDENT : OWNER, full_name: "Sam Example", email: "sam@example.invalid",
    role, preferred_timezone: "America/Toronto", withdrawn_at: null,
  })],
  [/\/notifications$/, () => ({
    unread: 1,
    items: [{ id: "n1", kind: "booking_cancelled", title: "A viewing was cancelled", body: "A fictional notice.",
      booking_id: BOOKING, property_id: HOME, actor_id: null, read_at: null, created_at: at(-1) }],
  })],
  [/\/account-events$/, () => [{ kind: "booking_created", reason: null, actor_role: "subject",
    booking_id: BOOKING, property_id: HOME, occurred_at: at(-2), recorded: true }]],
  [/\/reports$/, () => [{ id: "r1", kind: "other", body: "A fictional note.", booking_id: BOOKING,
    property_id: HOME, created_at: at(-1) }]],
];

const unstubbed: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const path = new URL(String((input as Request).url ?? input), "http://127.0.0.1").pathname;
  const hit = ANSWERS.find(([re]) => re.test(path));
  if (!hit) unstubbed.push(path);
  return new Response(JSON.stringify(hit ? hit[1]() : { error: `no stub for ${path}` }), {
    status: hit ? 200 : 500,
    headers: { "content-type": "application/json" },
  });
}) as typeof fetch;

type Wrap = (p: { children?: ReactNode; role?: string }) => ReactElement | null;
type Page = [
  file: string, exportName: string, role: "student" | "landlord",
  path: string, pattern: string, filled: string,
];
const PAGES: Page[] = [
  ["account-pages.tsx", "Dashboard", "student", "/dashboard", "/dashboard", "Quiet room on Fictional Lane"],
  ["account-pages.tsx", "Dashboard", "landlord", "/dashboard", "/dashboard", "Your properties"],
  ["account-pages.tsx", "Bookings", "student", "/bookings", "/bookings", "Owner: Ola Example"],
  ["account-pages.tsx", "Bookings", "landlord", "/bookings", "/bookings", "Student: Sam Example"],
  ["account-pages.tsx", "Saved", "student", "/saved", "/saved", "Quiet room on Fictional Lane"],
  ["account-pages.tsx", "ProfileSettings", "student", "/profile", "/profile", "Replace your name and email"],
  ["record-page.tsx", "RecordPage", "student", "/record", "/record", "A viewing was booked."],
  ["notices-page.tsx", "NoticesPage", "student", "/notifications", "/notifications", "A fictional notice."],
  ["report-page.tsx", "ReportPage", "student", "/report", "/report", "A fictional note."],
  ["thread-page.tsx", "ThreadPage", "student", `/bookings/${BOOKING}/messages`, "/bookings/:id/messages", "See you then."],
  ["landlord-pages.tsx", "Listings", "landlord", "/listings", "/listings", "Quiet room on Fictional Lane"],
  ["landlord-pages.tsx", "PropertyForm", "landlord", `/listings/${HOME}/edit`, "/listings/:id/edit", "Edit your listing."],
  ["landlord-pages.tsx", "Availability", "landlord", `/listings/${HOME}/availability`, "/listings/:id/availability", "Until "],
];

let React: typeof import("react");
let router: typeof import("react-router-dom");
let lib: { AuthProvider: Wrap; Protected: Wrap };
let notices: { NoticesProvider: Wrap };
let layout: { Layout: Wrap };
before(async () => {
  React = await import("react");
  router = await import("react-router-dom");
  /* The document has to exist before lib.tsx does: supabase-js decides at
     createClient() whether it is in a browser, and outside one it ignores
     localStorage and every page here would redirect to /login. */
  (await render(h("div"))).cleanup();
  lib = await client("lib.tsx");
  notices = await client("notifications.tsx");
  layout = await client("components.tsx");
});
after(async () => {
  // supabase-js refreshes a session on a timer, which would hold the run open.
  const { supabase } = await client<{
    supabase: { auth: { stopAutoRefresh: () => Promise<void> } };
  }>("lib.tsx");
  await supabase.auth.stopAutoRefresh();
  closeDom();
});

async function open([file, name, as, path, pattern, filled]: Page) {
  role = as;
  const Page = (await client<Record<string, () => ReactElement | null>>(file))[name];
  assert.ok(Page, `${name} is not exported from ${file}`);
  const page = h(router.Route, { path: pattern, element: h(lib.Protected, null, h(Page)) });
  const view = await render(
    h(router.MemoryRouter, { initialEntries: [path] },
      h(lib.AuthProvider, null, h(notices.NoticesProvider, null,
        h(layout.Layout, null, h(router.Routes, null, page))))),
  );
  for (let i = 0; i < 100 && !text(view).includes(filled); i++)
    await React.act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  if (!text(view).includes(filled)) {
    const said = text(view).slice(0, 400);
    view.cleanup();
    assert.fail(`${name} never showed "${filled}", so nothing here would be measured. It said: ${said}`);
  }
  return view;
}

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
