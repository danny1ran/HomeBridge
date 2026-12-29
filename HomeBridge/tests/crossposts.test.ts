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
