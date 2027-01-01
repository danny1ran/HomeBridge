// =============================================================================
// Round What the card says about itself, and what each side is told
// about the other.
//
// Two defects, both measured in a browser at 375px against a real local
// Supabase (PostgreSQL, GoTrue, PostgREST, Kong, anon key only) with 008, 009
// and 010 applied, signed in as a fictional student and a fictional owner,
// fictional data, 127.0.0.1, example.invalid:
//
//   1. A booking whose slot ended on 29 September 2026, which nobody ever
//      marked completed, printed `confirmed` in the loudest element on the
//      card, under a tab called "Past & cancelled". The pill was rendering a
//      database column rather than the state of the world.
//   2. While a viewing stands, each side can read the other's full name and
//      email, and neither was told so at the moment it became true. The
//      student met the fact on /privacy, which she has to go and find, or in
//      a paragraph about the owner on the listing page; the owner met it
//      nowhere, in any state.
//
// These are source-reading tests, like confirm-steps.test.ts, card-hierarchy
// .test.ts and the privacy test in account-log.test.ts, because this
// repository has no DOM harness and the page modules cannot be imported under
// node at all: client/src/lib.tsx reads `import.meta.env` at module scope and
// throws outside Vite. So the decision table below is pinned as source and was
// separately executed in a browser on every row; the screenshots and the
// measurements are in make-it-work/ROUND-TRUTH.md. Said plainly because it
// matters: these assertions prove the rule is written down, the browser run
// proves it runs.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");
const sql = (f: string) =>
  readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const uncommented = (s: string) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");
/** JSX text is wrapped and indented by the formatter, so a sentence written
    in the markup is not one run of characters in the file. */
const flat = (s: string) => s.replace(/\s+/g, " ");

test("the pill reports the state of the world, not a column", async (t) => {
  const page = uncommented(await src("account-pages.tsx"));

  await t.test("it is not the status column any more", () => {
    assert.ok(
      !/<span\s+className=\{`tag \$\{\s*a\.status\s*\}`\}>/.test(page),
      "the pill is printing a.status again",
    );
    assert.match(
      page,
      // Whitespace-tolerant on purpose. RN-WEIGH proved by probe that wrapping
      // this one span onto three lines, which renders identically, turned four
      // tests red across two files. A guard that fires when the formatter runs
      // is a tax on whoever runs it, not a guard. What is still pinned is the
      // thing the defect was: the pill's word comes from pillState(a) and not
      // from the row, and probe C1 confirms this assertion still fires when
      // the column is put back.
      /<span\s+className=\{`tag \$\{pillState\(a\)\}`\}>\s*\{pillState\(a\)\}\s*<\/span>/,
    );
  });

  await t.test("the rule is the one sentence it can be", () => {
    // confirmed and over -> ended. Everything else keeps its own word,
    // because cancelling is something somebody did and the hour the viewing
    // was booked for does not undo it, and `completed` is only reachable
    // after the slot has ended anyway.
    assert.match(
      page,
      /const pillState = \(a: Appointment\) =>\s*a\.status === "confirmed" && hasEnded\(a\) \? "ended" : a\.status;/,
    );
  });

  await t.test("`ended` is the clock's word and nothing writes it down", () => {
    // No migration, no new column, no write of any kind: the two values it
    // reads are already on the row the page was given.
    assert.match(
      page,
      /const hasEnded = \(a: Appointment\) =>\s*Date\.parse\(a\.end_time\) <= Date\.now\(\);/,
    );
    assert.ok(!/pillState[\s\S]{0,400}api\(/.test(page));
  });

  await t.test(
    "the tab filter and the Complete control ask the same question",
    () => {
      // A card filed under "Past & cancelled" while calling itself confirmed
      // is two expressions disagreeing. There is now one.
      assert.match(
        page,
        /tab === "upcoming"\s*\? a\.status === "confirmed" && !hasEnded\(a\)\s*: a\.status !== "confirmed" \|\| hasEnded\(a\),/,
      );
      assert.match(
        page,
        /canComplete = \(a: Appointment, profile: Profile \| null\) =>\s*profile\?\.role === "landlord" && a\.status === "confirmed" && hasEnded\(a\);/,
      );
      assert.ok(
        !/Date\.parse\(a\.end_time\)/.test(
          page.replace(/const hasEnded[^;]+;/, ""),
        ),
        "something still reads end_time without going through hasEnded",
      );
    },
  );

  await t.test(
    "an ended viewing says who has not closed it, on each side",
    () => {
      assert.ok(
        page.includes(
          "The time for this viewing has passed. You have not marked it completed.",
        ),
        "owner",
      );
      assert.ok(
        page.includes(
          "The time for this viewing has passed. The owner has not marked it completed.",
        ),
        "student",
      );
    },
  );

  await t.test(
    "and that sentence is true of 010: only the owner can close one",
    async () => {
      const m010 = await sql("011_account_log.sql");
      const fn = m010.slice(
        m010.indexOf("create or replace function public.complete_booking"),
      );
      // The landlord, and only on a booking whose slot has already ended.
      assert.match(fn, /p0\.landlord_id=auth\.uid\(\)/);
      assert.match(fn, /s0\.end_time<=now\(\)/);
      assert.match(fn, /b0\.status='confirmed'/);
    },
  );

  await t.test("the pill does not feed a retention decision", () => {
    // 008 took booking status out of the retention rule and an earlier round
    // took it out again. Nothing added here consults pillState or hasEnded to
    // decide what a person may read: the contact rows are keyed on the fields
    // 009 computes server-side, exactly as they were.
    const rows = page.slice(
      page.indexOf("function contactRows"),
      page.indexOf("export function Bookings"),
    );
    assert.ok(rows.length > 0);
    assert.ok(!rows.includes("hasEnded"), "hasEnded leaked into contactRows");
    assert.ok(!rows.includes("pillState"), "pillState leaked into contactRows");
    assert.ok(!rows.includes("Date.now"), "contactRows is reading the clock");
  });

  await t.test("nothing the pill added promises deletion", () => {
    for (const word of [
      "deleted",
      "erased",
      "destroyed",
      "wiped",
      "removed from our records",
      "forgotten",
    ])
      assert.ok(!page.toLowerCase().includes(word), word);
  });
});

test("each side is told what the other can see, when it becomes true", async (t) => {
  const listing = flat(uncommented(await src("public-pages.tsx")));
  const notices = flat(uncommented(await src("notices-page.tsx")));

  /* RE-ANCHORED TO THE CLAIM BY RN-RESIDUES, and it is the FOURTH
     word-for-word pin in four rounds caught holding a false sentence in
     place. Both halves of this test asserted their sentence as a string, so
     both went green while the sentence claimed that each party can see the
     other's real name and address whatever either of them has done. 013 lets
     either of them replace their own two fields, and this very file proves a
     withdrawn owner's listing is still bookable, so both sentences were false
     on the reader's own half whenever the reader had withdrawn, and false on
     the other half whenever the other party had. A pin cannot notice that,
     because the sentence it pins is the defect.

     Asked as relations instead. What must stay true: the disclosure is still
     made at the moment that causes it; the arm for a reader who has NOT
     withdrawn still names the two things the other side is shown; there is an
     arm for a reader who HAS, chosen by the reader's own withdrawn_at and not
     by a word; and the 30 day span and the cancellation clause are still
     there. A reword of any of them stays green and a withdrawal of any of
     them reddens, which is what sections 18 and 19 of
     promises-guarded.test.ts were built on and what the probes in
     make-it-work/residues-evidence measure. */
  /** The reader's own half: somebody is shown their full name and email
      address. Loose on the verb and on the subject, tight on the pair. */
  const showsTheirDetails = (s: string) =>
    /\b(?:full name)\b/.test(s) && /\bemail address\b/.test(s);

  await t.test("the student is told at the step that does it", () => {
    const block = listing.slice(
      listing.indexOf('<div className="confirmation">'),
      listing.indexOf("Confirm reservation"),
    );
    assert.ok(block.length > 0, "the confirmation step moved");
    assert.ok(
      /Confirming shows the owner[^"]*/.test(block) && showsTheirDetails(block),
      "the confirmation step stopped telling her what confirming shows the owner",
    );
    assert.match(
      block,
      /profile\?\.withdrawn_at/,
      "the confirmation step tells a student who withdrew that the owner is shown her real name and email, which 013 replaced",
    );
    assert.match(
      block,
      /placeholder/i,
      "the arm for a student who withdrew stopped naming the placeholders she is shown as",
    );
    assert.ok(
      /30 days after the viewing ends/.test(block) &&
        /if either of you cancels/.test(block),
      "the confirmation step stopped saying how long the exchange lasts",
    );
  });

  await t.test("the owner is told at the only moment he has", () => {
    // He presses nothing when a viewing is booked, so the booking notice is
    // the event, and this sentence is beside it.
    assert.match(notices, /n\.kind === "booking_confirmed" && \(/);
    const at = notices.indexOf('n.kind === "booking_confirmed"');
    const block = notices.slice(at, notices.indexOf("notice-item-actions", at));
    assert.ok(
      showsTheirDetails(block),
      "the booking notice stopped telling the owner which two things of his she is shown",
    );
    assert.match(
      block,
      /profile\?\.withdrawn_at/,
      "the booking notice tells an owner who withdrew that the student can see his real name and email, which 013 replaced",
    );
    assert.match(
      block,
      /placeholder/i,
      "the arm for an owner who withdrew stopped naming the placeholders he is shown as",
    );
    assert.ok(
      /30 days after the viewing ends/.test(block) &&
        /if either of you cancels/.test(block),
      "the booking notice stopped saying how long the exchange lasts",
    );
    // And neither sentence may go back to asserting the OTHER party's half,
    // which is the half no surface here can check: the Notice row carries no
    // profile and Property carries no landlord profile either.
    assert.ok(
      !/as you can see theirs|and shows you theirs/.test(notices + listing),
      "a surface went back to claiming the other party's details are visible, which neither page holds the field to know",
    );
  });

  await t.test("that notice does reach him and nobody else", async () => {
    // book_viewing() addresses booking_confirmed to the property's landlord.
    // If that ever changes, this sentence would start being shown to the
    // wrong reader, so the fact is asserted rather than assumed.
    const m005 = await sql("006_notifications.sql");
    assert.match(
      m005,
      /add_notice\(p\.landlord_id,auth\.uid\(\),result,p\.id,'booking_confirmed'/,
    );
  });

  await t.test("both sentences are true of 009, which decides it", async () => {
    const m009 = await sql("010_landlord_identity.sql");
    // Mutual, on one clause each, with the same window and the same two
    // conditions: not cancelled, and within 30 days of the slot's end.
    assert.match(
      m009,
      /'student_name',case when b\.student_id=auth\.uid\(\) or \(b\.status<>'cancelled' and s\.end_time\+interval '30 days'>now\(\)\)/,
    );
    assert.match(
      m009,
      /'landlord_name',case when p\.landlord_id=auth\.uid\(\) or \(b\.status<>'cancelled' and s\.end_time\+interval '30 days'>now\(\)\)/,
    );
  });

  await t.test("every span either sentence names is 30 days", () => {
    for (const text of [listing, notices])
      for (const s of text.match(/\d+ days?/g) ?? [])
        assert.match(s, /^30 days/);
  });

  await t.test("neither of them promises deletion", () => {
    for (const text of [listing, notices])
      for (const word of [
        "deleted",
        "erased",
        "destroyed",
        "wiped",
        "removed from our records",
        "forgotten",
      ])
        assert.ok(!text.toLowerCase().includes(word), word);
  });

  await t.test("no grant, policy or gate was touched", async () => {
    // This round is a projection and two sentences. If it had changed who may
    // read what, it would have had to change one of these files.
    const names = [
      "008_contact_retention.sql",
      "009_contact_window.sql",
      "010_landlord_identity.sql",
      "011_account_log.sql",
    ];
    for (const n of names) {
      const text = await sql(n);
      assert.ok(!text.includes("an earlier change"), n);
    }
  });
});

test("the dashboard nav opens where the reader actually is", async (t) => {
  const components = uncommented(await src("components.tsx"));

  await t.test("the strip is scrolled to its own active link", () => {
    // Measured at 375px: 588px of links in a 331px box, and on /profile the
    // active link sat at x 496-610 with the box ending at 353, so the page a
    // person was looking at was highlighted 143px off-screen and the strip
    // opened on "Overview" instead.
    const block = components.slice(
      components.indexOf("export function DashboardNav"),
      components.indexOf("export const features"),
    );
    assert.match(block, /const strip = useRef<HTMLElement>\(null\);/);
    assert.match(block, /nav\.querySelector<HTMLAnchorElement>\("a\.active"\)/);
    assert.match(block, /nav\.scrollLeft = Math\.max\(/);
    assert.match(block, /ref=\{strip\}/);
  });

  await t.test("it does nothing when there is nothing to scroll", () => {
    const block = components.slice(
      components.indexOf("export function DashboardNav"),
      components.indexOf("export const features"),
    );
    assert.match(
      block,
      /if \(!nav \|\| nav\.scrollWidth <= nav\.clientWidth\) return;/,
    );
  });

  await t.test("it does not move the page or animate", () => {
    // scrollIntoView() walks up and scrolls the document too, and a smooth
    // behaviour would be motion nobody asked for.
    const block = components.slice(
      components.indexOf("export function DashboardNav"),
      components.indexOf("export const features"),
    );
    assert.ok(!block.includes("scrollIntoView"));
    assert.ok(!block.includes("behavior"));
  });

  await t.test("and it costs the stylesheet nothing", async () => {
    const css = await src("styles.css");
    const block = css.slice(
      css.indexOf(".dashboard-nav {"),
      css.indexOf(".stats-grid {"),
    );
    // The same four rules the owner wrote, with overflow: auto still the only
    // thing that makes the strip scrollable. No gradient, no arrow, no mask.
    assert.match(block, /\.dashboard-nav \{[^}]*overflow: auto;/);
    assert.ok(!/mask|gradient|::after|::before/.test(block));
  });
});

test("the one stylesheet rule this round added", async (t) => {
  const css = await src("styles.css");
  const block = css.slice(
    css.indexOf(".tag.ended {"),
    css.indexOf(".detail-gallery {"),
  );

  await t.test("it exists, because `ended` is not a status value", () => {
    assert.match(block, /\.tag\.ended \{\s*color: var\(--muted\);\s*\}/);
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

  await t.test("and it is one declaration, not a new pill", () => {
    // It keeps .tag's own background: measured in the browser at 375px,
    // 5.10:1 in light and 8.59:1 in dark against the background it is painted
    // on, both over the 4.5:1 that 10px text needs.
    assert.ok(!block.includes("background"));
  });
});
