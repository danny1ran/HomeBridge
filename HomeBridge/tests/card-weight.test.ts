// =============================================================================
// Round What thirteen rounds told the reader twice.
//
// Each round added something and argued its addition was worth the pixels,
// which it was. Nobody owned the sum. Measured in a real browser at 375px and
// at 1280px against a local Supabase with 001..014 applied, signed in as a
// fictional student and a fictional owner, on a fixture holding all six card
// states on both sides (make-it-work/weight-evidence/):
//
//   the student's upcoming card      515px, 9 blocks, 74 words
//   the owner's upcoming card        444px, 8 blocks, 58 words
//   /record, thirteen entries        3365px, 56 blocks, 360 words
//
// And inside those numbers, three things said twice:
//
//   THE DATE. `${dateTime(start)} → ${dateTime(end)}` printed
//   "Dec 29, 2026, 11:25 p.m. EST → Dec 29, 2026, 11:55 p.m. EST": the same
//   date and the same zone twice, wrapped to two lines, 41px, on every card in
//   every state on both sides. Saying it once measured 20px back per card.
//
//   THE LOG'S DEFAULT. "Written down when it happened." was printed twelve
//   times on a record of thirteen rows, 266px, for a fact that is true of
//   every recorded entry and is therefore a property of the log.
//
//   THIRTEEN COPIES OF ONE LINK. Every row carrying a booking rendered its own
//   "Open appointments" with the identical href and the identical accessible
//   name, 234px, while DashboardNav at the top of the same page already
//   carried "Appointments" to the same route. Fourteen links, one destination.
//
// None of these removes a disclosure. Each removes a repetition. That
// distinction is what this file pins, because the easy way to make a card
// shorter is to delete a sentence somebody put there for a reason, and three
// earlier rounds' sentences are load-bearing truths with tests of their own.
//
// Source-reading, like card-hierarchy.test.ts and confirm-steps.test.ts,
// because this repository has no DOM harness and client/src/lib.tsx reads
// import.meta.env at module scope, so it cannot be imported under node. The
// pixel numbers live in make-it-work/ROUND-WEIGHT.md.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");
const uncommented = (s: string) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");

test("the appointment card says the viewing's date once", async (t) => {
  const page = uncommented(await src("account-pages.tsx"));
  const lib = uncommented(await src("lib.tsx"));

  await t.test("the card asks for a range, not for two stamps", () => {
    // an earlier change gave this <p> an id so the card above it can borrow it as
    // half of its accessible name. The call inside is byte for byte what
    // an earlier change pinned; only the opening tag is allowed to carry attributes.
    assert.match(
      page,
      /<p[^>]*>\s*\{timeRange\(\s*a\.start_time,\s*a\.end_time,\s*profile!\.preferred_timezone,?\s*\)\}\s*<\/p>/,
    );
  });

  await t.test("and the two-stamp form is gone from the card", () => {
    // The exact shape that printed the date twice. If a later round puts it
    // back, this is where it is caught.
    assert.ok(
      !/dateTime\(a\.start_time[\s\S]{0,80}→[\s\S]{0,80}dateTime\(a\.end_time/.test(
        page,
      ),
      "the card prints two full stamps again",
    );
  });

  await t.test(
    "a viewing that crosses midnight still reads as two days",
    () => {
      // The fallback is not cosmetic. Nothing in 001..014 stops an owner
      // publishing a slot that straddles a day, and for that one the second
      // date is a fact rather than an echo.
      assert.match(lib, /if \(day\(start\) !== day\(end\)\)/);
      assert.match(
        lib,
        /return `\$\{dateTime\(start, tz\)\} → \$\{dateTime\(end, tz\)\}`/,
      );
    },
  );

  await t.test(
    "the day is compared in the reader's timezone, not in UTC",
    () => {
      // Asserting the CHOICE of formatter options, which is the part that can be
      // got wrong: timeRange itself cannot be imported here. A viewing from
      // 23:45 to 00:15 Toronto time is one UTC day and two Toronto days, so a
      // comparison that forgot the timezone would collapse it to one date and
      // lose a fact.
      const day = (v: string, tz: string) =>
        new Intl.DateTimeFormat("en-CA", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(v));
      const a = "2027-03-07T04:45:00Z";
      const b = "2027-03-07T05:15:00Z";
      assert.equal(day(a, "UTC"), day(b, "UTC"));
      assert.notEqual(day(a, "America/Toronto"), day(b, "America/Toronto"));
      // And the function asks for exactly that.
      assert.match(
        lib,
        /const day = \(v: string\) =>[\s\S]{0,200}timeZone: tz,/,
      );
    },
  );

  await t.test("the timezone is named once, at the end of the range", () => {
    // This round's own defect, caught in the browser after the first version
    // of timeRange was already in the tree: it rendered "Dec 29, 2026,
    // 11:25 p.m. EST → 11:55 p.m. EST", which says EST twice, in a round whose
    // whole subject is things said twice. The zone governs both ends of a
    // range, so only the end carries it.
    assert.match(lib, /clock\(start, false\)\} → \$\{clock\(end, true\)\}/);
    assert.match(lib, /timeZoneName: "short" as const/);
  });
});

test("the record says the log's default once, and the exception on the row", async (t) => {
  const page = await src("record-page.tsx");
  const flat = uncommented(page);

  await t.test("not once per recorded row", () => {
    assert.ok(
      !flat.includes("Written down when it happened."),
      "the per-row sentence is back",
    );
  });

  await t.test("but said, once, where the reader meets the list", () => {
    assert.match(
      flat,
      /Each entry is written down when it happens, unless the entry itself\s*\n?\s*says otherwise\./,
    );
    // Once. A second copy anywhere is the defect coming back in a new voice.
    assert.equal(flat.match(/written down when it happen/gi)?.length, 1);
  });

  await t.test(
    "and the derived entry still says it was not, in its own words",
    () => {
      // The distinction this page exists to make. 008's withdrawal by the
      // clock is not an event anything observed, and the page has always said
      // so; it is now the only sentence of its kind on the page.
      assert.ok(
        flat.includes(
          "Worked out from the viewing time, because nothing runs at the moment a window closes.",
        ),
      );
      assert.match(flat, /event\.recorded\s*\n?\s*\? "\."/);
    },
  );
});

test("the record page holds no second route to the appointments", async (t) => {
  const record = uncommented(await src("record-page.tsx"));
  const nav = uncommented(await src("components.tsx"));

  await t.test("no per-row link, because it was never per-row", () => {
    // The log holds event.booking_id and the link never used it: thirteen
    // rows produced thirteen links to the same path with the same name.
    assert.ok(!record.includes('to="/bookings"'), "a row links out again");
    assert.ok(!record.includes("Open appointments"));
  });

  await t.test("the one that was already there is still there", () => {
    // DashboardNav renders on /record and carries this route. Removing the
    // thirteen is only honest if the destination is still reachable, so this
    // asserts the nav the round was told not to add to.
    assert.match(record, /<DashboardNav \/>/);
    assert.match(nav, /to="\/bookings"/);
    assert.match(nav, /Appointments/);
  });
});

test("the message box does not restate what the page said before it", async (t) => {
  const page = await src("thread-page.tsx");
  const flat = uncommented(page);

  await t.test("the hint under the box carries only the limit", () => {
    assert.match(
      flat,
      /<small>Up to 1000 characters\. Any language\.<\/small>/,
    );
  });

  // THE REPAIR. A sub-test here asserted that the no-filter sentence appears
  // in thread-page.tsx, that the word "translated" appears exactly once, and
  // that the old second voice ("read by anything") is gone. All three counted
  // in the FILE.
  //
  // A count in a file is not a count of what anybody reads. thread-page.tsx
  // renders either a closed-conversation panel or an open thread with a box,
  // never both, so the file is the union of two pages and a count over it is a
  // count over a page that does not exist. Written down honestly: this file's
  // uncommented() strips JSX block comments WHOLE, so unlike leaving.test.ts's
  // it was not also counting the long comment under the textarea that quotes
  // the old wording. I wrote the opposite in the first draft of this note and
  // measured it afterwards; the measurement is in
  // make-it-work/pins2-evidence/probe-cardweight-count-subject.txt and it is
  // 2 occurrences under leaving.test.ts's helper and 1 under this one.
  //
  // The count is now taken from the rendered page, with the thread open, in
  // tests/thread-page-rendered.test.ts. Removed here. What this file still
  // asserts about the box, above, is the hint's own words, which are about
  // weight and are this file's subject.
});
