// =============================================================================
// RN-UNGUARDED. THE PROMISES A STUDENT IS GIVEN, GUARDED BY THE CLAIM.
//
// RN-OURWORDS found that two of the three honesty surfaces on the public pages
// were pinned by nothing: the footer could have dropped "not verified" and the
// FAQ could have answered "Yes", and 903 tests would all have stayed green. It
// closed those three. This round asked the same question of every other
// statement the product makes about what it will and will not do, and the
// answer was worse than the one surface it was sent to check.
//
// MEASURED BEFORE ANY OF THIS WAS WRITTEN, one mutation per clean tree, full
// suite each time, sha256 at both ends, applied and restored verified
// (make-it-work/unguarded-evidence/results-measure.json). EIGHTEEN promises
// were WITHDRAWN, not reworded: the product was made to promise the opposite.
// SIXTEEN OF THE EIGHTEEN REDDENED NOTHING. A student's report could have been
// made readable by staff, a private conversation could have been made public,
// her own record could have been made editable, and the scam advice could have
// started claiming RabbitNest checks landlords, and the suite would have
// stayed at 908 passing.
//
// The four closed here are the four ranked by what a student loses if the
// promise is withdrawn silently, which is not the same as how easy each was to
// guard. What was left is written down in make-it-work/ROUND-UNGUARDED.md
// rather than fixed badly.
//
// HOW, AND WHY IT IS NOT A COPY PIN. Each surface is found structurally, by its
// own id or class or by the block it lives in, and then asserted twice:
//
//   * the claim is still MADE, by a clause carrying both its subject and a
//     denial, so a reword that keeps the promise stays green;
//   * and the OPPOSITE is not made anywhere in the same block, so a withdrawal
//     that leaves the old sentence standing beside a new one still reddens.
//
// The second half is the one the mutations taught. A block that still carries
// "not anybody running RabbitNest" three lines down passes the first test while
// the sentence above it has started saying staff read everything.
//
// Source-reading, like card-hierarchy.test.ts and confirm-steps.test.ts: this
// repository has no DOM harness for these pages.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");
const server = (f: string) =>
  readFile(new URL(`../server/src/${f}`, import.meta.url), "utf8");
/** Block comments out, then line comments. Copied from card-hierarchy.test.ts
    for the reason that file gives: a multi-line JSX comment left in the text is
    how an assertion passes on a comment rather than on the page. */
const uncommented = (s: string) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");

/** Markup out and the entities a reader sees put back, so a clause is the
    sentence a person reads and not the JSX around it. A tag becomes a BOUNDARY
    and not a space, which this round got wrong first and the verification
    probes caught: with tags as spaces, "What happens to this, and what does
    not" runs on into the first bullet, so the first thing a reader is told
    arrives inside a clause that already contains the word "not" and every test
    that asks whether a clause is negated answers yes about the heading. */
const text = (s: string) =>
  s
    .replace(/<[^>]*>/g, " \u0001 ")
    .replace(/\{"\s*"\}/g, " ")
    .replace(/&rsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/[ \t\r\n]+/g, " ");

/** Sentences, roughly: enough to keep a denial and its subject in one clause.
    A sentence that an inline tag splits is rejoined by neither half carrying
    the other's subject, which is why every assertion below asks the whole
    block and not one clause chosen by position. */
const clauses = (s: string) =>
  text(s)
    .split(/(?<=[.!?])\s+|\u0001/)
    .map((x) => x.replace(/\u0001/g, " ").trim())
    .filter(Boolean);

const NEGATION =
  /\b(?:no|not|never|neither|nor|nobody|nothing|none|cannot|can't|without|only)\b/i;

/** One clause denies something about `subject`. A reword keeps this true. */
const denies = (block: string, subject: RegExp) =>
  clauses(block).some((c) => subject.test(c) && NEGATION.test(c));

/** The withdrawal catcher: some clause GRANTS a reading to somebody else.
    "Staff at RabbitNest can read it", "Others can read this", "Anybody at
    RabbitNest can read". A sentence that denies in the same clause does not
    count, so "nobody else can read it" is not a grant. */
const grantsReading = (block: string) =>
  clauses(block).filter((c) =>
    /(?<!\b(?:no|not|never|nor|nobody)\s)\b(?:staff|others|other people|anybody|anyone|everyone|we|the owner|the team)\b[^.]{0,80}\b(?:can|may|will) (?:read|see)\b/i.test(
      c,
    ),
  );

/** The block between an anchor and the first `close` after it. */
function block(page: string, anchor: string, close = "</section>") {
  const at = page.indexOf(anchor);
  assert.ok(at > 0, `the block anchored on ${anchor} is gone`);
  const end = page.indexOf(close, at);
  return page.slice(at, end > at ? end : undefined);
}

// -----------------------------------------------------------------------------
// 1. THE REPORT BOX. Ranked first because of what the student is doing when she
// reads it: she has been to a viewing that went wrong and she is deciding
// whether to write down what happened. "Nobody reads it" was already guarded by
// five tests. "Only you can read it" and "nobody has been told" were guarded by
// nothing, and those two are the ones that decide whether she writes the name
// of the person who frightened her.
// -----------------------------------------------------------------------------
test("the report box still says the note is private and goes nowhere", async (t) => {
  const page = uncommented(await src("report-page.tsx"));
  const honest = block(page, 'aria-labelledby="report-truth"');

  await t.test("it still says nobody else can read the note", () => {
    assert.ok(
      denies(honest, /\bread\b/i),
      "the report box stopped saying that nobody else reads the note",
    );
    assert.deepEqual(
      grantsReading(honest),
      [],
      "the report box has started telling her somebody else can read her note",
    );
  });

  await t.test("it still says the note is not sent and nobody is told", () => {
    assert.ok(
      denies(honest, /\bsent\b|\btold\b/i),
      "the report box stopped saying the note is sent nowhere",
    );
  });

  /* The confirmation after she presses save is a separate surface and is the
     last thing she reads: if it tells her it went somewhere, nothing earlier on
     the page undoes that. Found by the word the page uses for its own saved
     state, not by its wording. */
  await t.test("and the confirmation she gets after saving says so too", () => {
    const saved = block(page, "{saved && (", ")}");
    assert.ok(
      denies(saved, /\bsent\b|\btold\b/i),
      "the saved-note confirmation stopped saying it was sent nowhere",
    );
  });
});

// -----------------------------------------------------------------------------
// 2. THE CONVERSATION. Second because of what she puts in it: the page tells her
// that whatever she types, a phone number or an address included, is shown to
// the other person and to nobody else, and that nothing is emailed. Both were
// unguarded. "RabbitNest does not read, check or filter what you write" was
// already guarded by five tests; the two beside it were not.
// -----------------------------------------------------------------------------
test("the conversation still says who can read it and that it is not mailed", async (t) => {
  const page = uncommented(await src("thread-page.tsx"));
  const honest = block(page, 'aria-labelledby="thread-truth"');

  await t.test("still only the two people on the viewing", () => {
    assert.ok(
      denies(honest, /\bread\b/i),
      "the thread page stopped saying who cannot read the conversation",
    );
    assert.deepEqual(
      grantsReading(honest),
      [],
      "the thread page has started telling her somebody else can read it",
    );
  });

  await t.test("still nothing emailed", () => {
    const bullets = block(honest, "<ul>", "</ul>");
    assert.ok(
      denies(bullets, /email/i),
      "the thread page stopped saying that messages are not emailed",
    );
  });
});

// -----------------------------------------------------------------------------
// 3. HER OWN RECORD. Third because it is the page the privacy page sends her to
// to check everything else: "Only you can read this, and nobody, including you,
// can change or remove an entry." If that can be withdrawn silently, the one
// place the product offers as evidence is the one place nothing watches. Both
// the page itself and the privacy page's account of it are asserted, because
// the two can drift apart and only one of them is linked from the footer.
// -----------------------------------------------------------------------------
test("the record still says it is yours alone and cannot be rewritten", async (t) => {
  await t.test("on the record page itself", async () => {
    const page = uncommented(await src("record-page.tsx"));
    const intro = block(page, 'className="subtitle"', "</p>");
    assert.ok(
      denies(intro, /\bread\b/i),
      "the record page stopped saying nobody else can read it",
    );
    assert.ok(
      denies(intro, /change|remove|delete|edit/i),
      "the record page stopped saying an entry cannot be changed or removed",
    );
    assert.deepEqual(
      grantsReading(intro),
      [],
      "the record page has started telling her somebody else can read it",
    );
  });

  await t.test("and in the privacy page's account of it", async () => {
    const page = uncommented(await src("privacy-page.tsx"));
    const section = block(page, "<h2>Your own record of all this</h2>", "</li>");
    assert.ok(
      denies(section, /\bread\b/i),
      "the privacy page stopped saying the record is yours alone",
    );
    assert.ok(
      denies(section, /change|delete|remove|edit/i),
      "the privacy page stopped saying an entry cannot be changed or deleted",
    );
    assert.deepEqual(
      grantsReading(section),
      [],
      "the privacy page has started telling her somebody else can read her record",
    );
  });
});

// -----------------------------------------------------------------------------
// 4. THE SCAM ADVICE. Fourth because it is the one promise that is also an
// instruction: the only reason the page tells her to slow down is that nobody
// checked the person asking for money. Withdrawn, it becomes advice to relax.
// -----------------------------------------------------------------------------
test("the scam advice still says nobody checked the landlord", async () => {
  const page = uncommented(await src("plan-page.tsx"));
  const card = block(page, 'id: "scam"', "},");
  assert.ok(
    denies(card, /check|verif/i),
    "the scam advice stopped saying that RabbitNest checks nothing",
  );
  assert.ok(
    !/RabbitNest (?:checks|verifies|has checked|has verified)\b/i.test(
      text(card),
    ),
    "the scam advice has started claiming RabbitNest checks landlords or listings",
  );
});

// -----------------------------------------------------------------------------
// 5. THE PROMISE THAT HAD ALREADY BROKEN, AND THE RELATION THAT KEEPS IT TRUE.
//
// The privacy page said "RabbitNest sends nothing to your email address". Two
// shipped paths send to it: the sign-in system's confirmation and reset links,
// which account-pages.tsx offers a Resend button for, and server/src/mail,
// which posts a copy of the booking and the cancellation notice as soon as a
// transport is configured. The sentence was false and nothing was watching it;
// it is corrected in privacy-page.tsx and this is what stops it coming back.
//
// This is a RELATION and not a pin: it holds the page against the code. While
// a mail path exists, the page may not tell a reader that nothing is sent, and
// it must say when something is. If somebody deletes server/src/mail the first
// half stops being required, which is correct: the page would be true again.
// -----------------------------------------------------------------------------
test("the privacy page does not deny mail the product actually sends", async (t) => {
  const page = uncommented(await src("privacy-page.tsx"));
  const mails =
    /deliverAfterResponse\(/.test(await server("app.ts")) &&
    /composeNotice/.test(await server("mail/compose.ts"));
  const auth = await src("account-pages.tsx");
  const authMails =
    /auth\.signUp\(/.test(auth) || /auth\.resend\(/.test(auth);

  await t.test("the product does send to an address, both ways", () => {
    assert.ok(mails, "the notice mail path is gone; re-read this whole test");
    assert.ok(authMails, "the sign-in mail path is gone; re-read this test");
  });

  await t.test("so the page does not say that nothing is sent", () => {
    const sentences = clauses(page);
    const denials = sentences.filter((c) =>
      /\b(?:sends?|send)\b[^.]{0,40}\b(?:nothing|no mail|no email)\b/i.test(c) ||
      /\bnothing\b[^.]{0,30}\b(?:is sent|sent)\b[^.]{0,30}\bemail/i.test(c),
    );
    assert.deepEqual(
      denials,
      [],
      "the privacy page has gone back to promising that RabbitNest sends nothing to an email address, which is false while server/src/mail exists",
    );
  });

  await t.test("and it tells her when something is sent", () => {
    assert.ok(
      clauses(page).some(
        (c) =>
          /email address/i.test(c) &&
          /\b(?:writes?|sends?|note|link)\b/i.test(c) &&
          !NEGATION.test(c),
      ),
      "the privacy page stopped telling her that RabbitNest writes to her email address at all",
    );
  });
});
