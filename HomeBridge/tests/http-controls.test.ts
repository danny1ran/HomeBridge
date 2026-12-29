import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/src/app";

// The three controls at the top of createApp are helmet, a CORS allow-list and
// a rate limit on /api. Until this file existed, not one test in this
// repository read a response header, offered a foreign origin, or asked for a
// 429. All three could be deleted and the suite stayed green, which is the
// whole reason the file is here: the controls are configured correctly, and
// nothing kept them that way.
//
// The numbers below are not invented. They were measured against the real
// createApp() on a loopback socket: the live policy is
// "120-in-1min", the first refusal arrives on request 121 with retry-after 60,
// and helmet answers with the CSP, X-Frame-Options: SAMEORIGIN and HSTS that
// the assertions name.
//
// These are regression guards, not fixes. If someone deliberately retunes a
// control, the number in the failing assertion is the one line to change.

const ALLOWED = ["http://localhost:5173", "http://127.0.0.1:5173"];

async function boot(origins: string[] = ALLOWED) {
  const app = createApp({
    url: "https://example.supabase.co",
    key: "test-public-key",
    origins,
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((r, j) => server.close((e) => (e ? j(e) : r()))),
  };
}

test("every answer carries the security headers, not just the happy one", async () => {
  const { base, close } = await boot();
  try {
    // A 200, a refusal and a route that does not exist. Headers only on the
    // first would mean the middleware had drifted below the routes, which is
    // what an ordinary reordering edit does and what reading one response
    // would miss.
    const answers = [
      ["GET /api/health", await fetch(`${base}/api/health`), 200],
      [
        "POST /api/bookings without a token",
        await fetch(`${base}/api/bookings`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
        401,
      ],
      ["GET /nope", await fetch(`${base}/nope`), 404],
    ] as const;
    for (const [label, response, status] of answers) {
      assert.equal(response.status, status, label);
      const csp = response.headers.get("content-security-policy");
      assert.ok(csp, `${label}: no Content-Security-Policy`);
      // Named individually because the usual way this control is weakened is
      // not deleting helmet but passing it contentSecurityPolicy: false when a
      // CSP gets in the way of something, which leaves every other header in
      // place and looks untouched from the outside.
      for (const directive of [
        "default-src 'self'",
        "frame-ancestors 'self'",
        "object-src 'none'",
        "script-src 'self'",
      ])
        assert.ok(csp.includes(directive), `${label}: CSP lost ${directive}`);
      assert.equal(
        response.headers.get("x-frame-options"),
        "SAMEORIGIN",
        label,
      );
      assert.match(
        response.headers.get("strict-transport-security") || "",
        /max-age=\d+/,
        `${label}: no HSTS`,
      );
      assert.equal(
        response.headers.get("x-content-type-options"),
        "nosniff",
        label,
      );
      assert.equal(
        response.headers.get("referrer-policy"),
        "no-referrer",
        label,
      );
      // Measured, because the obvious reading of this line is wrong: helmet
      // removes X-Powered-By as well, so with helmet mounted this assertion
      // does not guard app.disable("x-powered-by") on its own. It pins the
      // header as absent however it got that way, and nothing more.
      assert.equal(response.headers.get("x-powered-by"), null, label);
    }
  } finally {
    await close();
  }
});

test("the API answers only the origins it was configured with", async () => {
  const { base, close } = await boot();
  try {
    for (const origin of ALLOWED) {
      const response = await fetch(`${base}/api/health`, {
        headers: { Origin: origin },
      });
      assert.equal(response.headers.get("access-control-allow-origin"), origin);
    }
    // Not only a plainly foreign site. The two hostnames in the middle are the
    // ones that pass if the allow-list is ever rewritten as a substring or
    // prefix test, which is a common way of making one domain work and opens
    // every domain that contains it.
    const refused = [
      "https://evil.example",
      "http://localhost:5173.evil.example",
      "http://evil-localhost:5173",
      "null",
    ];
    for (const origin of refused) {
      const response = await fetch(`${base}/api/health`, {
        headers: { Origin: origin },
      });
      // The request itself is not refused, and must not be: CORS is enforced
      // in the browser. What must not happen is the API telling that browser
      // the answer may be read.
      assert.equal(response.status, 200, origin);
      assert.equal(
        response.headers.get("access-control-allow-origin"),
        null,
        `${origin} was told it may read the answer`,
      );
      assert.equal(
        response.headers.get("access-control-allow-credentials"),
        null,
        `${origin} was offered credentials`,
      );
      // Without this a shared cache can hand one origin's permissive answer to
      // another.
      assert.match(response.headers.get("vary") || "", /Origin/, origin);
      // The answer really did come back from the app, so the two nulls above
      // are a refusal and not a dead socket. Read off the body rather than a
      // header, because every header on this answer belongs to one of the
      // other two controls and this test would then blame CORS for their
      // absence.
      assert.deepEqual(await response.json(), { ok: true }, origin);
    }
    // And the preflight a real browser sends before a cross-site POST.
    const preflight = await fetch(`${base}/api/bookings`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://evil.example",
        "Access-Control-Request-Method": "POST",
      },
    });
    assert.equal(
      preflight.headers.get("access-control-allow-origin"),
      null,
      "preflight approved a foreign origin",
    );
  } finally {
    await close();
  }
});

test("the allow-list is read from the configuration and not from a habit", async () => {
  // The negative control for the test above. If the allow-list were ignored
  // and some other origin hardcoded, every assertion up there would still
  // pass, because localhost:5173 is also the default in server/src/index.ts.
  const { base, close } = await boot(["https://configured.example"]);
  try {
    const good = await fetch(`${base}/api/health`, {
      headers: { Origin: "https://configured.example" },
    });
    assert.equal(
      good.headers.get("access-control-allow-origin"),
      "https://configured.example",
    );
    const stale = await fetch(`${base}/api/health`, {
      headers: { Origin: "http://localhost:5173" },
    });
    assert.equal(stale.headers.get("access-control-allow-origin"), null);
  } finally {
    await close();
  }
});

test("an unauthenticated flood is refused, and a forged forwarding header does not buy a fresh budget", async () => {
  // A fresh app, because the limiter counts per instance and every earlier
  // request in this file would otherwise come off the same budget.
  const { base, close } = await boot();
  try {
    const counts: Record<number, number> = {};
    let first429 = 0;
    let retryAfter: string | null = null;
    // Each request carries a different X-Forwarded-For. The app does not set
    // trust proxy, so express-rate-limit counts all of them as one client and
    // a forged header buys nothing. That is the measured behaviour today and
    // it is what this test pins. Whether the server should trust a proxy at
    // all is a deployment decision and is written up for whoever runs the
    // site; this file asserts the code as it stands, and if that decision is
    // ever taken the counts below are the assertion to revisit.
    for (let i = 1; i <= 121; i++) {
      const response = await fetch(`${base}/api/health`, {
        headers: { "X-Forwarded-For": `203.0.113.${i}` },
      });
      counts[response.status] = (counts[response.status] || 0) + 1;
      if (response.status === 429 && !first429) {
        first429 = i;
        retryAfter = response.headers.get("retry-after");
      }
    }
    assert.deepEqual(
      counts,
      { 200: 120, 429: 1 },
      "the /api limit is no longer 120 requests a minute",
    );
    assert.equal(first429, 121);
    assert.equal(retryAfter, "60");
    // The limiter is mounted above the auth middleware, so a flood is turned
    // away without an account. If it ever moves below auth this answers 401
    // and the cheapest denial of service in the product comes back.
    const afterwards = await fetch(`${base}/api/bookings`);
    assert.equal(
      afterwards.status,
      429,
      "the limit no longer applies before authentication",
    );
    assert.match(afterwards.headers.get("ratelimit") || "", /r=0/);
  } finally {
    await close();
  }
});
