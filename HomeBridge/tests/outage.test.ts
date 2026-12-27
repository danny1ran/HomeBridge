import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/src/app";
// Nothing listens here, so every call to the database fails to connect. That
// is the shape of a real outage, and it is the one case the API used to get
// wrong, answering 400 and telling the reader to check what they had typed.
const NOWHERE = "http://127.0.0.1:59999";
const serve = async (fn: (origin: string) => Promise<void>) => {
  const server = createApp({
    url: NOWHERE,
    key: "test-public-key",
    origins: ["http://127.0.0.1:5173"],
  }).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    await fn(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((r, j) => server.close((e) => (e ? j(e) : r())));
  }
};
test("an unreachable database is our fault, and says so", async () => {
  await serve(async (origin) => {
    const response = await fetch(`${origin}/api/properties`);
    assert.equal(response.status, 503);
    const { error } = (await response.json()) as { error: string };
    // 400 would tell every cache and client that the request itself was bad.
    assert.match(error, /cannot reach its database/i);
    assert.doesNotMatch(error, /check your entries/i);
  });
});
test("an outage is not an expired session", async () => {
  await serve(async (origin) => {
    // A reader who is logged in and holding a valid token must not be sent to
    // a login page that cannot work either.
    const signedIn = await fetch(`${origin}/api/bookings`, {
      headers: { Authorization: "Bearer a.token.that.cannot.be.checked" },
    });
    assert.equal(signedIn.status, 503);
    // Someone with no token at all is still simply not logged in.
    const anonymous = await fetch(`${origin}/api/bookings`);
    assert.equal(anonymous.status, 401);
  });
});
test("the health check does not depend on the database", async () => {
  await serve(async (origin) => {
    const response = await fetch(`${origin}/api/health`);
    assert.equal(response.status, 200);
  });
});
