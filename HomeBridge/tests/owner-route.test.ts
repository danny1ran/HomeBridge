// GET /api/properties/:id/owner, the route that carries the public tier of
// 009_landlord_identity.sql to a reader who has not signed in.
//
// The database side is proven against a real PostgreSQL in
// tests/landlord-identity.test.ts. This file is about the three things only
// the route can get wrong: whether it needs a token, whether it passes one on
// when there is one, and what it says when the function answers no rows. The
// stack is the product's own Express app against a stand-in for PostgREST, so
// no Docker and no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { createApp } from "../server/src/app";

const PROPERTY = "80000000-0000-4000-8000-000000000001";
const OWNER = {
  given_name: "Fictional",
  member_since: "2026-03-01",
  active_listings: 2,
};

/** Enough of PostgREST for one RPC. Records the Authorization it was sent. */
function fakePostgrest(rows: unknown[]) {
  const seen: { auth: string | undefined; body: unknown }[] = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1");
    if (url.pathname === "/rest/v1/rpc/listing_owner") {
      const body: string = await new Promise((r) => {
        let s = "";
        req.on("data", (c) => (s += c));
        req.on("end", () => r(s));
      });
      seen.push({
        auth: req.headers.authorization,
        body: JSON.parse(body || "{}"),
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(rows));
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: `unhandled ${url.pathname}` }));
  });
  return { server, seen };
}

async function ask(rows: unknown[], token?: string) {
  const fake = fakePostgrest(rows);
  await new Promise<void>((r) => fake.server.listen(0, "127.0.0.1", r));
  const app = createApp({
    url: `http://127.0.0.1:${(fake.server.address() as { port: number }).port}`,
    key: "test-public-key",
    origins: ["http://127.0.0.1:5173"],
  });
  const api: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => api.once("listening", r));
  const port = (api.address() as { port: number }).port;
  try {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/properties/${PROPERTY}/owner`,
      token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
    );
    return {
      status: response.status,
      body: (await response.json()) as Record<string, unknown>,
      seen: fake.seen,
    };
  } finally {
    await new Promise<void>((r) => api.close(() => r()));
    await new Promise<void>((r) => fake.server.close(() => r()));
  }
}

test("a visitor who has not signed in gets the owner's public tier", async () => {
  const out = await ask([OWNER]);
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, OWNER);
  assert.equal(out.seen.length, 1);
  assert.deepEqual(out.seen[0].body, { p_property: PROPERTY });
  // With no reader token, supabase-js sends the anon key as the bearer, which
  // is the token of nobody in particular: auth.uid() is null inside the
  // function and the active-listing arm of its visibility test is the only one
  // that can match. CORRECTED against my own first draft of this assertion,
  // which expected no Authorization header at all and was wrong; the header is
  // always there, and what matters is whose it is.
  assert.equal(out.seen[0].auth, "Bearer test-public-key");
});

test("a signed-in reader's own token is passed through", async () => {
  // It has to be: the function repeats the property_read policy by hand, so
  // the owner of a retired listing and a student who booked at one get an
  // answer where a stranger does not, and that distinction exists only if
  // auth.uid() is theirs rather than nobody's.
  const out = await ask([OWNER], "fictional-token");
  assert.equal(out.status, 200);
  assert.equal(out.seen[0].auth, "Bearer fictional-token");
});

test("no rows is a 404 and does not say which of the two it was", async () => {
  // No rows means either that there is no such listing or that this reader may
  // not see it. Telling them apart would confirm that an id exists, which is
  // why GET /api/properties/:id answers 404 to both as well.
  const out = await ask([]);
  assert.equal(out.status, 404);
  assert.equal(out.body.error, "Property not found.");
});

test("a malformed id is refused before the database is asked", async () => {
  const fake = fakePostgrest([OWNER]);
  await new Promise<void>((r) => fake.server.listen(0, "127.0.0.1", r));
  const app = createApp({
    url: `http://127.0.0.1:${(fake.server.address() as { port: number }).port}`,
    key: "test-public-key",
    origins: ["http://127.0.0.1:5173"],
  });
  const api: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => api.once("listening", r));
  const port = (api.address() as { port: number }).port;
  try {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/properties/not-a-uuid/owner`,
    );
    assert.equal(response.status, 400);
    assert.deepEqual(fake.seen, []);
  } finally {
    await new Promise<void>((r) => api.close(() => r()));
    await new Promise<void>((r) => fake.server.close(() => r()));
  }
});
