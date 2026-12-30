// =============================================================================
// Round What withdrawal actually does, field by field, against what
// the product says it does, measured on the running local stack with one
// fictional owner and one fictional student, and then the two places where the
// words were missing rather than wrong.
//
// THE PREMISE THIS ROUND WAS HANDED WAS MOSTLY WRONG and the measurement is in
// ROUND-LEAVING.md. The product never calls withdrawal deletion, it says in
// two places that the same email and password still sign in, and /privacy
// already says listings and their addresses stay. What it did not say, at the
// moment a person decides, was anything about listings; and what it said
// afterwards, on both parties' appointment cards, was that an address which can
// never be delivered to is the other person's contact, "Shown here until" a
// date.
//
// EDITED ONCE SINCE, by an earlier change, and the count is now eighteen.
// "both of 012's two values are required, not either" was replaced by "the
// condition is the fact, not the fingerprint of it" and one block was added
// beside it. The reason is written out above that block. No other assertion of
// the seventeen was touched, and the wording they pin did not move.
//
// These assertions read the source, as disclose-consequences.test.ts and
// confirm-steps.test.ts do, because this repository has no DOM harness. Where a
// fact is about ORDER or about ABSENCE the assertion asks that instead of
// asking whether a substring is present.
//
// WHICH OF THESE FAIL AT b98db7c, checked by stashing client/src and
// re-running rather than asserted. SEVEN fail: the two disclosures on the
// decision page, their order against the button, both sides of the card, the
// field the new row is not keyed on, the conjunction, and the row's place
// after the identity sentence. SEVEN PASS AT THE BASE and are guards, three of
// them inside blocks whose other assertions are not:
//   * "the count in the sentence matches the list" passed, because at b98db7c
//     the panel said four things and listed four. It is a consistency check
//     between a number a person reads and the list under it, and it would have
//     caught this round shipping "six" over five items. An earlier draft of
//     this header claimed every assertion failed at the base; it did not, and
//     the claim is corrected here rather than left standing.
//   * "the client's placeholder agrees with 012's" passed, because it reads
//     only the migration, which this round did not touch. It is here so that
//     the client's check cannot quietly become dead code.
//     an earlier change: that second sentence is now out of date and is left
//     standing rather than quietly corrected, because the stale claim is the
//     record of why the block is here. The client no longer checks 012's
//     placeholder at all; it reads withdrawn_at, which 018 returns. These
//     assertions read 012 alone and still pass, and what they now pin is that
//     012 still writes the placeholder the card's sentence describes. The
//     dead-code guard moved to "and the field it reads is one the database
//     sends", which reads 018.
//   * "no removal word of the contact details, still" passed, and is the rule
//     this round was most able to break while writing about leaving.
//   * the four in the last block pin settled wording this round did not touch.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after } from "node:test";
import { closeDom } from "./dom-harness";
import { renderPage, visibleText } from "./rendered-text";

/* The render harness opens one jsdom document lazily, the first time a page in
   this file is rendered, and the process cannot exit while it is open. */
after(() => closeDom());

const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");
const sql = (f: string) =>
  readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const uncommented = (s: string) =>
  s
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l))
    .join("\n");
const flat = (s: string) => s.replace(/\s+/g, " ");

test("the page where a person decides says what withdrawal keeps", async (t) => {
  const page = uncommented(await src("account-pages.tsx"));
  const panel = page.slice(
    page.indexOf('aria-labelledby="withdraw-title"'),
    page.indexOf("Replace my name and email"),
  );
  const text = flat(panel);

  await t.test("the count in the sentence matches the list", () => {
    assert.ok(panel.length > 0, "the withdrawal panel moved");
    const promised = text.match(
      /Before you do it, (\w+) things that are true afterwards/,
    );
    assert.ok(promised, "the panel no longer promises a list");
    const words: Record<string, number> = {
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
    };
    const list = panel.slice(panel.indexOf("<ul>"), panel.indexOf("</ul>"));
    const items = (list.match(/<li>/g) || []).length;
    // an earlier change lesson, applied: the number a person reads is a claim
    // about the list under it, so it is checked against the list and not
    // against a remembered value.
    assert.equal(
      words[promised[1]],
      items,
      `the panel promises ${promised[1]} things and lists ${items}`,
    );
  });

  await t.test("it says the listings stay, and stay bookable", () => {
    // 012 part D keeps public.properties untouched on purpose and says so in
    // the migration; /privacy says it to a reader. The page where the button
    // is did not, so an owner learnt it only from the summary printed AFTER he
    // pressed it, which is the one moment it is no use to him.
    assert.match(text, /every one of them stays on RabbitNest/);
    assert.match(text, /a student can still book a viewing at one/);
    assert.match(text, /not taking your homes off the site/);
  });

  await t.test("it says the placeholder address cannot be written to", () => {
    assert.match(text, /nothing sent to a placeholder can arrive/);
    // And that the product's own messages are what is left, which is the thing
    // that makes the rest survivable and was measured rather than assumed.
    assert.match(
      text,
      /the messages on it are the only way they can reach you/,
    );
  });

  await t.test("the list is read before the button, not after it", () => {
    // disclose-consequences.test.ts documents the trap this repeats the guard
    // for: indexOf returns -1 when a string is absent, and -1 is less than
    // every real index, so an order assertion passes loudest when the thing it
    // orders is not there at all. Both ends are asserted present first.
    const listing = page.indexOf("every one of them stays on RabbitNest");
    const button = page.indexOf("Yes, replace them");
    assert.notEqual(listing, -1, "the listings disclosure is not on the page");
    assert.notEqual(button, -1, "the confirm button moved");
    assert.ok(listing < button, "the disclosure is below the button");
  });
});

test("neither party is handed a placeholder as a live contact", async (t) => {
  const page = uncommented(await src("account-pages.tsx"));
  const rows = page.slice(
    page.indexOf("function contactRows"),
    page.indexOf("export function Bookings"),
  );

  await t.test("the owner's card says it, and the student's card too", () => {
    assert.ok(rows.length > 0, "contactRows moved");
    assert.match(rows, /The owner\u2019s email address/);
    assert.match(rows, /The student\u2019s email address/);
    assert.equal(
      (rows.match(/That address is a placeholder, not a mailbox/g) || [])
        .length,
      2,
      "the two sides are not told the same thing",
    );
  });

  await t.test("it is not keyed on the field that is false here", () => {
    // MEASURED: after the procedure ran, my_appointments() still answered
    // landlord_contact_withdrawn false and landlord_contact_until a date a
    // month away, because 008's window is about a viewing's clock and has
    // nothing to do with an account leaving. A row keyed on either would never
    // appear. The guard is that the new row's condition reads neither.
    // This started as rows.slice(rows.indexOf(...)), which returns the LAST
    // CHARACTER when the needle is absent, so it asserted '\n' === '' and
    // failed for the right reason by luck. The question is whether the helper
    // is outside contactRows, so that is what is asked.
    assert.equal(
      rows.includes("const placeholderContact"),
      false,
      "the helper is inside contactRows",
    );
    const cond = page.slice(
      page.indexOf("const placeholderContact"),
      page.indexOf("function contactRows"),
    );
    assert.ok(cond.length > 0, "the helper moved below its caller");
    assert.ok(!cond.includes("contact_withdrawn"), "keyed on the 008 field");
    assert.ok(!cond.includes("contact_until"), "keyed on the 008 clock");
    assert.ok(!cond.includes("Date.now"), "the helper is reading the clock");
  });

  // REWRITTEN BY an earlier change, and it is the only assertion of this
  // file's seventeen that was edited. What stood here asserted that the
  // condition required BOTH of 012's values rather than either: it matched
  // /@withdrawn\.invalid/ and /"Withdrawn account"/ against the helper and
  // refused a `||`. an earlier change wrote it knowing the conjunction was only the
  // least bad fingerprint available, said so in the test's own comment, and
  // proposed the fact instead. 018 exposes withdrawn_at through
  // my_appointments(), the helper now reads it, and the two string literals
  // this block required are gone from the client on purpose, so the old
  // assertion could not pass and could not be made to pass without putting the
  // smell back. It is replaced by the claim it was standing in for rather than
  // deleted, and the row's wording, which is what the other sixteen pin, is
  // byte for byte what an earlier change shipped.
  await t.test("the condition is the fact, not the fingerprint of it", () => {
    const cond = page.slice(
      page.indexOf("const placeholderContact"),
      page.indexOf("function contactRows"),
    );
    assert.ok(cond.length > 0, "the helper moved below its caller");
    assert.match(cond, /withdrawnAt/, "the helper no longer reads the fact");
    // The fingerprint must not come back beside it. Both were wrong in a
    // measurable direction: 001 grants update(full_name) to authenticated, so
    // a person who withdraws and then types a new name keeps an undeliverable
    // address and would lose the row that says so, and a person who types
    // "Withdrawn account" into their own profile would gain the row without
    // having withdrawn anything.
    assert.equal(cond.includes("@withdrawn.invalid"), false, "name-matching");
    assert.equal(cond.includes('"Withdrawn account"'), false, "name-matching");
    // And both call sites pass the field rather than the two old values, so
    // the helper cannot be sound while its callers are not.
    assert.match(rows, /placeholderContact\(a\.student_withdrawn_at\)/);
    assert.match(rows, /placeholderContact\(a\.landlord_withdrawn_at\)/);
  });

  await t.test("and the field it reads is one the database sends", async () => {
    // The helper would be dead code against a server that never returns the
    // field, which is what the assertion below this one used to guard for the
    // old check against 012's placeholder. Both keys, because the card's two
    // sides are a mirror and a missing half would silently disclose nothing on
    // one of them.
    const m = await sql("019_withdrawn_public.sql");
    assert.match(m, /'student_withdrawn_at',case when b\.student_id=auth\.uid/);
    assert.match(
      m,
      /'landlord_withdrawn_at',case when p\.landlord_id=auth\.uid/,
    );
    // 019 is NOT the listing-retirement change ROUND-LEAVING proposed under
    // the same number.
    //
    // THE REPAIR. This used to assert that the migration SAYS SO, by matching
    // the sentence "THIS IS NOT THE LISTING-RETIREMENT CHANGE" in its own
    // first paragraph. That pinned a comment: a person who actually added
    // listing retirement to 019 and deleted the paragraph that denies it would
    // turn this red for the deletion and not for the retirement, and one who
    // added the retirement and LEFT the paragraph would stay green while the
    // file now contradicts itself. Unlike 009 and 015 there is no digest
    // behind it either: tests/migration-digests.json stops at 018.
    //
    // So the subject is now the migration's STATEMENTS, with its prose
    // stripped. 019 may read public.properties; it may not write to it, and it
    // may not set a listing's status anywhere. That is the fact the sentence
    // was standing in for.
    const statements = m
      .split("\n")
      .map((line) => line.replace(/--.*$/, ""))
      .join("\n");
    for (const write of [
      /\bupdate\s+(?:public\.)?properties\b/i,
      /\bdelete\s+from\s+(?:public\.)?properties\b/i,
      /\binsert\s+into\s+(?:public\.)?properties\b/i,
      /\balter\s+table\s+(?:public\.)?properties\b/i,
      /\bset\s+status\s*=/i,
    ])
      assert.equal(
        write.test(statements),
        false,
        `019 now writes to a listing: ${write}`,
      );
    // And it still reads them, so the assertion above is not passing because
    // the migration stopped mentioning listings at all.
    assert.match(statements, /from public\.properties/);
  });

  await t.test("the client's placeholder agrees with 012's", async () => {
    // The check would be dead code against a database that built the
    // placeholder some other way, and nothing in the client can see the
    // function that writes it.
    const m = await sql("013_pseudonymise.sql");
    // The first "update public.profiles" in 012 is inside a -- comment forty
    // lines ABOVE the assignment, so slicing between the two gave the empty
    // string and the match failed on a correct migration. Measured, not
    // reasoned: the statement is sliced forward from the assignment.
    const at = m.indexOf("tag := ");
    assert.notEqual(at, -1, "012 no longer builds the placeholder here");
    const fn = m.slice(at, at + 200);
    assert.match(fn, /@withdrawn\.invalid/);
    assert.match(fn, /left\(replace\(me::text/);
    assert.match(m, /full_name = 'Withdrawn account'/);
  });

  await t.test("it comes after the identity sentence, not before it", () => {
    const identity = rows.indexOf(
      "RabbitNest has not checked that this is who they say they are.",
    );
    const placeholder = rows.indexOf("The owner\u2019s email address");
    assert.notEqual(identity, -1, "the identity sentence left contactRows");
    assert.notEqual(placeholder, -1, "the new row is not in contactRows");
    assert.ok(
      identity < placeholder,
      "the new row displaced the identity sentence",
    );
  });

  await t.test("no removal word of the contact details, still", () => {
    // The rule this round existed to respect, re-pinned over text this round
    // added: pseudonymising is not deleting and the card must not borrow the
    // stronger word for it either way round.
    for (const word of ["overwrit", "deleted", "erased", "replaced", "wiped"])
      assert.equal(rows.toLowerCase().includes(word), false, word);
  });
});

test("what this round must not have touched", async (t) => {
  // These four pass at b98db7c and are here so that a later reader can see
  // which settled things were re-read rather than assumed.
  const account = await src("account-pages.tsx");
  const publicp = await src("public-pages.tsx");
  const identity =
    "RabbitNest has not checked that this is who they say they are.";

  await t.test(
    "the identity sentence is on both surfaces, byte for byte",
    () => {
      assert.equal((account.match(new RegExp(identity, "g")) || []).length, 2);
      assert.equal((publicp.match(new RegExp(identity, "g")) || []).length, 1);
    },
  );

  await t.test("the page still says the same credentials still work", () => {
    // The brief for this round doubted that coming back was said anywhere. It
    // is said here and again on /privacy, and this pins the first one.
    assert.match(
      flat(uncommented(account)),
      /You can still sign in, with the same email address and the same password/,
    );
  });

  await t.test("/privacy still says the listings stay", async () => {
    // THE REPAIR. This matched the sentence in privacy-page.tsx after
    // stripping comment lines and flattening whitespace, which is three
    // workarounds for reading a file that is not what anybody reads. Rendered
    // instead: an owner who opens /privacy is told this, or the test is red.
    const view = await renderPage("privacy-page.tsx", "Privacy");
    try {
      assert.ok(
        visibleText(view).includes(
          "your listings, with their addresses. Taking your name back is not taking your homes off the site",
        ),
        "the rendered privacy page no longer says the listings stay",
      );
    } finally {
      view.cleanup();
    }
  });

  await t.test("no em dash reached the page", () => {
    assert.equal(account.includes("\u2014"), false);
  });
});
