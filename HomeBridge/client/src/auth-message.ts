// THE SENTENCES A PERSON READS IN THE FIRST MINUTE, ON /login, /register,
// /forgot-password AND /reset-password.
//
// Both pages did `if (error) throw error` on a Supabase auth call and then
// `message(e)`, which is `e instanceof Error ? e.message : "Something went
// wrong."`. So the sign-in service's own strings were printed at a person, in
// a pink box, unchanged. an earlier change drove every failure the three forms
// can produce against the real local stack and recorded each one:
//
//   POST /auth/v1/signup                  422 weak_password
//     "Password should be at least 6 characters."
//   POST /auth/v1/signup                  422 user_already_exists
//     "User already registered"
//   POST /auth/v1/signup                  400 validation_failed
//     "Unable to validate email address: invalid format"
//   POST /auth/v1/signup                  400 validation_failed
//     "Signup requires a valid password"
//   POST /auth/v1/signup                  422 anonymous_provider_disabled
//     "Anonymous sign-ins are disabled"
//   POST /auth/v1/token?grant_type=password
//                                         400 invalid_credentials
//     "Invalid login credentials"
//   POST /auth/v1/recover                 429 over_email_send_rate_limit
//     "For security purposes, you can only request this after 0 seconds."
//   PUT  /auth/v1/user                    422 same_password
//     "New password should be different from the old password."
//   PUT  /auth/v1/user                    403 bad_jwt
//     "invalid JWT: unable to parse or verify signature, token is malformed:
//      token contains an invalid number of segments"
//
// WHAT THE OWNER ALREADY DID, AND WHY THIS SITS BESIDE IT RATHER THAN OVER IT.
// Commit 6e7492a added `signup-email.ts`: a pure function, unknown in, string
// or null out, no React and no network, with its own test, classifying the
// project's mail-quota refusals and ordering its arms so the specific code
// beats the bare 429. That ordering is the whole of its correctness, and it is
// his to keep. So this module claims NONE of the four codes his claims
//
//   over_email_send_rate_limit, over_request_rate_limit / status 429,
//   email_address_not_authorized, email_address_invalid
//
// on the surfaces he reads, and returns null for them there, so that the two
// compose: his arms answer mail delivery, these answer everything else, and
// nothing has to be deleted from either when both are present.
//
// THE ONE PLACE THAT OVERLAPS ON PURPOSE is over_email_send_rate_limit on the
// reset-request form, which his module is never called on, and where the code
// means something else entirely. See `resetRequestIsThrottled` below.
//
// WHAT THESE SENTENCES MAY NOT DO. They may not blame the reader. They may not
// say a password is wrong, because a refused sign-in does not say which of the
// two was wrong. And on the reset-request form they may not reveal whether an
// address has an account.

/** The four surfaces, each of which refuses for different reasons. */
export type AuthSurface = "login" | "register" | "forgot" | "reset";

/**
 * The length the two password fields already ask for in their own `small`
 * text and enforce with `minLength`. The service underneath refuses at six,
 * which is why its sentence says six; a reader who trips either one is under
 * both, so naming the number this product asks for is not a false claim.
 */
export const PASSWORD_MINIMUM = 8;

type AuthFailure = { code?: string; status?: number; message?: string };

function read(e: unknown): AuthFailure | null {
  if (!e || typeof e !== "object") return null;
  return e as AuthFailure;
}

/**
 * Whether a refused reset-link request was refused only because one was sent a
 * moment ago.
 *
 * THIS IS THE PRIVACY LEAK, MEASURED, NOT ARGUED. `/forgot-password` answers
 * every address with "If an account exists for that email, you'll receive a
 * password reset link", which is the right sentence and says nothing. Pressing
 * the button a second time then said it anyway: against the real stack, two
 * requests back to back for an address that HAS an account return 200 then
 * 429, and for an address that has none return 200 then 200, because the limit
 * counts messages actually sent. So the error notice itself was an oracle for
 * who is registered, on the one form built not to be one.
 *
 * A 429 here carries no information the neutral sentence does not already
 * carry: a link went out a moment ago, which is exactly what it promises. So
 * the reset-request form treats this as the same success and prints the same
 * words, and the oracle closes. It is not silence about a failure; nothing
 * failed.
 */
export function resetRequestIsThrottled(e: unknown): boolean {
  const f = read(e);
  if (!f) return false;
  return (
    f.code === "over_email_send_rate_limit" ||
    /you can only request this after/i.test(f.message ?? "")
  );
}

/**
 * What to tell a person whose sign-up, sign-in, reset request or new password
 * was refused, or null when this module has nothing better to say than the
 * caller's existing fallback.
 *
 * Arms are ordered specific before general, as `signupEmailIssue` orders its
 * own, and are matched on the service's error code first and its English only
 * where there is no code to match.
 */
export function authMessage(e: unknown, surface: AuthSurface): string | null {
  const f = read(e);
  if (!f) return null;
  const { code, message = "" } = f;

  // An address that is not an address. Said by signup and by recover, with the
  // same code and the same words, and it is the only failure on the
  // reset-request form that is safe to name, because it is about the text
  // typed and not about who holds an account.
  if (
    code === "validation_failed" &&
    /unable to validate email address/i.test(message)
  )
    return "RabbitNest cannot read that as an email address. Check it for a missing @ or a stray space, then try again.";

  if (surface === "forgot") return null;

  if (surface === "reset") {
    // The likeliest failure on this page by a long way: the link opened, and
    // the password typed is the one already on the account.
    if (code === "same_password")
      return "That is already the password on this account. Type a different one to change it.";
    if (code === "weak_password")
      return `A RabbitNest password needs at least ${PASSWORD_MINIMUM} characters. Add a few more and save again.`;
    // The link went stale, or the session behind this form expired while it
    // was open. The service's own answer here is a sentence about JWT segments.
    if (code === "bad_jwt" || code === "no_authorization" || f.status === 401)
      return "This password reset link is no longer valid. Request a new one from the log-in page and open the newest email.";
    return null;
  }

  if (surface === "register") {
    // Supabase answers a repeat sign-up with "User already registered", so the
    // existence of the account is disclosed by the service whatever is printed
    // here; a sign-up form cannot both create an account and stay silent about
    // one. What this sentence can do is be useful about it and not say the
    // password was the problem. Closing the disclosure needs the project's own
    // setting, which is the owner's to change, and is proposed to him.
    if (code === "user_already_exists" || /already registered/i.test(message))
      return "There is already a RabbitNest account with this email address. Log in instead, or ask for a password reset link if you have forgotten the password.";
    if (code === "weak_password")
      return `A RabbitNest password needs at least ${PASSWORD_MINIMUM} characters. Add a few more and try again.`;
    if (
      code === "validation_failed" &&
      /requires a valid password/i.test(message)
    )
      return "Type a password to create your account.";
    if (code === "anonymous_provider_disabled")
      return "Type your email address to create your account.";
    return null;
  }

  // login
  // NEVER "wrong password". A refused sign-in is one answer to two different
  // facts, an address with no account and an account with another password,
  // and this side cannot tell them apart. Saying so is both the honest
  // sentence and the private one, which is the only place in this module where
  // those two do not pull against each other.
  if (code === "invalid_credentials" || /invalid login credentials/i.test(message))
    return "That email address and password do not go together. Check them both for a typo, and use the reset link below if the password has gone.";
  if (code === "email_not_confirmed")
    return "This account has not had its email address confirmed yet. Open the confirmation link RabbitNest sent you, then log in.";
  return null;
}

/** The named fields on the three forms this module writes sentences for. */
export type AuthField = "email" | "password";

/**
 * WHICH FIELDS A REFUSAL IS ABOUT, so the sentence can be attached to them and
 * not only printed above them.
 *
 * `authMessage` already renders a sentence a person can act on, inside a
 * `role="alert"`, so a reader is told once that something went wrong. Nothing
 * then connects it to a box. A reader who tabs back to the email field is told
 * nothing is wrong with it, because `aria-invalid` and `aria-describedby` were
 * never set. Announced once at the top is weaker than announced and attached.
 *
 * THE RULE THIS FUNCTION EXISTS TO KEEP: mark only the fields that actually
 * failed. Marking every field in the form on every refusal makes the attribute
 * meaningless, and it lies: a sign-in refused because the service is not
 * configured has nothing to do with what was typed, and must mark nothing.
 *
 * The mapping is read off the codes `authMessage` matches above, in the same
 * order, and each arm is the field the sentence beside it talks about:
 *
 *   invalid_credentials       both, and this is the only `both` there is. The
 *                             sentence says the two "do not go together" and
 *                             deliberately refuses to say which was wrong, so
 *                             marking one of them would contradict it.
 *   validation_failed on the
 *     email address           email. It is about the text typed in that box.
 *   user_already_exists       email. The address is the thing already taken.
 *   email_not_confirmed       email.
 *   anonymous_provider_disabled
 *                             email, which is the box that was left empty.
 *   weak_password,
 *   same_password,
 *   validation_failed on the
 *     password                password.
 *   bad_jwt and the rest      nothing. A stale link, a dead network and an
 *                             unconfigured project are not a typo, and a
 *                             reader sent back to a box to fix a field that
 *                             was never wrong is worse off than one who was
 *                             only told at the top.
 *
 * Returns the empty array both when nothing is at fault and when `authMessage`
 * had nothing to say, so a caller can apply it unconditionally.
 */
export function fieldsAtFault(e: unknown, surface: AuthSurface): AuthField[] {
  const f = read(e);
  if (!f) return [];
  const { code, message = "" } = f;

  if (
    code === "validation_failed" &&
    /unable to validate email address/i.test(message)
  )
    return ["email"];

  // The reset-request form has one box and never says whose it is.
  if (surface === "forgot") return [];

  if (surface === "reset") {
    if (code === "same_password" || code === "weak_password")
      return ["password"];
    return [];
  }

  if (surface === "register") {
    if (code === "user_already_exists" || /already registered/i.test(message))
      return ["email"];
    if (code === "weak_password") return ["password"];
    if (
      code === "validation_failed" &&
      /requires a valid password/i.test(message)
    )
      return ["password"];
    if (code === "anonymous_provider_disabled") return ["email"];
    return [];
  }

  if (code === "invalid_credentials" || /invalid login credentials/i.test(message))
    return ["email", "password"];
  if (code === "email_not_confirmed") return ["email"];
  return [];
}
