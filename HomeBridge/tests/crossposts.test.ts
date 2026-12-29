import { test } from "node:test";
import assert from "node:assert/strict";
import { adLink, recordRent } from "../client/src/crossposts";
test("canonical ad links discard referral and tracking data", () => {
  assert.equal(
    adLink("https://m.facebook.com/marketplace/item/123?ref=abc")?.url,
    "https://www.facebook.com/marketplace/item/123/",
  );
  assert.equal(
    adLink("https://kijiji.ca/v-room-rental-roommate/city/room/123?x=y")?.url,
    "https://www.kijiji.ca/v-room-rental-roommate/city/room/123",
  );
});
test("rejects lookalikes, search pages, insecure or redirect URLs", () => {
  for (const u of [
    "javascript:alert(1)",
    "https://facebook.com.fake.org/marketplace/item/123",
    "https://www.facebook.com/marketplace/search/",
    "http://kijiji.ca/v-room/123",
    "https://kijiji.ca@evil.example/v-room/123",
  ])
    assert.equal(adLink(u), null);
});
test("rent changes retain the last distinct price without duplicate entries", () => {
  const x = recordRent(
    recordRent(recordRent([], "a", 900), "a", 980),
    "a",
    980,
  );
  assert.equal(x.length, 1);
  assert.equal(x[0].previous, 900);
  assert.equal(x[0].rent, 980);
});
import { syncAds } from "../server/src/ad-feed";
import { propertyPatchSchema } from "../shared/validation";
test("owner fields accept only their own platform and support clearing", () => {
  assert.equal(
    propertyPatchSchema.safeParse({
      kijiji_url: "https://facebook.com/marketplace/item/99",
    }).success,
    false,
  );
  assert.equal(
    propertyPatchSchema.parse({ marketplace_url: "" }).marketplace_url,
    null,
  );
});
test("configured feed imports simulated revisions for both platforms and rejects invalid rent", async () => {
  const imported: number[] = [];
  for (const rent of [995, 925, 0]) {
    const request = async () =>
      Response.json(
        [
          "https://www.kijiji.ca/v-room/toronto/123",
          "https://www.facebook.com/marketplace/item/123/",
        ].map((url) => ({
          url,
          property_id: "b1dccf95-1aa5-4dce-a39d-ba2d1b849b27",
          monthly_cad: rent,
          observed_at: new Date().toISOString(),
        })),
      );
    const batch = syncAds(
      "https://example.invalid/feed",
      undefined,
      async (rows) => {
        imported.push(...rows.map((r) => r.rent));
        return rows.length;
      },
      request,
    );
    if (rent) assert.equal(await batch, 2);
    else await assert.rejects(batch);
  }
  assert.deepEqual(imported, [995, 995, 925, 925]);
});
