// Removing a photo: what the product says happened, and what happened.
//
// The brief for this round says photo deletion has never worked. It does work,
// and the round that found it broken also fixed it, in the same round, in
// 008_contact_window.sql: storage.objects had no select policy, the Storage
// API reads an object's row before deleting it, so every remove() deleted
// nothing. make-it-work/ROUND-DEBT.md carries the transcript of removing a
// photo through the product's own route against a real Supabase, row and file
// both gone.
//
// What was NOT fixed, and is fixed here, is the shape of the failure. The
// upload route learned that remove() answers { data: [], error: null } when it
// deleted nothing and reports it; DELETE /api/images/:id did not, and so on any
// database older than 008, or any project whose storage policies were changed
// afterwards, it answers 204 to a landlord whose photo is still in a public
// bucket. What changes is that a file the bucket kept is now said out loud.
//
// RN-ORPHANS, 28 December 2026: THE ORDER IS NOW THE OTHER WAY ROUND, and this
// file said "the row goes first on purpose and that stays". It no longer does,
// and what changed its mind is a measurement rather than a second opinion.
// Against the running stack, with the row deleted and the file kept, the
// photograph was off the listing and still answered 200 image/png to a request
// carrying no credentials at all, and this route then answered 400 because the
// row it selects was gone: the landlord had no control left anywhere in the
// product that could remove that file, and the bucket's URLs do not expire. A
// broken image on a listing is recoverable by pressing Remove again. That is
// not. So the file goes first, nothing moves if the bucket refuses, and
// 017_photograph_before_row.sql makes the order a rule of the database so the
// ON DELETE CASCADE from properties cannot outrun it.
//
// The stand-in is the one tests/image-boundary.test.ts uses, including the
// part that matters: a remove() that deleted nothing answers 200 with an empty
// list and no error, because that is what a real Supabase does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { createApp } from "../server/src/app";

const USER = "90000000-0000-4000-8000-000000000001";
const OTHER = "90000000-0000-4000-8000-000000000002";
const PROPERTY = "90000000-0000-4000-8000-000000000099";
const IMAGE = "90000000-0000-4000-8000-0000000000ff";
const PATH = `${USER}/${PROPERTY}/a-real-photo.png`;

function fakeSupabase(options: {
  canRemove?: boolean;
  landlordId?: string;
  storage_path?: string | null;
  // Whether a list() of the exact path finds it. A real Supabase answers
  // remove() with an empty list BOTH when row-level security hid the object and
  // when the path is not there any more, and the route has to tell those apart,
  // so the stand-in has to be able to be either.
  stillThere?: boolean;
}) {
  const removed: string[] = [];
  const deletedRows: string[] = [];
  const order: string[] = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1");
    const body = async () =>
      new Promise<string>((r) => {
        let s = "";
        req.on("data", (c) => (s += c));
        req.on("end", () => r(s));
      });
    const send = (code: number, b: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(b));
    };
    if (url.pathname === "/auth/v1/user")
      return send(200, {
        id: USER,
        aud: "authenticated",
        email: "owner@example.invalid",
      });
    if (url.pathname === "/rest/v1/profiles")
      return send(200, { role: "landlord" });
    if (url.pathname === "/rest/v1/property_images") {
      if (req.method === "DELETE") {
        deletedRows.push(url.search);
        order.push("row");
        return send(204, null);
      }
      return send(200, {
        id: IMAGE,
        property_id: PROPERTY,
        storage_path:
          options.storage_path === undefined ? PATH : options.storage_path,
        properties: { landlord_id: options.landlordId ?? USER },
      });
    }
    if (url.pathname.startsWith("/storage/v1/object/list/")) {
      const found = options.stillThere ?? options.canRemove === false;
      return send(200, found ? [{ name: "a-real-photo.png" }] : []);
    }
    if (
      url.pathname.startsWith("/storage/v1/object/") &&
      req.method === "DELETE"
    ) {
      // A real Supabase answers an empty list and NO error when row-level
      // security hid the object: success reported for nothing done.
      const prefixes: string[] =
        JSON.parse((await body()) || "{}").prefixes ?? [];
      order.push("remove");
      if (options.canRemove === false) return send(200, []);
      removed.push(...prefixes);
      return send(
        200,
        prefixes.map((name) => ({ name })),
      );
    }
    send(404, { error: `unhandled ${req.method} ${url.pathname}` });
  });
  return { server, removed, deletedRows, order };
}

async function remove(
  options: {
    canRemove?: boolean;
    landlordId?: string;
    storage_path?: string | null;
    stillThere?: boolean;
  } = {},
) {
  const fake = fakeSupabase(options);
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
      `http://127.0.0.1:${port}/api/images/${IMAGE}`,
      {
        method: "DELETE",
        headers: { Authorization: "Bearer fictional-token" },
      },
    );
    const text = await response.text();
    return {
      status: response.status,
      error: (text ? (JSON.parse(text) as { error?: string }) : {}).error,
      removed: fake.removed,
      deletedRows: fake.deletedRows,
      order: fake.order,
    };
  } finally {
    await new Promise<void>((r) => api.close(() => r()));
    await new Promise<void>((r) => fake.server.close(() => r()));
  }
}

test("a photo the bucket really gives up is removed and said to be", async () => {
  const out = await remove();
  assert.equal(out.status, 204);
  assert.equal(out.error, undefined);
  assert.deepEqual(out.removed, [PATH]);
  assert.equal(out.deletedRows.length, 1);
});

test("a photo the bucket KEPT is no longer reported as removed", async () => {
  // This is the defect RN-DEBT found. Before that round the answer was 204 and
  // the file was still readable by anyone holding its address.
  const out = await remove({ canRemove: false });
  assert.notEqual(out.status, 204);
  assert.equal(out.status, 502);
  assert.match(out.error ?? "", /could not be removed from storage/);
  assert.match(out.error ?? "", /008_contact_window\.sql/);
});

test("a photo the bucket KEPT keeps its row, so Remove can be pressed again", async () => {
  // The correction RN-ORPHANS measured. Deleting the row here is what put a
  // public photograph beyond every control the product has, and the message's
  // first sentence now says the true thing rather than the comfortable one.
  const out = await remove({ canRemove: false });
  assert.deepEqual(out.deletedRows, []);
  assert.match(out.error ?? "", /^That photo is still on your listing/);
  assert.match(out.error ?? "", /you can press Remove again/);
});

test("the file is given up before the row is touched, not after", async () => {
  const out = await remove();
  assert.deepEqual(out.removed, [PATH]);
  assert.equal(out.deletedRows.length, 1);
  assert.ok(
    out.order.indexOf("remove") < out.order.indexOf("row"),
    `the bucket has to answer first: ${out.order.join(" then ")}`,
  );
});

test("a path that is already gone is not refused forever", async () => {
  // The retry after a refusal. remove() answers an empty list for a path that
  // is not there, exactly as it does for one hidden by row-level security, so
  // the route asks list() which of the two happened. Measured on the local
  // stack: one entry while the object is there, none after it is gone.
  const out = await remove({ canRemove: false, stillThere: false });
  assert.equal(out.status, 204);
  assert.equal(out.error, undefined);
  assert.equal(out.deletedRows.length, 1);
});

test("the message calls a real deletion a deletion and claims no other", async () => {
  const out = await remove({ canRemove: false });
  const said = out.error ?? "";
  // The product may say a photo was deleted, because that is a real deletion.
  // What it may not do is say it of a file that is still there.
  assert.equal(/deleted|erased|destroyed|wiped|forgotten/i.test(said), false);
  assert.equal(/\u2014/.test(said), false);
});

test("a row with no storage_path is a row and nothing else", async () => {
  // Every property_images row the seed script writes points at an external
  // demo photo and has no storage_path at all. Removing one must not invent a
  // storage failure.
  const out = await remove({ storage_path: null, canRemove: false });
  assert.equal(out.status, 204);
  assert.deepEqual(out.removed, []);
});

test("somebody else's photo is refused before anything is deleted", async () => {
  const out = await remove({ landlordId: OTHER });
  assert.equal(out.status, 403);
  assert.deepEqual(out.deletedRows, []);
  assert.deepEqual(out.removed, []);
});
