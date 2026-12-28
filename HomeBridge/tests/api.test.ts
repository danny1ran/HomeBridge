import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/src/app";
import {
  filtersSchema,
  propertyPatchSchema,
  propertySchema,
  slotSchema,
  profileSchema,
} from "../shared/validation";
test("API refuses unauthenticated mutations before touching database", async () => {
  const app = createApp({
    url: "https://example.supabase.co",
    key: "test-public-key",
    origins: ["http://localhost:5173"],
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    for (const path of [
      "/api/bookings",
      "/api/properties",
      "/api/slots",
      "/api/notifications/read",
    ]) {
      const response: Response = await fetch(
        `http://127.0.0.1:${address.port}${path}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
      assert.equal(response.status, 401);
    }
  } finally {
    await new Promise<void>((r, j) => server.close((e) => (e ? j(e) : r())));
  }
});
test("a page file that went missing is told apart from a page that threw", async () => {
  const { isMissingPageFile } = await import("../client/src/missing-page");
  // What a browser actually says when a deploy has replaced the file a reader's
  // open page is about to ask for. Reloading fixes this one, so it gets its own
  // message; the wording differs between browsers, hence more than one case.
  for (const message of [
    "Failed to fetch dynamically imported module: https://example.invalid/assets/index-abc.js",
    "error loading dynamically imported module",
    "Importing a module script failed.",
  ])
    assert.equal(isMissingPageFile(new Error(message)), true, message);
  const chunk = new Error("Loading chunk 7 failed");
  chunk.name = "ChunkLoadError";
  assert.equal(isMissingPageFile(chunk), true);
  // An ordinary bug in a page is not that, and must not offer a pointless reload.
  assert.equal(
    isMissingPageFile(new TypeError("Cannot read properties of undefined")),
    false,
  );
  assert.equal(isMissingPageFile("some thrown string"), false);
  assert.equal(isMissingPageFile(undefined), false);
});
test("combined search filters validate ranges and exact room types", () => {
  assert.equal(
    filtersSchema.safeParse({ min: "1200", max: "800" }).success,
    false,
  );
  assert.equal(filtersSchema.safeParse({ room_type: "castle" }).success, false);
  const f = filtersSchema.parse({
    city: "Peterborough",
    min: "650",
    max: "1300",
    bedrooms: "0",
    available: "2027-01-01",
    sort: "price-low",
  });
  assert.equal(f.bedrooms, 0);
  assert.equal(f.max, 1300);
});
test("server strips forged owner IDs and rejects invalid data", () => {
  const p = propertySchema.parse({
    landlord_id: "forged",
    title: "A valid title",
    description: "A sufficiently long description.",
    city: "Peterborough",
    address: "Sample address",
    monthly_rent: 900,
    room_type: "Private room",
    bedrooms: 1,
    bathrooms: 1,
    amenities: [],
    available_from: "2027-01-01",
    latitude: 44.3,
    longitude: -78.32,
  });
  assert.ok(!("landlord_id" in p));
  assert.equal(
    profileSchema.safeParse({
      full_name: "Name",
      preferred_timezone: "Fake/Timezone",
    }).success,
    false,
  );
  assert.equal(
    slotSchema.safeParse({
      property_id: "00000000-0000-4000-8000-000000000001",
      start_time: "2027-01-01T12:00:00Z",
      end_time: "2027-01-01T11:00:00Z",
      viewing_type: "virtual",
    }).success,
    false,
  );
});
test("a viewing longer than four hours is refused before it reaches Postgres", () => {
  const slot = (start: string, end: string) =>
    slotSchema.safeParse({
      property_id: "00000000-0000-4000-8000-000000000001",
      start_time: start,
      end_time: end,
      viewing_type: "virtual",
    });
  // viewing_slots carries check(end_time <= start_time + interval '4 hours').
  // The boundary matches it: four hours exactly is allowed, a minute more is not.
  assert.equal(
    slot("2027-01-01T10:00:00Z", "2027-01-01T14:00:00Z").success,
    true,
  );
  const long = slot("2027-01-01T10:00:00Z", "2027-01-01T14:01:00Z");
  assert.equal(long.success, false);
  assert.ok(
    !long.success &&
      long.error.issues.some(
        (i) => i.message === "A viewing can last at most four hours",
      ),
    "the landlord should be told the rule, not handed a constraint name",
  );
  // A rule about the record as a whole has no field to point at. The server
  // renders those without a path, so the reader gets a sentence and not a
  // leading colon.
  const backwards = slot("2027-01-01T15:00:00Z", "2027-01-01T10:00:00Z");
  assert.ok(!backwards.success && backwards.error.issues[0].path.length === 0);
});
test("UTC viewing timestamps render correctly across student time zones", () => {
  const date = new Date("2027-01-15T15:00:00Z");
  const hour = (zone: string) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(date);
  assert.equal(hour("America/Toronto"), "10");
  assert.equal(hour("Asia/Ho_Chi_Minh"), "22");
  assert.equal(hour("Asia/Kolkata"), "20");
});
const fullListing = {
  title: "Fictional room near campus",
  description: "A sufficiently detailed fictional listing description.",
  city: "Peterborough",
  address: "Fictional sample address",
  monthly_rent: "850",
  room_type: "Private room",
  bedrooms: "1",
  bathrooms: "1",
  amenities: [],
  available_from: "2027-01-01",
  latitude: "44.3",
  longitude: "-78.32",
};
test("an edit sends only the fields that change and never revives a status", () => {
  const single = propertyPatchSchema.parse({ monthly_rent: "900" });
  assert.deepEqual(single, { monthly_rent: 900 });
  // The create schema defaults status to active. On an edit that default must
  // not fire, or saving a price change would republish an archived listing.
  assert.equal("status" in single, false);
  assert.equal(propertySchema.parse(fullListing).status, "active");
  assert.deepEqual(propertyPatchSchema.parse({ status: "archived" }), {
    status: "archived",
  });
  assert.equal(Object.keys(propertyPatchSchema.parse({})).length, 0);
  // Values still have to be valid, they are only allowed to be absent.
  assert.equal(propertyPatchSchema.safeParse({ bedrooms: 99 }).success, false);
  assert.equal(propertyPatchSchema.safeParse({ title: "Tiny" }).success, false);
});

// Changed on 28 December 2026, with the rule it tests. It used to accept
// clearing the pin as a pair, because a pinless listing was a supported state.
// It is not one any more: the map draws only pinned homes, so clearing the pin
// retires the listing from the only surface most students use.
test("a listing edit can set a pin or leave it alone, but not clear it", () => {
  assert.deepEqual(
    propertyPatchSchema.parse({ latitude: 43, longitude: -79 }),
    {
      latitude: 43,
      longitude: -79,
    },
  );
  // Saying nothing about the pin keeps the stored one.
  assert.equal("latitude" in propertyPatchSchema.parse({ bedrooms: 2 }), false);
  for (const pin of [
    { latitude: null, longitude: null },
    { latitude: "", longitude: "" },
    { latitude: 43 },
    { longitude: null },
    { latitude: null, longitude: -79 },
  ]) {
    assert.equal(propertyPatchSchema.safeParse(pin).success, false);
  }
});

test("notices are readable and markable, and nothing else is offered", async () => {
  const app = createApp({
    url: "https://example.supabase.co",
    key: "test-public-key",
    origins: ["http://localhost:5173"],
  });
  // Read the registered routes rather than call them: calling needs a real
  // Supabase, and an unauthenticated call cannot tell a missing route from a
  // refused one, because /api authenticates before it dispatches.
  const routes = new Set<string>();
  for (const layer of (app.router as unknown as { stack: Layer[] }).stack)
    if (layer.route)
      for (const method of Object.keys(layer.route.methods))
        routes.add(`${method.toUpperCase()} ${layer.route.path}`);
  assert.ok(
    routes.has("GET /api/notifications"),
    "a recipient can read theirs",
  );
  assert.ok(
    routes.has("PATCH /api/notifications/:id/read"),
    "a recipient can mark one read",
  );
  assert.ok(
    routes.has("POST /api/notifications/read"),
    "a recipient can clear the lot",
  );
  // No route writes or deletes a notice. The database grants neither, and the
  // server must not look as though it might.
  for (const route of routes)
    assert.ok(
      !/^(POST|PUT|DELETE) \/api\/notifications$/.test(route),
      `${route} should not exist`,
    );
  assert.ok(
    !routes.has("DELETE /api/notifications/:id"),
    "a notice is a record, not a message a reader can destroy",
  );
});
type Layer = { route?: { path: string; methods: Record<string, boolean> } };
