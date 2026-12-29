// =============================================================================
// A column the database has not got is our deployment, never the reader's
// typing, and the API has to say so for every column and not for two of them.
//
// PostgREST answers PGRST204 when a request names a column that is not in its
// schema cache. There is exactly one cause: a migration this install has not
// applied. No form in this product lets anybody name a column, so a reader
// cannot have caused it and cannot fix it, which makes "check your entries"
// both untrue and useless.
//
// The branch that says this used to read
//
//   if (e.code === "PGRST204" && /latitude|longitude/.test(e.message))
//     throw new HttpError(503, MISSING_COORDINATES);
//
// so it was an allow-list of two column names rather than a rule about a code.
// A PGRST204 naming any other column fell through to the generic 400 at the
// bottom of result(): "Unable to save or load this request. Check your entries
// and try again."
//
// That is not hypothetical. It is what a landlord meets on a database built by
// following this repository's own installation instructions, because those
// instructions named seven of the nineteen migration files and never named
// 005_owner_ads.sql. Publishing a listing is the first thing a landlord ever
// does, the create form sends both ad links every time as null when empty, and
// PostgREST refuses a column it does not have whatever the value is. So the
// product's answer to his first action was to blame entries that were correct.
//
// These tests are two instruments on purpose. The first three hand result() the
// error shape supabase-js builds, like constraint-sentences.test.ts does. The
// fourth boots the real createApp() against a stub PostgREST and drives the
// real POST /api/properties with a real listing body, because the unit calls
// prove what result() decides and only the route proves a landlord receives it.
// =============================================================================
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createApp, result } from "../server/src/app";

const CHECK_YOUR_ENTRIES = /check your entries/i;

// What supabase-js hands result(). PostgREST's own codes carry no statusCode
// field, which is how result() tells the database apart from the file store.
const pgrst204 = (message: string) => ({
  data: null,
  error: { code: "PGRST204", message, details: null },
});

// PostgREST's wording for a column that is not in the schema cache, measured
// against a live stack rather than copied from its documentation.
const notInCache = (column: string, table = "properties") =>
  `Could not find the '${column}' column of '${table}' in the schema cache`;

const saidFor = (r: Parameters<typeof result>[0]) => {
  try {
    result(r);
  } catch (http) {
    return {
      status: (http as { status: number }).status,
      said: (http as Error).message,
    };
  }
  throw new Error("result() let a PGRST204 through");
};

test("a missing column is 503 and our fault, whichever column it is", () => {
  // Deliberately not only kijiji_url. A test that names the column from the
  // defect it was written for would pass again if the branch were rewritten as
  // a longer allow-list, which is the mistake being fixed and not a fix for it.
  // marketplace_url is 005's other column; the rest are columns from four
  // further migrations the installation instructions also never named, each of
  // which a stock install is equally capable of lacking.
  for (const column of [
    "kijiji_url",
    "marketplace_url",
    "contact_until",
    "identity_checked_at",
    "withdrawn_at",
    "body",
  ]) {
    const out = saidFor(pgrst204(notInCache(column)));
    assert.equal(
      out.status,
      503,
      `${column}: 400 tells every client the request itself was bad`,
    );
    assert.doesNotMatch(
      out.said,
      CHECK_YOUR_ENTRIES,
      `${column}: there is no entry to check, and none that he could change`,
    );
    // The reader is told whose end the problem is at, in the words the other
    // our-fault sentences in this file already use.
    assert.match(out.said, /problem at our end/i, column);
    // And whoever runs the site is told the one thing that helps. The file
    // cannot be named from a column name, so the instruction is to apply them
    // all, which is also what README.md now says.
    assert.match(out.said, /supabase\/migrations/, column);
    assert.match(out.said, new RegExp(column), `${column}: name the column`);
  }
});

test("the map pin keeps the better sentence, which names its own migration", () => {
  // The coordinates arm existed first and is more useful than the general one,
  // because for this pair the exact file can be named. Generalising the code
  // must not cost that. 006_pin_required.sql makes the pin mandatory, so a
  // database missing 003 cannot save any listing at all.
  for (const column of ["latitude", "longitude"]) {
    const out = saidFor(pgrst204(notInCache(column)));
    assert.equal(out.status, 503, column);
    assert.match(out.said, /003_coordinates\.sql/, column);
    assert.doesNotMatch(out.said, CHECK_YOUR_ENTRIES, column);
  }
});

test("nothing but a column name is passed through from PostgREST", () => {
  // The sentence reaches a public page, so it quotes PostgREST by pattern and
  // never whole. If the message is not the shape this code expects, the reader
  // gets the sentence without a column name rather than the raw text.
  const out = saidFor(
    pgrst204("Could not find the <script>alert(1)</script> column of 'x'"),
  );
  assert.equal(out.status, 503);
  assert.doesNotMatch(out.said, /</);
  assert.match(out.said, /missing a column/);
  assert.match(out.said, /problem at our end/i);
});

test("a landlord publishing his first listing is told the truth, end to end", async () => {
  // The whole defect as a landlord meets it: the real app, the real route, the
  // real schema, and a database that has every column except the two that
  // 005_owner_ads.sql adds.
  const LANDLORD = "70000000-0000-4000-8000-000000000001";
  const asked: string[] = [];
  const postgrest = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1");
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/auth/v1/user")
      return send(200, {
        id: LANDLORD,
        aud: "authenticated",
        email: "marta.kovalenko@example.invalid",
      });
    if (url.pathname === "/rest/v1/profiles")
      return send(200, { role: "landlord" });
    if (url.pathname === "/rest/v1/properties" && req.method === "POST") {
      asked.push(url.pathname);
      // Exactly what a local Supabase without 005_owner_ads.sql answers.
      return send(400, {
        code: "PGRST204",
        details: null,
        hint: null,
        message: notInCache("kijiji_url"),
      });
    }
    return send(404, {});
  });
  postgrest.listen(0, "127.0.0.1");
  await new Promise<void>((r) => postgrest.once("listening", r));
  const dbAddress = postgrest.address();
  assert.ok(dbAddress && typeof dbAddress !== "string");
  const api = createApp({
    url: `http://127.0.0.1:${dbAddress.port}`,
    key: "test-public-key",
    origins: ["http://127.0.0.1:5173"],
  }).listen(0, "127.0.0.1");
  await new Promise<void>((r) => api.once("listening", r));
  const apiAddress = api.address();
  assert.ok(apiAddress && typeof apiAddress !== "string");
  try {
    const response = await fetch(
      `http://127.0.0.1:${apiAddress.port}/api/properties`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer a.landlords.own.token",
        },
        // A correct listing. Both coordinates present, as they are when the
        // pin has been placed by clicking the map, and the two ad links left
        // empty, which is how the form sends them when he has no adverts.
        body: JSON.stringify({
          title: "Bright room near campus",
          description:
            "A quiet furnished room in a shared house, ten minutes from campus on foot.",
          city: "Hamilton",
          province: "Ontario",
          address: "118 Fictional Street",
          monthly_rent: 850,
          room_type: "Private room",
          bedrooms: 1,
          bathrooms: 1,
          amenities: ["Wifi"],
          available_from: "2027-01-15",
          kijiji_url: "",
          marketplace_url: "",
          latitude: 43.26,
          longitude: -79.92,
        }),
      },
    );
    // The request reached the database, so this is not a validation failure
    // dressed up as one: the body was accepted by the schema and refused by
    // the schema cache.
    assert.deepEqual(asked, ["/rest/v1/properties"]);
    assert.equal(response.status, 503);
    const { error } = (await response.json()) as { error: string };
    assert.doesNotMatch(error, CHECK_YOUR_ENTRIES);
    assert.match(error, /kijiji_url/);
    assert.match(error, /supabase\/migrations/);
    assert.match(error, /problem at our end/i);
  } finally {
    await new Promise<void>((r, j) => api.close((e) => (e ? j(e) : r())));
    await new Promise<void>((r, j) => postgrest.close((e) => (e ? j(e) : r())));
  }
});
