// =============================================================================
// Round The appointment card's hierarchy, and the sentences in it.
//
// What was measured in a real browser at 375px, signed in as a fictional
// student and a fictional owner against a local Supabase with 008, 009 and 010
// applied, before any of this was written:
//
//   The cancelled card was 7 blocks and 355px tall, and its last three
//   paragraphs carried three different kinds of fact in identical type. They
//   were identical to the times and the address as well, because
//   `.appointment-card p` paints every paragraph var(--muted) and outranks
//   `.muted`: rgb(73,91,106), 12px, weight 400, all of them. The one sentence
//   a person opens the page to read, what happened to this appointment, was
//   last and in the same voice as the retention bookkeeping above it.
//
// The risk in fixing that is not layout, it is wording: three sentences
// rewritten as labelled rows is exactly where a promise gets quietly widened.
// So the assertions below are about truth, not about markup. Each sentence was
// re-checked against the migration that governs it, and these tests pin the
// result so a later round cannot soften it by accident.
//
// Source-reading, like confirm-steps.test.ts and the privacy test in
// account-log.test.ts, because this repository has no DOM test harness. The
// pixel numbers live in make-it-work/ROUND-COPY.md with the screenshots.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");
const sql = (f: string) =>
  readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
/** Block comments out, then line comments. The round before this one filtered
    by line prefix alone, which leaves the body of a multi-line JSX comment in
    the text: this test caught its own assertion passing on a comment. */
const uncommented = (s: string) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");

/** The sentence three rounds agreed is load-bearing. Not a variable in the
    product, deliberately: it is written out in each place so that each place
    can be read on its own, and this test is what keeps them the same. */
const NOT_CHECKED =
  "RabbitNest has not checked that this is who they say they are";

test("the card says what happened first, and says it only when it is true", async (t) => {
  const page = uncommented(await src("account-pages.tsx"));

  /* CHANGED BY ROUND an earlier change, deliberately and not by accident. This
     assertion used to pin `tag ${a.status}` and `{a.status}`, which is the
     exact defect that round was sent to fix: the pill printed the column. The
     shape being asserted is unchanged, that the sentence sits beside the pill
     in the same paragraph; only the source of the pill's word moved from the
     row to pillState(), which reads the row and the clock. tests/
     card-truth.test.ts asserts what pillState() may say. */
  await t.test("the cancellation sentence sits beside the status pill", () => {
    assert.match(
      page,
      // Whitespace-tolerant for the reason card-truth.test.ts gives at the same
      // assertion. The shape pinned is unchanged: the pill, then the sentence,
      // in that order and in the same paragraph.
      /<span\s+className=\{`tag \$\{pillState\(a\)\}`\}>\s*\{pillState\(a\)\}\s*<\/span>\s*\{" "\}\s*\{whatHappened\(a, profile\)\}/,
    );
  });

  await t.test("nothing is invented for a booking nobody cancelled", () => {
    // an earlier change added one state above this guard, an ended-and-unrecorded
    // viewing, and the guard itself is untouched: a standing booking still
    // gets no sentence.
    assert.match(
      page,
      /function whatHappened[\s\S]*?if \(a\.status !== "cancelled" \|\| !a\.cancelled_by\) return "";/,
    );
  });

  await t.test("it still names who did it, all three ways", () => {
    for (const who of [
      "You called this viewing off",
      "The student called this viewing off",
      "The owner called this viewing off",
    ])
      assert.ok(page.includes(who), who);
  });
});

test("every sentence about the details is true of 008, 009 and 010", async (t) => {
  const page = uncommented(await src("account-pages.tsx"));
  const m009 = await sql("010_landlord_identity.sql");

  await t.test("the window is 30 days, as the function writes it", () => {
    assert.ok(m009.includes("interval '30 days'"));
    // Every claim the card makes about a length of time says 30 days and says
    // it is counted from the end of the viewing, which is s.end_time in 009.
    const spans = page.match(/\d+ days?[^"]*?/g) ?? [];
    assert.ok(spans.length > 0);
    for (const s of spans) assert.match(s, /^30 days/);
    assert.ok(m009.includes("s.end_time+interval '30 days'"));
  });

  await t.test(
    "withdrawal is described as RabbitNest ceasing to show, never as deletion",
    () => {
      // 009 returns null for a name it will not show. It deletes nothing: the
      // row in profiles is untouched. A sentence promising erasure would be a
      // promise the database does not keep.
      for (const word of [
        "deleted",
        "erased",
        "destroyed",
        "wiped",
        "removed from our records",
        "forgotten",
      ])
        assert.ok(!page.toLowerCase().includes(word), word);
    },
  );

  await t.test(
    "a cancellation withdraws both sides, and the card says both",
    () => {
      assert.ok(page.includes("Withdrawn when this viewing was cancelled."));
      assert.ok(page.includes("No longer shown to the owner of this listing."));
      // 009: both names go null when b.status='cancelled', for the other party.
      assert.match(
        m009,
        /'student_name',case when b\.student_id=auth\.uid\(\) or \(b\.status<>'cancelled'/,
      );
      assert.match(
        m009,
        /'landlord_name',case when p\.landlord_id=auth\.uid\(\) or \(b\.status<>'cancelled'/,
      );
    },
  );

  await t.test(
    "the owner rows are keyed on 009 being present, not on its value",
    () => {
      // A server that has not run 009 sends no landlord fields at all and must
      // not be made to look like one that withdrew them.
      assert.match(page, /"landlord_contact_withdrawn" in a/);
    },
  );
});

test("the sentence that says nobody is verified is carried, not softened", async (t) => {
  const appointments = await src("account-pages.tsx");
  const listing = await src("public-pages.tsx");

  await t.test("both pages carry it word for word", () => {
    assert.ok(appointments.includes(NOT_CHECKED), "appointments page");
    assert.ok(listing.includes(NOT_CHECKED), "listing page");
  });

  await t.test(
    "it is a row of its own on the card, not a clause at the end",
    () => {
      assert.match(
        uncommented(appointments),
        new RegExp(`"Who the owner is",\\s*"${NOT_CHECKED}\\.",`),
      );
    },
  );

  await t.test(
    "/privacy's claim under 009 is the one these two keep",
    async () => {
      const privacy = await src("privacy-page.tsx");
      assert.match(privacy, /Kept file="010_landlord_identity\.sql"/);
      assert.ok(
        privacy.includes(
          "The listing page and the appointments page say the same thing",
        ),
      );
    },
  );
});

test("the quiet tier is a tier, and it costs the art direction nothing", async (t) => {
  const css = await src("styles.css");
  const block = css.slice(
    css.indexOf(".appointment-details {"),
    css.indexOf(".record-intro-link {"),
  );

  await t.test("the card now has somewhere quieter than its paragraphs", () => {
    // Before this round `.muted` was a no-op inside the card.
    assert.match(css, /\.appointment-card p \{[^}]*color: var\(--muted\)/);
    assert.match(
      block,
      /\.appointment-details dd \{[^}]*color: var\(--muted\)/,
    );
  });

  await t.test("no new colour, no literal, no font, no palette", () => {
    assert.ok(block.length > 0);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(block), "a literal colour appeared");
    assert.ok(
      !/rgb|hsl|font-family|font-weight/.test(block),
      "a new face or colour space appeared",
    );
    for (const m of block.match(/var\(--[a-z-]+\)/g) ?? [])
      assert.ok(css.includes(m), m);
  });
});

test("an empty actions box is not drawn", async () => {
  const page = uncommented(await src("account-pages.tsx"));
  // On a phone .appointment-actions carries a border-top, so a past or
  // cancelled card drew a hairline under an empty box.
  assert.match(
    page,
    /\{\(canCancel\(a\) \|\| canComplete\(a, profile\)\) && \(\s*<div className="appointment-actions">/,
  );
});

test("the heading above the owner block names what is under it", async (t) => {
  const listing = await src("public-pages.tsx");

  await t.test('"Owner ratings" is gone from the rendered page', () => {
    assert.ok(!uncommented(listing).includes("Owner ratings"));
  });

  await t.test("the section is still labelled by its own heading", () => {
    assert.match(listing, /aria-labelledby="owner-ratings-title"/);
    assert.match(
      listing,
      /<h3 id="owner-ratings-title">\s*What RabbitNest knows about this owner\s*<\/h3>/,
    );
  });

  await t.test("and the three rows under it are still the three facts", () => {
    for (const row of ["Listed by", "On RabbitNest since", "Homes listed now"])
      assert.ok(listing.includes(row), row);
    assert.ok(!listing.includes("owner-stars"), "no star row was invented");
  });
});

test("the /privacy link on /record is not the tail of a sentence", async () => {
  const page = uncommented(await src("record-page.tsx"));
  const css = await src("styles.css");
  assert.ok(!page.includes('no email addresses.{" "}'));
  assert.match(
    page,
    /<p className="record-intro-link">\s*<Link className="text-link" to="\/privacy">/,
  );
  assert.match(css, /\.record-intro-link \{\s*margin-top: 13px;\s*\}/);
});
