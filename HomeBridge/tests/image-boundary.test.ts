// The content type, checked where the uploader has no say.
//
// shared/image-sniff.ts has run in the browser since the round before this
// one, and that copy is not a boundary: it runs on the uploader's machine and
// stops only the file that is wrong by accident. This asserts the copy that
// runs on the server, in the one route that can put a file on a listing.
//
// The stack here is the product's own Express app against a stand-in for
// Supabase, because a test must not need Docker or a network. The same case
// was then run against a real Supabase over HTTP; see
// make-it-work/ROUND-ABSENCE.md for that transcript.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { createApp } from "../server/src/app";

const USER = "60000000-0000-4000-8000-000000000001";
const PROPERTY = "60000000-0000-4000-8000-000000000099";
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(24),
]);

/**
 * Enough of Supabase for this one route: who the token belongs to, what role
 * that person has, the bytes of a file in the bucket, deleting one, and the
 * insert the route finishes with. Records what it was asked to delete so the
 * test can tell a refusal that cleaned up from one that did not.
 */
function fakeSupabase(
  file: Buffer | null,
  options: { canRemove?: boolean } = {},
) {
  const removed: string[] = [];
  const inserted: unknown[] = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1");
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/auth/v1/user")
      return send(200, {
        id: USER,
        aud: "authenticated",
        email: "owner@example.invalid",
      });
    if (url.pathname === "/rest/v1/profiles")
      return send(200, { role: "landlord" });
    if (url.pathname.startsWith("/storage/v1/object/public/")) {
      if (!file) return send(404, { error: "not found" });
      res.writeHead(206, { "Content-Type": "application/octet-stream" });
      return res.end(file.subarray(0, 16));
    }
    if (
      url.pathname.startsWith("/storage/v1/object/") &&
      req.method === "DELETE"
    ) {
      // Supabase answers this with a list of what it really deleted, and with
      // an EMPTY list and no error at all when row-level security hid the row.
      // Measured, not guessed. A stand-in that always reports success would
      // hide exactly the bug this file exists to pin down.
      const body: string = await new Promise((r) => {
        let s = "";
        req.on("data", (c) => (s += c));
        req.on("end", () => r(s));
      });
      const prefixes: string[] = JSON.parse(body || "{}").prefixes ?? [];
      if (options.canRemove === false) return send(200, []);
      removed.push(...prefixes);
      return send(
        200,
        prefixes.map((name) => ({ name })),
      );
    }
    if (url.pathname === "/rest/v1/property_images") {
      const body: string = await new Promise((r) => {
        let s = "";
        req.on("data", (c) => (s += c));
        req.on("end", () => r(s));
      });
      inserted.push(JSON.parse(body));
      return send(201, {
        id: "row",
        storage_path: JSON.parse(body).storage_path,
      });
    }
    send(404, { error: `unhandled ${req.method} ${url.pathname}` });
  });
  return { server, removed, inserted };
}

async function withStack(
  file: Buffer | null,
  options: { canRemove?: boolean } = {},
  body: unknown = { storage_path: `${USER}/${PROPERTY}/hello.png` },
) {
  const fake = fakeSupabase(file, options);
  await new Promise<void>((r) => fake.server.listen(0, "127.0.0.1", r));
  const fakePort = (fake.server.address() as { port: number }).port;
  const app = createApp({
    url: `http://127.0.0.1:${fakePort}`,
    key: "test-public-key",
    origins: ["http://127.0.0.1:5173"],
  });
  const api: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => api.once("listening", r));
  const port = (api.address() as { port: number }).port;
  try {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/properties/${PROPERTY}/images`,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer fictional-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    return {
      status: response.status,
      body: (await response.json()) as { error?: string; id?: string },
      removed: fake.removed,
      inserted: fake.inserted,
    };
  } finally {
    await new Promise<void>((r) => api.close(() => r()));
    await new Promise<void>((r) => fake.server.close(() => r()));
  }
}

test("a text file announced as an image never reaches a listing", async () => {
  const out = await withStack(Buffer.from("this is a plain text file\n"));
  assert.equal(out.status, 400);
  assert.match(out.body.error ?? "", /not a JPEG, PNG or WebP image/);
  // The row is the thing that puts a file on a listing. There must not be one.
  assert.deepEqual(out.inserted, []);
  assert.deepEqual(out.removed, [`${USER}/${PROPERTY}/hello.png`]);
});

test("a file whose first bytes really are a PNG is registered", async () => {
  const out = await withStack(PNG);
  assert.equal(out.status, 201);
  assert.equal(out.inserted.length, 1);
  assert.deepEqual(out.removed, []);
});

test("an SVG is refused: it is a document, not one of the three", async () => {
  const out = await withStack(
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
  );
  assert.equal(out.status, 400);
  assert.deepEqual(out.inserted, []);
});

test("the check fails closed when the file cannot be read", async () => {
  // An unreadable file is not a checked one. The row must not be written on
  // the strength of a check that did not happen, and the reader must not be
  // told to fix something they typed.
  const out = await withStack(null);
  assert.equal(out.status, 503);
  assert.deepEqual(out.inserted, []);
});

test("the refusal says the file is still there when it is still there", async () => {
  // On a database older than 008 the remove silently deletes nothing: empty
  // list, no error. The message has to say so rather than the flattering
  // version, and it names the migration that fixes it.
  const out = await withStack(Buffer.from("text pretending to be a png\n"), {
    canRemove: false,
  });
  assert.equal(out.status, 400);
  assert.match(out.body.error ?? "", /could not be removed from storage/);
  assert.match(out.body.error ?? "", /009_contact_window\.sql/);
  assert.deepEqual(out.inserted, []);
});

test("a path outside the landlord's own folder is refused before any fetch", async () => {
  for (const storage_path of [
    `${PROPERTY}/${PROPERTY}/hello.png`,
    `${USER}/${PROPERTY}/../../elsewhere.png`,
    `${USER}/${PROPERTY}/hello.png?x=1`,
    `${USER}/${PROPERTY}/hel lo.png`,
  ]) {
    const out = await withStack(PNG, {}, { storage_path });
    assert.equal(out.status, 403, storage_path);
    assert.deepEqual(out.inserted, [], storage_path);
  }
});
