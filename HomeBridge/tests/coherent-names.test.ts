// =============================================================================
// Round RN-COHERENCE. One thing, one name.
//
// Nineteen rounds each took a slice of this product and none of them walked it
// end to end as one person, so nothing in the repository could see the product
// calling one thing two things. Walking it at 375px as a student and then as a
// landlord, these were on screen:
//
//   THE APPOINTMENTS PAGE, three names at once. On the landlord's /bookings the
//   browser tab said "My Appointment", the nav said "Appointments" and the
//   heading said "Your appointments." The words "My Appointment" appeared
//   nowhere on the page the tab was naming. On the student's /bookings the
//   nav said "My Appointment" while the eyebrow above the heading said "YOUR
//   VIEWING SCHEDULE" and the empty state said "No upcoming viewings yet."
//
//   THE WORD THE PRODUCT ALREADY CHOSE. The sentence in public-pages.tsx that
//   this repository treats as settled, byte-identical on two surfaces with a
//   test of its own, says "you will see their full name and email address on
//   your appointments page". thread-page.tsx says "Back to your appointments",
//   notices-page.tsx and report-page.tsx both link "Your appointments", and
//   messages-page.tsx says "Your appointments". The plural is not this round's
//   preference; it is what the load-bearing sentence calls the page, and the
//   page has to answer to it rather than the other way round.
//
//   WHY NO TEST CAUGHT IT. card-weight.test.ts already asserted
//   /Appointments/ against components.tsx and passed, because the landlord
//   branch four lines from the student branch satisfied the regex. A passing
//   assertion proved nothing about the word a student saw. That is the hole
//   this file closes: it asserts the absence of the losing name, across the
//   whole of client/src, which no per-branch assertion can.
//
//   /saved, the same shape. main.tsx titled the browser tab "Favorites" and
//   workspace-pages.tsx headed its unconfigured half "Favorites", while the
//   nav, the heading, the dashboard stat and the empty state all said saved
//   homes. Two halves of one route with two names.
//
// This file pins names, not sentences. The disclosures three earlier rounds
// wrote are load-bearing and are nothing to do with it; where a name appears
// inside one of them, the name moved to meet the sentence and the sentence did
// not move. Source-reading, like card-weight.test.ts and card-hierarchy.test.ts,
// because this repository has no DOM harness and client/src/lib.tsx reads
// import.meta.env at module scope, so it cannot be imported under node. The
// walk itself is in make-it-work/ROUND-COHERENCE.md.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

const dir = fileURLToPath(new URL("../client/src/", import.meta.url));
const src = (f: string) => readFile(dir + f, "utf8");

// Comments are where a round explains what it changed and why, and this file's
// own reasoning names the word it banned. Stripping them is what makes "the
// losing name appears nowhere" a claim about the product and not about the
// prose around it.
const uncommented = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// recursive readdir reports the bare name, so subdirectories need the parent
// path joined back on or client/src/data/* is read from the wrong place.
const clientFiles = async () =>
  (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => relative(dir, join(e.parentPath, e.name)));

test("the appointments page has one name", async (t) => {
  await t.test(
    "the singular is gone from every file under client/src",
    async () => {
      const offenders: string[] = [];
      for (const f of await clientFiles())
        if (uncommented(await src(f)).includes("My Appointment"))
          offenders.push(f);
      assert.deepEqual(
        offenders,
        [],
        `"My Appointment" is back in: ${offenders.join(", ")}`,
      );
    },
  );

  await t.test(
    "the nav says the same word on both sides of the role branch",
    async () => {
      const nav = uncommented(await src("components.tsx"));
      const links = [
        ...nav.matchAll(/<NavLink[^>]*to="\/bookings"[^>]*>([^<]*)</g),
      ].map((m) => m[1].trim());
      assert.ok(links.length >= 2, "both branches still carry the route");
      assert.deepEqual([...new Set(links)], ["Appointments"]);
    },
  );

  await t.test(
    "the browser tab names the page what the page calls itself",
    async () => {
      const main = uncommented(await src("main.tsx"));
      assert.match(main, /"\/bookings": "Appointments",/);
      // The heading is matched as rendered markup and not as a substring of
      // the source, because the first version of this round's own fix left a
      // bare string inside the element, so the page shipped the heading with
      // its quotation marks painted on screen and this assertion passed on
      // the broken source. It was caught in a browser at 375px, not here.
      const page = uncommented(await src("account-pages.tsx"));
      assert.match(page, /<h1>Your appointments\.<\/h1>/);
      assert.ok(!/<h1>\s*"/.test(page), "a heading is a quoted string again");
    },
  );

  await t.test(
    "the settled sentence still calls it the appointments page, unaltered",
    async () => {
      // If this ever fails, the fix above was applied backwards: the page was
      // renamed to match a sentence, and the sentence must never be renamed to
      // match a page. It is byte-identical on two surfaces with its own test in
      // card-hierarchy.test.ts; this asserts only the clause that decided the
      // word, so that the reason for the choice fails loudly with it.
      const listing = await src("public-pages.tsx");
      assert.ok(
        listing.includes(
          "you will see their full name and email address on your appointments page",
        ),
      );
    },
  );
});

test("the saved homes page has one name", async (t) => {
  await t.test('"Favorites" is not a heading or a title any more', async () => {
    const main = uncommented(await src("main.tsx"));
    assert.match(main, /"\/saved": "Saved homes",/);
    const workspace = uncommented(await src("workspace-pages.tsx"));
    assert.ok(!/<h1>Favorites<\/h1>/.test(workspace));
  });

  await t.test("both halves of the route head it the same", async () => {
    const workspace = uncommented(await src("workspace-pages.tsx"));
    const account = uncommented(await src("account-pages.tsx"));
    assert.ok(workspace.includes("<h1>Your saved homes.</h1>"));
    assert.ok(account.includes("Your saved homes."));
  });
});

test("a student is told about one kind of person, not two", async (t) => {
  // The rule already held almost everywhere and is not invented here: the
  // person is "the owner" where a student is being addressed and "a landlord"
  // where the role itself is the subject, which is why /landlords, the
  // landlord registration page and the role selector are untouched.
  await t.test("the student's four files address an owner", async () => {
    for (const f of [
      "account-pages.tsx",
      "thread-page.tsx",
      "notices-page.tsx",
    ]) {
      const flat = uncommented(await src(f));
      assert.ok(
        !/\b(the|The) landlord\b/.test(flat),
        `${f} addresses a student about "the landlord"`,
      );
    }
  });

  await t.test(
    "the confirmation and the card beneath it name the same person",
    async () => {
      const page = uncommented(await src("account-pages.tsx"));
      assert.ok(
        page.includes("The owner can see this same\n          reservation"),
      );
      assert.match(page, /Owner: \{a\.landlord_name\}/);
    },
  );
});

test("an empty appointments page does not tell a landlord to book a viewing", async () => {
  // book_viewing() in 005_notifications.sql refuses a landlord outright:
  //   if auth.uid() is null or public.my_role()<>'student'
  //     then raise exception 'Student account required' using errcode='42501';
  // The link and the label of this Empty were branched on role and the
  // sentence between them was not.
  const page = uncommented(await src("account-pages.tsx"));
  const empty = page.slice(
    page.indexOf('title={\n            tab === "upcoming"'),
  );
  assert.ok(
    empty.includes('profile?.role === "landlord"'),
    "the sentence is still unbranched",
  );
  assert.ok(
    empty.includes(
      "Add viewing availability to your properties to let students reserve a time.",
    ),
  );
});
