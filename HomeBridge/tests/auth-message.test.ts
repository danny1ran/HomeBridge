// The sentences a person reads in the first minute.
//
// WHAT THESE TESTS DEFEND. Every failure driven against the real local stack
// is replayed here with the exact code, status and string that stack returned,
// so an arm cannot be removed or a sentence quietly re-worded without a
// failure. Three properties are asserted that are easy to lose by accident:
//
//   1. no service string is ever re-printed at a person;
//   2. a refused sign-in never says the password was the wrong one;
//   3. the reset-request form says one thing to every address, and a 429 for
//      an address that HAS an account is not allowed to become an error that
//      an address with none would not get. That 200-then-429 against a
//      registered address and 200-then-200 against an unregistered one was
//      measured, and it was an oracle for who is registered.
//
// It also asserts the boundary with the owner's own module: this one returns
// null for every code `signupEmailIssue` claims, on the surfaces he reads, so
// that his arms and his ordering keep answering mail delivery when his commit
// is present. The one deliberate overlap is the reset-request form, which he
// never calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authMessage,
  resetRequestIsThrottled,
  PASSWORD_MINIMUM,
} from "../client/src/auth-message";
import { readFileSync } from "node:fs";

/** Verbatim, as the local stack returned them. */
const MEASURED = {
  weakPassword: {
    code: "weak_password",
    status: 422,
    message: "Password should be at least 6 characters.",
  },
  alreadyRegistered: {
    code: "user_already_exists",
    status: 422,
    message: "User already registered",
  },
  invalidCredentials: {
    code: "invalid_credentials",
    status: 400,
    message: "Invalid login credentials",
  },
  badEmail: {
    code: "validation_failed",
    status: 400,
    message: "Unable to validate email address: invalid format",
  },
  noPassword: {
    code: "validation_failed",
    status: 400,
    message: "Signup requires a valid password",
  },
  noEmail: {
    code: "anonymous_provider_disabled",
    status: 422,
    message: "Anonymous sign-ins are disabled",
  },
  mailThrottled: {
    code: "over_email_send_rate_limit",
    status: 429,
    message: "For security purposes, you can only request this after 0 seconds.",
  },
  samePassword: {
    code: "same_password",
    status: 422,
    message: "New password should be different from the old password.",
  },
  badJwt: {
    code: "bad_jwt",
    status: 403,
    message:
      "invalid JWT: unable to parse or verify signature, token is malformed: token contains an invalid number of segments",
  },
} as const;

const SURFACES = ["login", "register", "forgot", "reset"] as const;

test("the four strings the last round measured are all replaced", () => {
  assert.equal(
    authMessage(MEASURED.weakPassword, "register"),
    `A RabbitNest password needs at least ${PASSWORD_MINIMUM} characters. Add a few more and try again.`,
  );
  assert.match(
    authMessage(MEASURED.alreadyRegistered, "register")!,
    /already a RabbitNest account/,
  );
  assert.match(
    authMessage(MEASURED.invalidCredentials, "login")!,
    /do not go together/,
  );
  assert.match(
    authMessage(MEASURED.badEmail, "register")!,
    /cannot read that as an email address/,
  );
});

test("no answer repeats any string the sign-in service wrote", () => {
  const service = Object.values(MEASURED).map((m) => m.message);
  for (const failure of Object.values(MEASURED))
    for (const surface of SURFACES) {
      const said = authMessage(failure, surface);
      if (said === null) continue;
      for (const theirs of service)
        assert.ok(
          !said.includes(theirs),
          `${surface} re-printed the service's own words: ${theirs}`,
        );
      assert.doesNotMatch(said, /JWT|SQLSTATE|rate limit|Anonymous sign-ins/i);
    }
});

test("every answer is a whole sentence that says what to do", () => {
  for (const failure of Object.values(MEASURED))
    for (const surface of SURFACES) {
      const said = authMessage(failure, surface);
      if (said === null) continue;
      assert.match(said, /^[A-Z]/, `${surface}: does not open as a sentence`);
      assert.match(said, /[.]$/, `${surface}: does not close as a sentence`);
      assert.ok(said.split(" ").length > 6, `${surface}: not a sentence`);
      assert.doesNotMatch(said, /\u2014/, "em dash");
      // Never blame the reader for the refusal itself.
      assert.doesNotMatch(said, /\byou (?:did|entered|typed) (?:this|that) wrong\b/i);
    }
});

test("a refused sign-in never says which of the two was wrong", () => {
  const said = authMessage(MEASURED.invalidCredentials, "login")!;
  assert.doesNotMatch(said, /wrong password|incorrect password|password is wrong/i);
  // And it must not reveal whether the address has an account either way.
  assert.doesNotMatch(said, /no account|not registered|does not exist|no such/i);
});

test("an unknown and a known address get the identical reset-request answer", () => {
  // The leak, replayed: against the real stack a registered address answered
  // 200 then 429 and an unregistered one 200 then 200.
  assert.equal(resetRequestIsThrottled(MEASURED.mailThrottled), true);
  assert.equal(resetRequestIsThrottled(null), false);
  assert.equal(resetRequestIsThrottled({ code: "invalid_credentials" }), false);
  // So the page must not turn the 429 into an error notice at all.
  assert.equal(authMessage(MEASURED.mailThrottled, "forgot"), null);
  const page = readFileSync(
    new URL("../client/src/password-recovery-page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /if \(error && !resetRequestIsThrottled\(error\)\) throw error;/);
  // One sentence, one place, used for both outcomes.
  assert.equal(page.match(/setSuccess\(RESET_LINK_SENT\)/g)?.length, 1);
  assert.match(page, /If an account exists for that email/);
});

test("the reset-request form names nothing but the shape of the address", () => {
  // The only failure it may speak about is text that is not an address.
  assert.match(
    authMessage(MEASURED.badEmail, "forgot")!,
    /cannot read that as an email address/,
  );
  for (const failure of [
    MEASURED.alreadyRegistered,
    MEASURED.invalidCredentials,
    MEASURED.weakPassword,
    MEASURED.samePassword,
    MEASURED.mailThrottled,
  ])
    assert.equal(authMessage(failure, "forgot"), null);
});

test("setting a new password says what happened and what to do", () => {
  assert.match(
    authMessage(MEASURED.samePassword, "reset")!,
    /already the password on this account/,
  );
  assert.match(
    authMessage(MEASURED.weakPassword, "reset")!,
    new RegExp(`at least ${PASSWORD_MINIMUM} characters`),
  );
  assert.match(
    authMessage(MEASURED.badJwt, "reset")!,
    /reset link is no longer valid/,
  );
  assert.match(
    authMessage({ code: "no_authorization", status: 401 }, "reset")!,
    /reset link is no longer valid/,
  );
});

test("the length named is the length both forms ask for", () => {
  for (const file of [
    "../client/src/account-pages.tsx",
    "../client/src/password-recovery-page.tsx",
  ]) {
    const text = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(
      text,
      new RegExp(`minLength=\\{${PASSWORD_MINIMUM}\\}`),
      `${file} asks for a different number of characters`,
    );
  }
});

test("it claims none of the codes the owner's own module claims", () => {
  // 6e7492a's signup-email.ts owns mail delivery and the ordering that makes
  // the specific code beat the bare 429. Leaving these null is what lets the
  // two sit side by side when his commit is present.
  for (const surface of ["login", "register", "reset"] as const) {
    assert.equal(authMessage({ code: "over_request_rate_limit" }, surface), null);
    assert.equal(authMessage({ status: 429 }, surface), null);
    assert.equal(
      authMessage({ code: "email_address_not_authorized" }, surface),
      null,
    );
    assert.equal(authMessage({ code: "email_address_invalid" }, surface), null);
    assert.equal(
      authMessage({ code: "over_email_send_rate_limit", status: 429 }, surface),
      null,
    );
  }
});

test("anything it does not know falls through to the caller's fallback", () => {
  for (const surface of SURFACES) {
    assert.equal(authMessage(null, surface), null);
    assert.equal(authMessage("a string", surface), null);
    assert.equal(authMessage(new Error("something else"), surface), null);
    assert.equal(authMessage({ code: "mfa_challenge_expired" }, surface), null);
  }
});

test("both pages ask this module before falling back to the raw message", () => {
  const account = readFileSync(
    new URL("../client/src/account-pages.tsx", import.meta.url),
    "utf8",
  );
  /* PINNED AS TWO FACTS, NOT AS ONE EXPRESSION. This asserted the exact text
     `authMessage(e, register ? "register" : "login") ?? message(e)`, and when
     the same call had to be given a name so that `fieldsAtFault` could be
     asked about the same surface, this test went red at a change that broke
     nothing it was written to protect. A guard that forbids a correct edit to
     the line it guards is a fault, and it was ours. What actually matters is
     that AuthPage asks this module with the surface it is on, and that the
     service's own English is the last resort behind it. */
  assert.match(
    account,
    /const surface = register \? "register" : "login";/,
    "AuthPage no longer decides which surface it is on",
  );
  assert.match(
    account,
    /authMessage\(e, surface\) \?\? message\(e\)/,
    "AuthPage no longer asks this module before printing the service's own" +
      " sentence",
  );
  // Scoped to AuthPage: the profile form further down the same file is not an
  // auth surface and is deliberately left alone.
  const authPage = account.slice(
    account.indexOf("export function AuthPage"),
    account.indexOf("export function Dashboard"),
  );
  assert.ok(authPage.length > 500, "AuthPage not found in the file");
  assert.doesNotMatch(authPage, /setError\(message\(e\)\)/);
  const recovery = readFileSync(
    new URL("../client/src/password-recovery-page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    recovery,
    /authMessage\(error, reset \? "reset" : "forgot"\) \?\? message\(error\)/,
  );
  assert.doesNotMatch(recovery, /setError\(message\(error\)\);/);
});
