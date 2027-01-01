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
    const section = block(
      page,
      "<h2>Your own record of all this</h2>",
      "<Kept",
    );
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
  const authMails = /auth\.signUp\(/.test(auth) || /auth\.resend\(/.test(auth);

  await t.test("the product does send to an address, both ways", () => {
    assert.ok(mails, "the notice mail path is gone; re-read this whole test");
    assert.ok(authMails, "the sign-in mail path is gone; re-read this test");
  });

  await t.test("so the page does not say that nothing is sent", () => {
    const sentences = clauses(page);
    const denials = sentences.filter(
      (c) =>
        /\b(?:sends?|send)\b[^.]{0,40}\b(?:nothing|no mail|no email)\b/i.test(
          c,
        ) ||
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

// =============================================================================
// RN-TWELVE. THE TWELVE RN-UNGUARDED MEASURED AND LEFT, AND THE ONE IT MISSED.
//
// RN-UNGUARDED withdrew eighteen promises, found sixteen unguarded, closed the
// worst four and listed what it left with the probe ids. This round re-measured
// every one of those before writing a line
// (make-it-work/twelve-evidence/results-before.json, one mutation per clean
// tree, sha256 both ends, full suite each time) and the list was right about
// ten of them and wrong about one: G2, the privacy page's account of the
// record, is CLOSED, by the guard RN-UNGUARDED wrote in section 3 above. Its
// own W7 probe is the same mutation and reddened 2. Measured again here: 2 red.
//
// The one it missed is in section 12. Nothing in the product executes at the 30
// day mark, and both pages said the messages are removed then.
//
// Each section below guards a CLAIM and not a sentence. Where the claim can be
// held against the code that implements it, it is: a page is wrong when it
// disagrees with the database, not when it disagrees with the wording somebody
// chose for it on 28 December.
// =============================================================================
const sql = (f: string) =>
  readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
/** SQL with its line comments gone, so a statement quoted in a comment is not
    read as a statement the database runs. 014 holds a whole pg_cron block in a
    comment and section 12 turns on that block not existing. */
const unSqlCommented = (s: string) =>
  s
    .split("\n")
    .filter((l) => !/^\s*--/.test(l))
    .join("\n");
/** The body of one SQL function, from its CREATE to the REVOKE that follows. */
function fn(file: string, name: string) {
  const at = file.indexOf(`create or replace function public.${name}(`);
  assert.ok(at > 0, `${name}() is gone from the migration`);
  const end = file.indexOf(`revoke execute on function public.${name}(`, at);
  return file.slice(at, end > at ? end : undefined);
}
/** A clause asserts something positively: it carries every word and no denial. */
const asserts = (blk: string, ...words: RegExp[]) =>
  clauses(blk).filter(
    (c) => words.every((w) => w.test(c)) && !NEGATION.test(c),
  );
/** THE SECOND LESSON OF THE PARTIAL WITHDRAWAL, one level below the first.
    `asserts` asks whether a clause carries no denial ANYWHERE in it, and a
    clause can carry a grant and a denial at once: "The owner of the home is
    told that you wrote something, and is not told which viewing it was about."
    satisfies the denial test and grants the thing being denied. Measured and
    not reasoned: probes WD4, WD7, WD8, WD9 and PW3 in
    make-it-work/twelve-evidence/results-verify.json all passed against the
    first version of the five tests below. So a grant is matched by ADJACENCY,
    the verb beside its subject, and the rest of the clause cannot excuse it. */
const grants = (blk: string, pattern: RegExp) =>
  clauses(blk).filter((c) => pattern.test(c));
/** The block after an anchor's own element, so a section heading that carries
    the claim's words cannot answer a question asked about the body. The heading
    "RabbitNest does not check who anyone is" satisfied every negation question
    asked of the section below it, which is why probe WD4 passed. */
const below = (page: string, anchor: string, close: string) => {
  const b = block(page, anchor, close);
  const nl = b.indexOf("\n");
  return nl > 0 ? b.slice(nl) : b;
};

// -----------------------------------------------------------------------------
// 6. G10, "THE NOTICE DOES NOT CONTAIN THE MESSAGE", which RN-UNGUARDED ranked
// first of what it left and said should have been its fifth. It is the claim
// that makes the rest of the messaging section safe to believe: the page invites
// her to type a door code, and this is the sentence that says the door code is
// not then copied into a row a notice email can be made from.
//
// Guarded on both surfaces and against the function. The relation is the strong
// half: send_booking_message() may not hand any part of the body to
// add_notice(). A page can be reworded; that call cannot be changed without the
// promise becoming false.
// -----------------------------------------------------------------------------
test("the notice still does not carry the message, on both pages and in the database", async (t) => {
  const carried = (blk: string) =>
    clauses(blk).filter(
      (c) =>
        /\bnotice\b[^.]{0,60}\b(?:contains?|carries|carry|includes?|holds?)\b/i.test(
          c,
        ) && !NEGATION.test(c),
    );
  const denied = (blk: string) =>
    clauses(blk).some(
      (c) =>
        /\bnotice\b/i.test(c) &&
        /\b(?:contain|carry|carries|include|hold)/i.test(c) &&
        NEGATION.test(c),
    );

  await t.test("the privacy page still says it", async () => {
    const page = uncommented(await src("privacy-page.tsx"));
    const section = block(
      page,
      "<h2>You and the owner can write to each other about a viewing</h2>",
      "<Kept",
    );
    assert.ok(
      denied(section),
      "the privacy page stopped saying the notice does not contain the message",
    );
    assert.deepEqual(
      carried(section),
      [],
      "the privacy page has started telling her the notice carries the message",
    );
  });

  await t.test("and so does the conversation itself", async () => {
    const page = uncommented(await src("thread-page.tsx"));
    const honest = block(page, 'aria-labelledby="thread-truth"');
    assert.ok(
      denied(honest),
      "the thread page stopped saying the notice does not contain the message",
    );
    assert.deepEqual(
      carried(honest),
      [],
      "the thread page has started telling her the notice carries the message",
    );
  });

  /* THE DATABASE HALF IS ALREADY GUARDED, AND I WROTE A SECOND COPY OF IT
     BEFORE I MEASURED. A subtest sat here asserting that the add_notice() call
     inside send_booking_message() is handed no part of the body. Probe WD3 put
     the body into that call and reddened SEVEN tests across three files, two of
     which say exactly this and were written by 014's own round:
     booking-messages.test.ts's "the one add_notice call passes no part of the
     message" and "the real notice names the listing and nothing else". So the
     relation that matters here was never missing; what was missing was the
     PAGE saying it, which is what the two subtests above now hold. Removed
     rather than kept beside them, for the reason the file it duplicates gives:
     two reds for one fault is how RN-FOCUS was sent chasing a bug that did not
     exist. The red counts are in make-it-work/twelve-evidence/results-verify.json. */
});

// -----------------------------------------------------------------------------
// 7. G4, AND IT IS TASK 3: THE SAME CLAIM TWICE, GUARDED ONCE.
//
// "RabbitNest does not check who anyone is" is on the privacy page and the FAQ
// answers the same question in its own words. RN-OURWORDS guarded the FAQ. The
// privacy page's copy was guarded by nothing, measured here before this test
// existed: the FAQ withdrawal reddens 2, the privacy page's withdrawal reddened
// 0. A product that says the same thing in two places and guards one of them
// tells a reader whichever version somebody edited last.
//
// Both are now held by ONE relation, applied to each surface in turn, so
// neither can drift while the other stands. The owner panel says it a third
// time at public-pages.tsx:740 and is pinned word for word by three rounds'
// standing decision; it is deliberately not touched here.
// -----------------------------------------------------------------------------
test("nobody is checked, said on both surfaces and guarded by one rule", async (t) => {
  const unchecked = (blk: string, where: string) => {
    assert.ok(
      denies(blk, /check|verif|identity|document|background/i),
      `${where} stopped saying that nobody is checked`,
    );
    assert.deepEqual(
      grants(
        blk,
        /\bRabbitNest\s+(?:checks|verifies|has checked|has verified)\b/i,
      ),
      [],
      `${where} has started claiming RabbitNest checks or verifies somebody`,
    );
    assert.deepEqual(
      clauses(blk).filter(
        (c) =>
          /\b(?:identity document|phone check|background check)\b/i.test(c) &&
          !NEGATION.test(c),
      ),
      [],
      `${where} has started claiming one of the three checks exists`,
    );
  };

  await t.test("the privacy page", async () => {
    const page = uncommented(await src("privacy-page.tsx"));
    unchecked(
      below(page, "<h2>RabbitNest does not check who anyone is</h2>", "<Kept"),
      "the privacy page",
    );
  });

  await t.test("the FAQ, by the same rule and not a second one", async () => {
    const page = uncommented(await src("public-pages.tsx"));
    unchecked(
      block(page, '"Are properties and landlords verified?"', "],"),
      "the FAQ",
    );
  });
});

// -----------------------------------------------------------------------------
// 8. G18, THE CANCELLED SLOT REOPENS. The only promise of the eighteen that
// RN-UNGUARDED also checked against the database, and it is TRUE: 001's unique
// index is partial on `status <> 'cancelled'` and available_slots() hides a slot
// only while a booking on it is not cancelled. It is a positive promise, so the
// guard is the other way round: the claim must still be MADE, and no clause may
// deny it. The relation is the two clauses that make it true.
// -----------------------------------------------------------------------------
test("a cancelled slot is still promised to reopen, and still does", async (t) => {
  await t.test(
    "the FAQ still says the time goes back on the listing",
    async () => {
      const page = uncommented(await src("public-pages.tsx"));
      const answer = block(page, '"Can I cancel a viewing?"', "],");
      assert.ok(
        asserts(
          answer,
          /\bslot\b|\btime\b/i,
          /available|open|offered|other students/i,
        ).length > 0,
        "the FAQ stopped telling a student that cancelling reopens the time for somebody else",
      );
      assert.equal(
        clauses(answer).some(
          (c) => /\bslot\b|\btime\b/i.test(c) && NEGATION.test(c),
        ),
        false,
        "the FAQ has started telling her a cancelled slot is not offered to anyone else",
      );
    },
  );

  await t.test("and the database still reopens it", async () => {
    const one = await sql("001_homebridge.sql");
    assert.match(
      one,
      /create unique index one_reservation_per_slot on public\.bookings\(slot_id\) where status <> 'cancelled';/,
      "the reservation index is no longer partial, so a cancelled slot can no longer be rebooked and the FAQ answer is false",
    );
    assert.match(
      one,
      /create function public\.available_slots\(p_property uuid\)[\s\S]{0,600}?b\.status<>'cancelled'/,
      "available_slots() no longer excludes only live bookings, so a cancelled slot may not come back",
    );
  });
});

// -----------------------------------------------------------------------------
// 9. G5 AND G8, the two halves of what cannot be removed: a notice, and an
// account. They are one section apart on the page and they are the two the
// product is least able to take back, because a notice is the other person's
// record as well and an account is tied to bookings that are not the holder's
// alone. Held against the grants: 006 gives a reader SELECT and UPDATE of
// read_at and nothing else, so there is no delete to offer.
// -----------------------------------------------------------------------------
test("notices and accounts are still said to be undeletable, and still are", async (t) => {
  const page = uncommented(await src("privacy-page.tsx"));

  await t.test("a notice still cannot be deleted by anybody", () => {
    const section = block(
      page,
      "<h2>Notices are kept, and carry no contact details</h2>",
      "<Kept",
    );
    assert.ok(
      denies(section, /delete|remove/i),
      "the privacy page stopped saying a notice cannot be deleted",
    );
    assert.deepEqual(
      grants(
        section,
        /(?:you|anyone|anybody|either of you|the owner)\s+can\s+(?:delete|remove)\b|\b(?:delete|remove) (?:one|it|them) yourself\b/i,
      ),
      [],
      "the privacy page has started offering her a way to delete a notice",
    );
  });

  await t.test("and there is still no delete button", () => {
    const section = block(
      page,
      "<h2>You cannot delete your account, and here is what you can</h2>",
      "<Kept",
    );
    assert.ok(
      denies(section, /delete button|delete/i),
      "the privacy page stopped saying there is no delete button",
    );
    assert.deepEqual(
      grants(section, /\b(?:has|offers|there is) a delete button\b/i),
      [],
      "the privacy page has started claiming a delete button exists",
    );
  });

  await t.test(
    "and the database still grants no delete on a notice",
    async () => {
      const six = unSqlCommented(await sql("006_notifications.sql"));
      assert.match(
        six,
        /grant select on public\.notifications to authenticated;/,
      );
      assert.equal(
        /grant[^;]*\b(?:delete|insert)\b[^;]*on public\.notifications to (?:authenticated|anon)/i.test(
          six,
        ),
        false,
        "a DELETE or INSERT grant on notifications would make the page's promise false",
      );
    },
  );
});

// -----------------------------------------------------------------------------
// 10. G3, G6 AND G7: the three RN-UNGUARDED ranked lowest, which are the three
// that say what the product never asks for. They are low harm one at a time and
// they are the whole of the reason a reader believes the rest of the page: a
// product that quietly started asking for a phone number would have a page
// saying it never asks, and nothing between the two.
// -----------------------------------------------------------------------------
test("the three things RabbitNest never asks for are still never asked for", async (t) => {
  const page = uncommented(await src("privacy-page.tsx"));
  // Closed on <Kept and not on </li>: the section's bullets are list items, so
  // the first </li> after the heading is the end of the first bullet and a
  // block cut there cannot see the two below it. Found by this test failing on
  // a promise the page still makes.
  const absent = block(page, "<h2>What RabbitNest does not have</h2>", "<Kept");

  await t.test(
    "no phone number is asked for, and none is collected",
    async () => {
      const owner = block(
        page,
        "<h2>What the owner sees about you</h2>",
        "<Kept",
      );
      assert.ok(
        denies(owner, /phone/i),
        "the privacy page stopped saying RabbitNest never asks for a phone number",
      );
      assert.deepEqual(
        grants(
          owner,
          /\bRabbitNest\s+(?:asks|requires|collects|wants|keeps)\b/i,
        ),
        [],
        "the privacy page has started saying RabbitNest asks for a phone number",
      );
      const schema = (
        await Promise.all(
          ["001_homebridge.sql", "013_pseudonymise.sql"].map((f) => sql(f)),
        )
      ).join("\n");
      assert.equal(
        /\b(?:phone|telephone|mobile)\w*\s+(?:text|varchar|char)/i.test(
          unSqlCommented(schema),
        ),
        false,
        "a column for a telephone number now exists, which makes the page false",
      );
    },
  );

  await t.test("no age is asked for", () => {
    assert.ok(
      denies(absent, /\bage\b|how old/i),
      "the privacy page stopped saying RabbitNest never asks your age",
    );
    assert.deepEqual(
      grants(
        absent,
        /\bRabbitNest\s+(?:asks|requires|records|collects|wants)\b[^.]{0,40}(?:\bage\b|how old)/i,
      ),
      [],
      "the privacy page has started saying RabbitNest asks your age",
    );
  });

  await t.test(
    "and nothing limits how many viewings she may book",
    async () => {
      assert.ok(
        denies(absent, /limits?\b|how many viewings/i),
        "the privacy page stopped saying nothing limits how many viewings one person can book",
      );
      assert.deepEqual(
        grants(
          absent,
          /\bRabbitNest\s+limits\b|\bthere is a limit\b|\ban owner (?:can|may) refuse\b/i,
        ),
        [],
        "the privacy page has started claiming a booking limit or an owner's refusal",
      );
      const book = fn(await sql("011_account_log.sql"), "book_viewing");
      assert.equal(
        /count\([^)]*\)[^;]*from public\.bookings/i.test(book),
        false,
        "book_viewing() now counts a student's bookings, so a cap may exist and the page would be false",
      );
    },
  );
});

// -----------------------------------------------------------------------------
// 11. THE PRIVACY PAGE'S OWN COPY OF THE REPORT BOX'S PROMISES, which is
// RN-UNGUARDED's item 6 and the other half of section 1 above. "Nobody reads it"
// was already guarded by account-log.test.ts; the two beside it were not. They
// are the ones a reader of /privacy meets before she ever opens the box.
// -----------------------------------------------------------------------------
test("the privacy page still says the report goes nowhere and tells nobody", async (t) => {
  const page = uncommented(await src("privacy-page.tsx"));
  const section = block(
    page,
    "<h2>If something goes wrong, you can write it down</h2>",
    "</li>",
  );

  await t.test("nothing is sent", () => {
    assert.ok(
      denies(section, /\bsent\b|\bsend\b/i),
      "the privacy page stopped saying nothing is sent anywhere",
    );
    assert.deepEqual(
      asserts(section, /\bsent\b/i, /team|staff|owner|police|anyone/i),
      [],
      "the privacy page has started telling her the note is sent to somebody",
    );
  });

  await t.test("and the owner is not told", () => {
    assert.ok(
      denies(section, /\btold\b/i),
      "the privacy page stopped saying the owner is not told",
    );
    assert.deepEqual(
      grants(
        section,
        /\bowner[^.]{0,30}\b(?:is told|has been told|will be told)\b/i,
      ),
      [],
      "the privacy page has started telling her the owner is told she wrote something",
    );
  });
});

// -----------------------------------------------------------------------------
// 12. THE ONE RN-UNGUARDED DID NOT MEASURE, AND IT WAS ALREADY OVERSTATED.
//
// Both pages told her that at 30 days the messages "are removed", flatly.
// 014_booking_messages.sql says in its own head that the promise is weaker than
// that and asks for it to be stated rather than implied: "NOTHING IN THIS
// PRODUCT EXECUTES AT THAT INSTANT ... A quiet account's closed threads sit in
// the table, readable by nobody, until somebody comes back." The removal is
// sweep_my_closed_threads(), and its only caller in the schema is
// booking_thread(). There is no cron.schedule in this project; 014 part G hands
// the owner the statement that would make the clock exact and does not run it.
// So a student who found a flat and never came back still has whatever she
// typed in the table. Both pages are corrected and this is the relation that
// holds them there.
//
// It is a RELATION and not a pin, in the same shape as section 5: while nothing
// is scheduled, neither page may promise removal at the mark, and both must say
// what happens if nobody returns. If somebody runs the pg_cron statement and
// puts it in a migration, the first half stops being required and the pages may
// go back to the flat sentence, which would then be true.
// -----------------------------------------------------------------------------
test("neither page promises a removal nothing in the product performs", async (t) => {
  const migrations = unSqlCommented(await sql("014_booking_messages.sql"));
  const scheduled = /cron\.schedule\(/.test(migrations);

  await t.test("nothing in the product runs at the 30 day mark", () => {
    assert.equal(
      scheduled,
      false,
      "a schedule now exists; re-read this whole test, because the pages may now say removal happens at the mark",
    );
    // Its own definition, its revoke and its grant name it too, so a caller is
    // a line that is none of those three.
    const callers = migrations
      .split("\n")
      .filter(
        (l) =>
          /sweep_my_closed_threads\(\)/.test(l) &&
          !/^\s*(?:create|revoke|grant)\b/.test(l),
      );
    assert.equal(
      callers.length,
      1,
      `sweep_my_closed_threads() is called from ${callers.length} places, not the one read path; re-read this whole test`,
    );
    assert.match(
      fn(migrations, "booking_thread"),
      /public\.sweep_my_closed_threads\(\)/,
      "the only thing that removes a closed thread is no longer called by the read path, so nothing removes one at all",
    );
  });

  /** The words the product uses for a row going, so neither assertion below is
      a pin on the word "removed": a reword to "taken out of the database" is
      the same promise and stays green. */
  const GOES = /\bremov\w*|\bgone\b|\btaken out\b|\bdeleted\b/i;
  /** A clause promising the rows go, with no condition attached to it. */
  const unconditional = (blk: string) =>
    clauses(blk).filter(
      (c) =>
        GOES.test(c) &&
        /\b(?:after that|afterwards|then|30 days|thirty days)\b/i.test(c) &&
        !/\b(?:cancel|cancelled|next time|comes back|come back|opens|until|unless|runs)\b/i.test(
          c,
        ),
    );
  const conditionStated = (blk: string) =>
    clauses(blk).some(
      (c) =>
        GOES.test(c) &&
        /\b(?:next time|comes back|come back|opens a conversation|until one of you)\b/i.test(
          c,
        ),
    );

  await t.test("so the privacy page says what actually happens", async () => {
    const section = block(
      uncommented(await src("privacy-page.tsx")),
      "<h2>You and the owner can write to each other about a viewing</h2>",
      "<Kept",
    );
    assert.deepEqual(
      unconditional(section),
      [],
      "the privacy page has gone back to promising the messages are removed at the 30 day mark, which nothing in the product does",
    );
    assert.ok(
      conditionStated(section),
      "the privacy page stopped saying when the messages actually go",
    );
  });

  await t.test("and so does the conversation", async () => {
    const honest = block(
      uncommented(await src("thread-page.tsx")),
      'aria-labelledby="thread-truth"',
    );
    assert.deepEqual(
      unconditional(honest),
      [],
      "the thread page has gone back to promising the messages are removed at the 30 day mark, which nothing in the product does",
    );
    assert.ok(
      conditionStated(honest),
      "the thread page stopped saying when the messages actually go",
    );
  });
});

// =============================================================================
// RN-OVERSTATED. THE THIRD SHAPE, AND IT IS THE ONE THE LAST TWO ROUNDS FOUND
// TWICE WITHOUT NAMING IT.
//
// RN-UNGUARDED found a sentence that was FLATLY FALSE. RN-TWELVE found one that
// was OVERSTATED: true when somebody comes back, conditional when nobody does,
// written as though it always held. Both defects have the same shape and this
// round went looking for it on purpose. Three more statements have it and all
// three turn on the same hinge: WHO ACTED.
//
// The hinge is one line of SQL. 006_notifications.sql's add_notice() opens
//
//     if p_recipient is null or p_recipient = p_actor then return; end if;
//
// so the product is built never to tell you about your own action, which is
// deliberate, good, and the reason notices-page.tsx says "the other person" in
// both its subtitle and its empty state. Two pages had not caught up:
// privacy-page.tsx promised a notice "when a viewing is booked, cancelled or
// completed" with nothing on it about whose action it was, and its mail bullet
// promised a note "when a viewing you are part of is booked or cancelled" when
// the mail follows the notice and therefore skips the actor too
// (resolveRecipientForBooking reads the newest notice on the booking). The
// third is account-pages.tsx: "Everywhere RabbitNest showed your name, it shows
// that instead", on the only page with the withdrawal button on it, when
// 013_pseudonymise.sql names in its own head the one place it does not.
//
// Guarded as RELATIONS, each held against the code that makes it true or false,
// so a reword stays green and a withdrawal reddens. Proved both ways, plus a
// partial each, in make-it-work/overstated-evidence/results-verify.json.
// =============================================================================

/** A clause granting YOU a notice about an event. Deliberately loose on the
    verb: "writes you a notice", "you are sent a notice", "a notice arrives"
    are the same promise and a reword between them must not matter. */
const noticeToYou = (c: string) =>
  /\bnotice\b/i.test(c) &&
  /\byou\b|\byour\b/i.test(c) &&
  /\b(?:writes?|written|sends?|sent|gives?|given|arrives?|tells?|told)\b/i.test(
    c,
  );
/** The clause names whose action it was, in any of the ways English offers. */
const namesTheOther =
  /\bthe other person\b|\bthe other of you\b|\bsomebody else\b|\bsomeone else\b|\bthe other party\b|\bwhoever did not\b|\bnot the one who\b/i;
/** The event list the promise is made about. Both verbs, so a clause about one
    event ("if the owner cancels your viewing, the notice names them") is not
    read as the general promise. */
const theEventList = (c: string) =>
  /\bbook\w*\b/i.test(c) && /\bcancel\w*\b/i.test(c);

// -----------------------------------------------------------------------------
// 13. THE NOTICE PROMISE, ON THE PAGE AND IN THE FUNCTION THAT DECIDES IT.
//
// Ranked first of this round's three by what a student loses: she books her
// first viewing, has just read that RabbitNest writes her a notice when a
// viewing is booked, opens her notices and reads "Nothing to report." The page
// does not tell her that her own booking is in her record instead, so the only
// thing she has to go on is a feed that looks broken.
// -----------------------------------------------------------------------------
test("the pages promise notice for the other person's action and not for your own", async (t) => {
  const notices = unSqlCommented(await sql("006_notifications.sql"));
  const log = unSqlCommented(await sql("011_account_log.sql"));

  await t.test("the database refuses to notify an actor, in one place", () => {
    assert.match(
      fn(notices, "add_notice"),
      /if p_recipient is null or p_recipient = p_actor then return; end if;/,
      "add_notice() no longer returns early for the actor, so a page may now promise notice of your own action; re-read this whole test",
    );
    // And the three callers still send it to the other side. If one of them
    // ever addresses the actor, the early return is the only thing stopping it
    // and this test should fail loudly rather than the page quietly becoming
    // true for the wrong reason.
    assert.match(
      fn(log, "book_viewing"),
      /add_notice\(p\.landlord_id,auth\.uid\(\)/,
      "booking no longer notifies the landlord",
    );
    assert.match(
      fn(log, "complete_booking"),
      /add_notice\(b\.student_id,auth\.uid\(\)/,
      "completion no longer notifies the student",
    );
    assert.match(
      log,
      /b\.student_id is distinct from auth\.uid\(\)/,
      "a retired listing no longer skips the owner who retired it",
    );
  });

  await t.test("so the privacy page says whose action it is", async () => {
    const section = block(
      uncommented(await src("privacy-page.tsx")),
      "<h2>Notices are kept, and carry no contact details</h2>",
      "<Kept",
    );
    const sweeping = clauses(section).filter(
      (c) => noticeToYou(c) && theEventList(c) && !namesTheOther.test(c),
    );
    assert.deepEqual(
      sweeping,
      [],
      "the privacy page has gone back to promising you a notice whoever acted, which add_notice() will not write",
    );
    assert.ok(
      clauses(section).some(
        (c) =>
          /\byourself\b/i.test(c) &&
          (/\brecord\b/i.test(c) || NEGATION.test(c)),
      ),
      "the privacy page stopped telling her where her own actions go instead",
    );
  });

  await t.test("and the notices page still agrees with it", async () => {
    // The surface she actually reads when the feed is empty. It was corrected
    // first; this holds the two pages to one answer, which is the thing that
    // went wrong: one surface was right for days while the other was not.
    const page = uncommented(await src("notices-page.tsx"));
    assert.equal(
      clauses(page).filter(
        (c) => noticeToYou(c) && theEventList(c) && !namesTheOther.test(c),
      ).length,
      0,
      "the notices page has gone back to promising a feed of your own actions",
    );
  });

  await t.test("and the mail bullet says it too", async () => {
    const page = uncommented(await src("privacy-page.tsx"));
    const mails = /resolveRecipientForBooking/.test(
      await server("mail/deliver.ts"),
    );
    assert.ok(mails, "the mail recipient lookup is gone; re-read this test");
    // The mail is a copy of the notice and is addressed from the notice, so it
    // inherits the actor rule. A clause promising mail about an event must not
    // promise it to whoever caused the event.
    // NO `!NEGATION` HERE, and the probe is why. The first version of this
    // filter excluded any clause carrying a denial, and NEGATION includes
    // "only": the withdrawn sentence reads "that one is sent only if whoever
    // runs this site has set up sending at all", so probe WD2 put the
    // overstatement back and went green. What makes the clause safe is naming
    // whose action it was, not denying something somewhere in it.
    const promised = clauses(page).filter(
      (c) =>
        /\b(?:note|mail|email|writes to your email)\b/i.test(c) &&
        theEventList(c) &&
        !namesTheOther.test(c),
    );
    assert.deepEqual(
      promised,
      [],
      "the privacy page has gone back to promising mail whoever booked or cancelled, when the mail follows the notice and skips the actor",
    );
  });

  /* AND THE SAME BULLET, ASKED THE CLAIM INSTEAD OF THE PHRASE. The two
     assertions above are satisfied by the words "the other person" appearing
     anywhere in the clause, which is exactly what let the bullet stand while
     promising a student mail "when the other person books": naming an actor
     is not the same as naming one who exists. Only a student can book. 011's
     book_viewing() raises 'Student account required' for any other role and
     refuses a landlord his own property besides, so "the other person books"
     is addressed to an owner and to nobody else, and the student reading it
     is promised mail for an event that cannot be addressed to her by anyone.
     Held against that refusal rather than against a wording: while the
     database refuses a non-student a booking, a clause that promises mail
     about a booking must say who does the booking. */
  await t.test("and the mail bullet names who can book", async () => {
    assert.match(
      fn(log, "book_viewing"),
      /public\.my_role\(\)<>'student' then raise exception 'Student account required'/,
      "book_viewing() no longer refuses a non-student, so a page may now promise either role mail about the other one booking; re-read this whole test",
    );
    const page = uncommented(await src("privacy-page.tsx"));
    // A clause that promises mail, and not one that merely says the word
    // "email" about what somebody can SEE: the first version of this filter
    // asked only for the noun and caught three clauses about the two names on
    // the appointments page, which are not promises of mail at all. A sending
    // verb is what makes it a promise. Unlike the assertion above this one
    // does NOT require both verbs of theEventList, deliberately: a clause that
    // promised mail about a booking alone is the exact thing being guarded
    // against and must not be able to pass by dropping the word "cancels".
    // AND THE ATTRIBUTION IS READ NEXT TO THE VERB, not anywhere in the
    // clause: probe PW2 put the booking back on "the other person" and moved
    // "a student" onto the cancellation half, which the first version of this
    // filter accepted because it only asked whether the words "a student"
    // occurred somewhere. The clause must name a student WITHIN forty
    // characters of the booking verb. That is still a proximity test and not a
    // parse, and it is written down as the limit it is.
    const unattributed = clauses(page).filter(
      (c) =>
        /\b(?:note|mail|email)\b/i.test(c) &&
        /\b(?:writes?|written|sends?|sent|arrives?|goes out)\b/i.test(c) &&
        /\bbook\w*\b/i.test(c) &&
        !/\ba student\b[^.]{0,40}\bbook\w*\b/i.test(c),
    );
    assert.deepEqual(
      unattributed,
      [],
      "the privacy page promises mail about a booking without saying a student is the one who books, so a student is promised mail for an event the database cannot address to her",
    );
  });
});

// -----------------------------------------------------------------------------
// 14. WITHDRAWAL, AND THE ONE PLACE THE NAME STAYS.
//
// Third by what a student loses, because the person who loses here is an owner,
// and first by when he loses it: this is the page with the button, so the
// sweeping version of the sentence is read in the moment the decision is made.
// 013 does not rewrite a notice body, on purpose, and 009 gives the reason. The
// page may say so or the procedure may change; it may not say neither.
// -----------------------------------------------------------------------------
test("the withdrawal page does not promise a replacement everywhere", async (t) => {
  const file = unSqlCommented(await sql("013_pseudonymise.sql"));
  const at = file.indexOf(
    "create or replace function public.pseudonymise_my_account()",
  );
  assert.ok(at > 0, "pseudonymise_my_account() is gone from 013");
  const body = file.slice(at, file.indexOf("$$;", at));

  await t.test("the procedure still leaves notice bodies alone", () => {
    assert.ok(
      !/update\s+public\.notifications/i.test(body),
      "pseudonymise_my_account() now rewrites notice bodies; if it rewrites the cancellation name too, the page may go back to the sweeping sentence, so re-read this whole test",
    );
    assert.match(
      body,
      /update public\.profiles/,
      "the procedure no longer replaces the profile at all; re-read this test",
    );
  });

  await t.test("so the page does not claim every place", async () => {
    const page = uncommented(await src("account-pages.tsx"));
    const sweeping = clauses(page).filter(
      (c) =>
        /\b(?:everywhere|every place|wherever|anywhere)\b/i.test(c) &&
        /\bname\b/i.test(c) &&
        !/\balmost\b|\bnearly\b|\bexcept\b|\bapart from\b|\bother than\b/i.test(
          c,
        ),
    );
    assert.deepEqual(
      sweeping,
      [],
      "the withdrawal page has gone back to promising the placeholder shows everywhere, and 013 says in its own head that it does not",
    );
  });

  await t.test("and it names the notice that keeps the name", async () => {
    const page = uncommented(await src("account-pages.tsx"));
    assert.ok(
      clauses(page).some(
        (c) =>
          /\bnotice\b/i.test(c) && /\bcancel\w*/i.test(c) && /\bname/i.test(c),
      ),
      "the withdrawal page stopped naming the one place an owner's real name stays after he withdraws",
    );
  });
});

// =============================================================================
// RN-WHOACTED. THE SAME QUESTION, ASKED OF THE TWO SURFACES RN-OVERSTATED RAN
// OUT OF TIME FOR: /record and the appointments page. Is this sentence true for
// the person who clicked, or only for the other one?
//
// Two of the three answers it produced are guarded below. The third is not a
// product change and cannot be guarded by a page: it is the sweeping access
// denial that four surfaces carry, which is false of exactly one person, and
// what section 17 holds is the fact the denial rests on rather than the words.
//
// Same shape as 13 and 14: each claim is held against the code that decides it,
// so a reword stays green and a withdrawal reddens. Proved both ways, with a
// partial for each and two comment-only controls, in
// make-it-work/whoacted-evidence/results-verify.json.
// =============================================================================

// -----------------------------------------------------------------------------
// 15. THE RECORD'S EMPTY STATE, AND THE ROLE book_viewing() REFUSES.
//
// /record is <Protected> with no role and DashboardNav carries "Your record" on
// both branches, so an owner reaches an empty record and reads what is there.
// All three parts of that state were written for a student. The appointments
// page had the identical defect, found by measurement and fixed, and said so in
// its own comment: half a role branch is how a slice leaves a contradiction
// behind. This holds both pages to the fact underneath rather than to a wording:
// while book_viewing() refuses a non-student, no empty state may tell an owner
// that his own booking is what fills it.
// -----------------------------------------------------------------------------
test("no empty state tells an owner to do the one thing the database refuses him", async (t) => {
  const log = unSqlCommented(await sql("011_account_log.sql"));

  await t.test("the database still refuses a non-student a booking", () => {
    assert.match(
      fn(log, "book_viewing"),
      /public\.my_role\(\)<>'student' then raise exception 'Student account required'/,
      "book_viewing() no longer refuses an owner, so an empty state may now address him as somebody who books; re-read this whole test",
    );
    // And the rows an owner DOES get, which is what his sentence has to name.
    assert.match(
      fn(log, "book_viewing"),
      /log_account_event\(p\.landlord_id,'booking_created','counterparty'/,
      "a booking is no longer logged to the owner, so his record fills from somewhere else",
    );
  });

  /** A clause telling the reader that their own booking is what fills a page.
      Loose on the verb and on the tense, so a reword stays green. */
  const youBook = (c: string) =>
    /\byou\b|\byour\b/i.test(c) &&
    /\bbook\w*\b/i.test(c) &&
    !/\ba student\b|\bstudents\b|\bthe other person\b/i.test(c);

  for (const file of ["record-page.tsx", "account-pages.tsx"])
    await t.test(`${file} branches that sentence on the role`, async () => {
      const page = uncommented(await src(file));
      const unbranched = clauses(page).filter(
        (c) =>
          youBook(c) && /\blisted here\b|\bappear here\b|\bschedule\b/i.test(c),
      );
      // The student's arm says exactly this and must stay. What this asks is
      // that the owner's arm exists at all: a page carrying the student's
      // sentence and no role branch around it is the defect.
      if (unbranched.length)
        assert.match(
          page,
          /role === "landlord"|landlord \?/,
          `${file} tells the reader their own booking fills the page and has no owner's arm`,
        );
    });

  await t.test("and the owner's arm names whose action it is", async () => {
    const page = uncommented(await src("record-page.tsx"));
    assert.ok(
      clauses(page).some(
        (c) =>
          /\ba student\b/i.test(c) &&
          /\bbook\w*\b/i.test(c) &&
          /\blisted here\b/i.test(c),
      ),
      "the record's empty state stopped telling an owner that it is a student's booking that fills it",
    );
  });
});

// -----------------------------------------------------------------------------
// 16. THE PLACEHOLDER ROW'S CLOSING CLAUSE, WHICH IS ABOUT THE READER.
//
// The row reports the OTHER person's withdrawal and then closes with a sentence
// about the reader's own profile: "they still see your name and email address".
// True of a reader who has not run the procedure, false of one who has, and the
// condition asked neither. Both people on one booking can withdraw, and the row
// is mirrored, so each of the two was told the other still sees what both of
// them had replaced.
//
// The relation: while the procedure replaces the caller's OWN name and address,
// a row shown to that caller may not tell them the other person still sees the
// real ones. If the procedure ever stops replacing them, this test should fail
// rather than the page quietly becoming true again.
// -----------------------------------------------------------------------------
test("the card does not tell a withdrawn reader that their real name is still shown", async (t) => {
  const file = unSqlCommented(await sql("013_pseudonymise.sql"));
  const at = file.indexOf(
    "create or replace function public.pseudonymise_my_account()",
  );
  assert.ok(at > 0, "pseudonymise_my_account() is gone from 013");
  const body = file.slice(at, file.indexOf("$$;", at));

  await t.test(
    "the procedure still replaces the caller's own two fields",
    () => {
      assert.match(
        body,
        /update public\.profiles/,
        "the procedure no longer replaces the profile at all; re-read this whole test",
      );
      assert.match(
        body,
        /full_name\s*=/,
        "the procedure no longer replaces the name, so the row's closing clause may go back to one arm",
      );
    },
  );

  await t.test(
    "so the clause has an arm for a reader who withdrew",
    async () => {
      const page = uncommented(await src("account-pages.tsx"));
      // By the relation and not by the words: whatever the two arms say, the
      // thing that chooses between them must be the READER's own withdrawal,
      // read off the profile, and not the other person's field on the booking.
      const at2 = page.indexOf("stillSeesYou");
      assert.ok(
        at2 > 0,
        "the closing clause is one sentence again, so a reader who withdrew is told the other person still sees their real name",
      );
      const helper = page.slice(at2, page.indexOf("function contactRows"));
      assert.match(
        helper,
        /profile\?\.withdrawn_at/,
        "the clause no longer asks whether the reader withdrew",
      );
      assert.ok(
        !/student_withdrawn_at|landlord_withdrawn_at/.test(helper),
        "the clause is keyed on the other person's withdrawal, which is the thing the row already reports",
      );
      // Both arms exist, and the one for a withdrawn reader does not promise the
      // other person sees a name.
      // Both arms, by what each of them claims and not by where the "?" falls:
      // the helper's own condition carries a "?" of its own, from the optional
      // chain, which is how the first version of this assertion split the string
      // in the wrong place and failed for a reason that had nothing to do with
      // the page.
      assert.ok(
        /placeholder/i.test(helper),
        "the arm for a reader who withdrew stopped naming the placeholder",
      );
      assert.ok(
        /\bstill see\b/i.test(helper),
        "the arm for a reader who did not withdraw stopped saying the other person sees their name",
      );
    },
  );

  await t.test("and both mirrored rows use it", async () => {
    const page = uncommented(await src("account-pages.tsx"));
    assert.equal(
      (page.match(/\$\{stillSeesYou\(profile\)\}/g) || []).length,
      2,
      "one side of the mirror was edited alone",
    );
  });
});

// -----------------------------------------------------------------------------
// 17. THE SWEEPING DENIAL, AND THE ONLY TWO KEYS IN THE REPOSITORY.
//
// Four surfaces carry a denial of the form "not anybody running RabbitNest":
// report-page.tsx, thread-page.tsx, privacy-page.tsx and record-page.tsx. It is
// true of every client and every policy and false of whoever holds the
// deployment's service key, which 012 says in its own head is in the owner's
// hand and 011 says in writing cannot honestly be denied. That is the owner's
// sentence to settle and it is in make-it-work/FOR-THE-OWNER.md, not in a
// commit, because every honest version of it is a disclosure about him.
//
// WHAT CAN BE GUARDED WITHOUT HIM is the half that is about the software rather
// than the person: today the denial is false only of a human being with a key,
// because the two service-key paths in the repository read a notice and its
// recipient's own address, and ad prices. If a third path appears, or either of
// these two starts reading the conversation, the safety note or the record, the
// denial becomes false of the product itself and every one of those four pages
// is wrong in a way no owner's decision excuses. This fails at that moment and
// names the page that has to change.
// -----------------------------------------------------------------------------
test("nothing holding the service key reads the conversation, the note or the record", async (t) => {
  const repo = async (f: string) =>
    readFile(new URL(`../${f}`, import.meta.url), "utf8");
  const SEALED = [
    "booking_messages",
    "safety_reports",
    "account_events",
    "booking_thread",
    "my_account_events",
  ];

  await t.test("there are still exactly two of them", async () => {
    const { readdir } = await import("node:fs/promises");
    const roots = ["server/src", "api", "client/src"];
    const found: string[] = [];
    for (const root of roots) {
      let names: string[] = [];
      try {
        names = await readdir(new URL(`../${root}`, import.meta.url));
      } catch {
        continue;
      }
      for (const name of names) {
        if (!/\.(ts|tsx|mjs|js)$/.test(name)) continue;
        const body = await repo(`${root}/${name}`);
        if (/SUPABASE_SERVICE_ROLE_KEY/.test(body))
          found.push(`${root}/${name}`);
      }
    }
    assert.deepEqual(
      found.sort(),
      ["api/ad-monitor.mjs", "server/src/app.ts"],
      "a new service-key path exists; four pages deny that anybody running RabbitNest can read a conversation, a safety note or a record, and this is the fact that denial rests on",
    );
  });

  // A FILE IS NOT A PATH, and the first version of this test confused the two.
  // server/src/app.ts names safety_reports twice, at the two routes that read
  // and write a person's own notes, and both of those use req.db, which is a
  // client built from the CALLER'S OWN TOKEN and governed by 012's policy. The
  // service key in that file lives in one const and leaves it by one argument.
  // So the question is not which tables the file names; it is where the key
  // goes.
  await t.test("the key leaves app.ts by exactly one door", async () => {
    const body = await repo("server/src/app.ts");
    const uses = body
      .split("\n")
      .map((l, i) => [l, i + 1] as const)
      .filter(([l]) => /\bmailDb\b/.test(l))
      .filter(([l]) => !/mailDb\?:|const mailDb|config\.mailDb/.test(l));
    assert.ok(uses.length > 0, "mailDb is gone; re-read this whole test");
    for (const [line, at] of uses)
      assert.match(
        line,
        /resolveRecipientForBooking\(mailDb/,
        `server/src/app.ts:${at} hands the service key to something other than the mail recipient lookup`,
      );
  });

  for (const file of ["server/src/mail/deliver.ts", "api/ad-monitor.mjs"])
    await t.test(`${file} touches none of the sealed tables`, async () => {
      const body = await repo(file);
      for (const table of SEALED)
        assert.ok(
          !new RegExp(`\\b${table}\\b`).test(body),
          `${file} runs under the service key and now names ${table}; /report, the thread page, /privacy and /record all deny that anybody running RabbitNest can read it`,
        );
    });

  await t.test("and the four pages still make the denial", async () => {
    // Not a pin: what is asserted is that the denial is still MADE somewhere on
    // each page, so that when the owner answers, whoever applies his answer has
    // to come through this test rather than past it.
    for (const file of [
      "report-page.tsx",
      "thread-page.tsx",
      "privacy-page.tsx",
      "record-page.tsx",
    ]) {
      const page = uncommented(await src(file));
      assert.ok(
        clauses(page).some(
          (c) =>
            /\bread\b|\bsee\b|\bchange\b|\bremove\b|\bdelete\b/i.test(c) &&
            NEGATION.test(c) &&
            /\bRabbitNest\b|\bnobody\b|\bonly you\b|\bonly the two\b/i.test(c),
        ),
        `${file} no longer tells the reader who cannot read or change what is theirs`,
      );
    }
  });
});

// -----------------------------------------------------------------------------
// 18. WHICH EVENTS REACH WHICH ROLE, AND THE GENERALISATION OF TWO ROUNDS'
// ACCIDENTS. Added by RN-BOTHROLES.
//
// Two rounds found the same half-role fault twice by accident while looking
// for something else, on /bookings and then on /record. This round enumerated
// the surfaces both roles reach, from the route table and from DashboardNav
// rather than from memory: a <Protected> with no `role` prop is a page both
// roles reach, and there are seven of them. Section 13 above already guards
// WHOSE action produces a notice. It does not guard WHICH events reach WHICH
// role, and that is where the fault was: the notices page and the privacy page
// each promised both roles four kinds of notice, and only one of the four
// reaches both of them.
//
// Asserted against the four writers, because the writers decide it:
//
//   booking_confirmed  book_viewing()           -> the landlord, only
//   booking_completed  complete_booking()       -> the student, only
//   listing_retired    notify_listing_retired() -> the student, only
//   booking_cancelled  cancel_booking()         -> whichever did not click
//
// NOT A COPY PIN. Nothing below asserts a sentence. It asserts that the four
// addresses in the migrations are unchanged, and that no sentence on either
// surface offers a role an event its address excludes. A reword that keeps the
// division stays green; moving one event to the wrong arm reddens.
// -----------------------------------------------------------------------------
test("neither page offers a role a notice the database cannot address to it", async (t) => {
  const log = unSqlCommented(await sql("011_account_log.sql"));
  const six = unSqlCommented(await sql("006_notifications.sql"));

  await t.test("the four addresses are still what they were", () => {
    assert.match(
      fn(log, "book_viewing"),
      /add_notice\(p\.landlord_id,/,
      "a booking no longer goes to the landlord alone, so the owner's arm below may be wrong",
    );
    assert.match(
      fn(log, "complete_booking"),
      /add_notice\(b\.student_id,/,
      "a completion no longer goes to the student alone",
    );
    assert.match(
      fn(log, "complete_booking"),
      /Only the landlord can complete an ended viewing/,
      "somebody other than the landlord can now complete a viewing, so he could receive a completion notice",
    );
    assert.match(
      log,
      /select b\.student_id, auth\.uid\(\), b\.id, new\.id, 'listing_retired'/,
      "a retirement notice no longer goes to the student alone",
    );
    assert.match(
      fn(six, "cancel_booking"),
      /other := case when auth\.uid\(\)=b\.student_id then p\.landlord_id else b\.student_id end;|if auth\.uid\(\)=b\.student_id then/,
      "a cancellation no longer goes to whichever of the two did not click",
    );
  });

  await t.test(
    "the notices page gives each role only its own three",
    async () => {
      const page = uncommented(await src("notices-page.tsx"));
      // Found by the arm's own fact and not by its wording: the owner's arm is
      // the one naming a booking at his listings, the student's the one naming
      // the owner acting. Both appear twice, in the subtitle and in the empty
      // state, and a page that lost one of the four has lost a branch.
      const owner = page
        .split("\n")
        .filter((l) => /books a viewing at one of your listings/.test(l));
      const student = page
        .split("\n")
        .filter((l) => /the owner (?:cancels|takes|marks)/.test(l));
      assert.equal(owner.length, 2, "the owner's arm is not on both sentences");
      assert.equal(
        student.length,
        2,
        "the student's arm is not on both sentences",
      );
      for (const arm of owner)
        assert.equal(
          /completed|off the site|due to visit/.test(arm),
          false,
          `the owner is offered an event addressed to the student: ${arm.trim()}`,
        );
      for (const arm of student)
        assert.equal(
          /\bbooks\b/.test(arm),
          false,
          `the student is offered a booking notice she is never sent: ${arm.trim()}`,
        );
    },
  );

  await t.test(
    "and the privacy page, which cannot branch, says both",
    async () => {
      // This page has no useAuth and is read signed out, so the division has to
      // be stated rather than selected. Both halves must be present: a page that
      // names one role's events and not the other's is back where it started,
      // with one of them reading a list that is not theirs.
      const section = block(
        uncommented(await src("privacy-page.tsx")),
        "<h2>Notices are kept, and carry no contact details</h2>",
        "<Kept",
      );
      const said = text(section);
      assert.match(
        said,
        /A student is told when the owner/,
        "the privacy page stopped saying which events reach a student",
      );
      assert.match(
        said,
        /An owner is told when a student books/,
        "the privacy page stopped saying which events reach an owner",
      );
      // And the flattened list must not come back beside them.
      assert.equal(
        /the other person books, cancels or completes/.test(said),
        false,
        "the privacy page has gone back to one list of four events for both roles",
      );
    },
  );
});

// -----------------------------------------------------------------------------
// 19. THE OWNER'S OWN DETAILS, WHICH THE CARD NEVER MENTIONED. Added by
// RN-BOTHROLES, and it is RN-WHOACTED's first declined residue.
//
// contactRows() had a "Your details" arm for a student and none for an owner,
// so on a cancelled viewing she was told what had happened to her name and
// email and he was told only what had happened to hers. The asymmetry was in
// the page and not in the product: 019's my_appointments() derives
// landlord_contact_withdrawn_reason from the same CASE as the student's, sends
// both to both readers, and 008's contact_open() withdraws the two names
// together.
//
// Guarded by the relation and not by the sentence: whatever the two arms say,
// there must be one for each role, and the field each reads must be its own.
// -----------------------------------------------------------------------------
test("the appointment card tells both roles what happened to their own details", async (t) => {
  await t.test("both arms exist and read their own role's field", async () => {
    const page = uncommented(await src("account-pages.tsx"));
    const rows = block(
      page,
      "function contactRows(",
      "export function Bookings",
    );
    const yours = rows.split("\n").filter((l) => /"Your details"/.test(l));
    assert.equal(
      yours.length,
      4,
      "a 'Your details' arm has been added or lost: there are two states, cancelled and elapsed, for each of the two roles",
    );
    /* REPAIRED BEFORE IT SHIPPED, BY PROBE PW2, and the fault is the one
       RN-WHOACTED's section 17 made in another form. The first version asked
       the WHOLE FUNCTION whether `role === "landlord"` appeared before
       `a.landlord_contact_withdrawn_reason`, and it does, because the
       student's view of the OWNER'S details reads that same field 40 lines
       up. So the owner's own arm could be re-keyed on the student's field and
       the assertion still matched, across two arms that have nothing to do
       with each other. PW2 put exactly that defect in and went green.

       The claim is about which field ONE ARM reads, so one arm is what is
       read. Each own-details arm is the LAST block for its role, because the
       counterparty arms come first in both cases, and each is asserted to
       read its own reason and not the other's. */
    const ownArm = (role: string) => {
      const at = rows.lastIndexOf(`if (profile?.role === "${role}") {`);
      assert.ok(
        at > 0,
        `the ${role}'s own-details arm is gone from contactRows()`,
      );
      const end = rows.indexOf("\n  }", at);
      return rows.slice(at, end > at ? end : undefined);
    };
    for (const [role, mine, theirs] of [
      ["landlord", "landlord", "student"],
      ["student", "student", "landlord"],
    ] as const) {
      const arm = ownArm(role);
      assert.equal(
        arm.split("\n").filter((l) => /"Your details"/.test(l)).length,
        2,
        `the ${role}'s own-details arm no longer covers both a cancellation and an elapsed window`,
      );
      assert.ok(
        arm.includes(
          `a.${mine}_contact_withdrawn_reason === "retention_elapsed"`,
        ),
        `the ${role}'s own-details arm no longer reads their own withdrawal reason`,
      );
      assert.equal(
        arm.includes(`a.${theirs}_contact_withdrawn_reason`),
        false,
        `the ${role}'s own-details arm is keyed on the other party's withdrawal reason, which is a different fact about a different person`,
      );
    }
  });

  await t.test("the database still sends an owner his own answer", async () => {
    const nineteen = unSqlCommented(await sql("019_withdrawn_public.sql"));
    assert.match(
      nineteen,
      /'landlord_contact_withdrawn_reason',case when b\.status='cancelled' then 'cancelled'/,
      "my_appointments() no longer tells an owner why his own details stopped being shown, so the arm above has nothing to read",
    );
  });

  await t.test(
    "and /report no longer names the owner to the owner",
    async () => {
      // The third half-role branch this round found. /report is <Protected> with
      // no role and is linked from every appointment card and from the thread
      // page, both unbranched, so an owner arrives here. The assertion is that
      // the page chooses by role, not that it chooses any particular noun.
      const page = uncommented(await src("report-page.tsx"));
      assert.match(
        page,
        /role === "landlord"[\s\S]{0,200}student[^\n]*name and email/,
        "the report page has gone back to telling an owner that RabbitNest stops showing him the owner's name and email, which is his own",
      );
    },
  );
});

// -----------------------------------------------------------------------------
// 20. WHAT A RECORD CAN HOLD, AGAINST WHAT ITS EMPTY STATE PROMISES. Added by
// RN-RESIDUES for the residue RN-BOTHROLES named: /record's intro was widened
// to all six kinds last round and its EMPTY STATE, a different sentence on the
// same page, still named four on the owner's arm and three on the student's.
//
// Held against the writers rather than against the wording. Every one of the
// six kinds is written to BOTH roles: book_viewing() logs the student as
// 'subject' and the landlord as 'counterparty', cancel_booking() logs both and
// then logs contact_withdrawn for both, complete_booking() logs the landlord as
// 'subject' and the student as 'counterparty', the properties trigger logs the
// retirement to new.landlord_id and to every student with a live booking, and
// 013 logs the pseudonymisation to whoever ran it, which either role may do. So
// neither arm may be short, and an arm being short is exactly the fault that
// has now been found on this page three rounds running.
//
// THE LIMIT, STATED: each kind is located in the arm by its own subject word
// (book, cancel, complet, off RabbitNest, contact details, placeholder) and not
// by a relation, because an enumeration in prose has nothing else to be keyed
// on. A reword that keeps the kind named stays green; a reword that renames the
// kind itself reddens, which is the cost of guarding a list at all and is
// cheaper than the list going short again.
// -----------------------------------------------------------------------------
test("the record's empty state names every kind that record can hold", async (t) => {
  const log = unSqlCommented(await sql("011_account_log.sql"));
  const thirteen = unSqlCommented(await sql("013_pseudonymise.sql"));

  await t.test("the log still writes all six kinds to both roles", () => {
    for (const [what, re] of [
      [
        "a booking, to the owner",
        /log_account_event\(p\.landlord_id,'booking_created','counterparty'/,
      ],
      [
        "a booking, to the student",
        /log_account_event\(auth\.uid\(\),'booking_created','subject'/,
      ],
      [
        "a cancellation, to both",
        /log_account_event\(other,'booking_cancelled','counterparty'/,
      ],
      [
        "contact withdrawal, to both",
        /log_account_event\(p\.landlord_id,'contact_withdrawn','rabbitnest'/,
      ],
      [
        "a completion, to the student",
        /log_account_event\(b\.student_id,'booking_completed','counterparty'/,
      ],
      [
        "a completion, to the owner",
        /log_account_event\(auth\.uid\(\),'booking_completed','subject'/,
      ],
      [
        "a retirement, to the owner",
        /log_account_event\(new\.landlord_id,'listing_retired'/,
      ],
      [
        "a retirement, to the student",
        /log_account_event\(b\.student_id,'listing_retired','counterparty'/,
      ],
    ] as [string, RegExp][])
      assert.match(
        log,
        re,
        `the log no longer records ${what}; re-read this whole test`,
      );
    assert.match(
      thirteen,
      /log_account_event\([^)]*'account_pseudonymised'/,
      "013 no longer records a withdrawal in the record, so the arms may stop naming it; re-read this whole test",
    );
  });

  await t.test("and both arms of the empty state name all six", async () => {
    const page = uncommented(await src("record-page.tsx"));
    const at = page.indexOf('title="Nothing has happened yet."');
    assert.ok(at > 0, "the record's empty state moved or was renamed");
    const empty = page.slice(at, page.indexOf("</Empty>", at));
    const arms = empty.match(/"[^"]{80,}"/g) ?? [];
    assert.equal(
      arms.length,
      2,
      "the record's empty state no longer has one arm per role, so one role is reading the other's sentence",
    );
    for (const arm of arms)
      for (const [kind, re] of [
        ["a booking", /\bbook\w*\b/i],
        ["a cancellation", /\bcancel\w*\b/i],
        ["a completion", /\bcomplet\w*\b/i],
        ["a home coming off RabbitNest", /\boff RabbitNest\b/i],
        ["contact details stopping", /\bcontact details\b/i],
        ["a withdrawal", /\bplaceholder/i],
      ] as [string, RegExp][])
        assert.match(
          arm,
          re,
          `an arm of the record's empty state stopped naming ${kind}, which the log writes to both roles`,
        );
  });
});
