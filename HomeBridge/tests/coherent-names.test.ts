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

// =============================================================================
// Round RN-STRUCTURE. The structural half of the same defect.
//
// RN-COHERENCE fixed the naming half and said so: two pages are both headed
// "Messages", two are both the settings, /settings is reachable from nothing,
// and "Saved homes" is one label on two routes. Four rounds then listed those
// four lines without taking any of them. Walking every route in main.tsx and
// counting what links to each, two of the four turn out to be collisions
// between a page a reader can reach and a page she cannot:
//
//   /settings is linked from nowhere in client/src, and /messages is linked
//   from exactly one place, the Help & privacy card ON /settings. So the demo
//   at /messages has no reachable door at all, and "two pages both called
//   Messages" is a collision in the product's vocabulary rather than one a
//   reader can walk into. RN-SPEAK recorded /messages as "still reachable from
//   the Settings card", which is true of the card and false of the product.
//
//   The one of the four that a signed-in student really does see is "Saved
//   homes": the word is in DashboardNav pointing at /saved and in the footer
//   pointing at /map?tab=saved, on the same screen, and the two pages draw the
//   same set of homes. The footer's label moved, because /saved carries the
//   bare name on three surfaces (nav, dashboard stat, browser tab, the last of
//   them pinned above) to the footer's one, and because the footer's own
//   pattern already names the view: the same homes are "Explore rentals" on
//   the map and "All homes as a list".
//
// Neither page was merged and neither was deleted. That is the owner's call
// and it is proposed in make-it-work/ROUND-STRUCTURE.md, which also carries
// the route map these assertions were counted from.
// =============================================================================

test("the two message pages do not answer to one name", async (t) => {
  await t.test("the demo heads itself a demo", async () => {
    const demo = uncommented(await src("messages-page.tsx"));
    assert.match(demo, /<h1>Messages demo<\/h1>/);
    assert.ok(
      !/<h1>Messages<\/h1>/.test(demo),
      "the demo is called Messages again",
    );
  });

  await t.test("the real thread keeps the bare name", async () => {
    // The thread is the reachable one, from the appointment card, so the name
    // it already had is the one it keeps. If this fails the fix was applied
    // backwards: the unreachable demo was left and the real page renamed.
    const thread = uncommented(await src("thread-page.tsx"));
    assert.match(thread, /<h1>Messages<\/h1>/);
  });

  await t.test(
    "the browser tab and the one link to the demo say the same word",
    async () => {
      const main = uncommented(await src("main.tsx"));
      assert.match(main, /"\/messages": "Messages demo",/);
      const workspace = uncommented(await src("workspace-pages.tsx"));
      assert.match(workspace, /Messages demo<ArrowUpRight/);
    },
  );
});

test("saved homes is one label on one route", async (t) => {
  await t.test("the footer names the view and not the page", async () => {
    const shell = uncommented(await src("components.tsx"));
    assert.match(shell, /to="\/map\?tab=saved">Saved on the map</);
    assert.ok(
      !/to="\/map\?tab=saved">Saved homes</.test(shell),
      "the footer claims the name /saved carries",
    );
  });

  await t.test("the bare label points at one route only", async () => {
    // Every link in client/src whose own text is exactly "Saved homes". The
    // header's heart says "Saved", which is a different string and a different
    // claim, and is deliberately left.
    const files = await clientFiles();
    const routes = new Set<string>();
    for (const f of files)
      for (const m of uncommented(await src(f)).matchAll(
        /<(?:Nav)?Link[^>]*to="([^"]+)"[^>]*>Saved homes<\//g,
      ))
        routes.add(m[1]);
    assert.deepEqual([...routes], ["/saved"]);
  });
});

test("a real page is never titled or described as a missing one", async (t) => {
  // RN-STRUCTURE. The browser tab was transient, because every one of these
  // pages sets its own title once its lazy chunk lands. The meta description
  // is not: main.tsx builds it from the same string and the only other writer
  // in client/src covers /properties/:id, so three real pages shipped "Page
  // not found on RabbitNest." to anything that reads one. Measured on the
  // running app at /u/mcmaster/scam-check before the fix: the tab read "Scam
  // check \u00b7 McMaster \u00b7 RabbitNest" over exactly that description.
  //
  // The first version of these assertions reimplemented main.tsx's fallback
  // chain inside the test and compared the copy against itself. It passed
  // with the fix reverted, which is the same vacuous shape card-weight's
  // /Appointments/ had and the reason this file exists. They read the source
  // now: weaker, and honest about being weaker.
  const main = uncommented(await src("main.tsx"));

  await t.test("the three that fell through have branches", () => {
    for (const [pattern, label] of [
      ["/^\\/u\\/[a-z]+\\/housing$/.test(pathname)", '"Housing"'],
      ["/^\\/u\\/[a-z]+\\/scam-check$/.test(pathname)", '"Scam check"'],
      ['pathname === "/scam-check"', '"Scam check"'],
      ["/^\\/u\\/[a-z]+\\/housemates$/.test(pathname)", '"Housemates"'],
      ["/^\\/u\\/[a-z]+$/.test(pathname)", '"Your plan"'],
    ]) {
      const at = main.indexOf(pattern);
      assert.notEqual(at, -1, `no branch tests ${pattern}`);
      const after = main.slice(at, at + 220);
      assert.ok(after.includes(label), `${pattern} does not answer ${label}`);
    }
  });

  await t.test("the old branch that swallowed them is gone", () => {
    assert.ok(
      !main.includes("/^\\/u\\/[a-z]+(\\/housemates)?$/"),
      "the branch that titled /u/:uni/housemates 'Your plan' is back, and it " +
        "takes /u/:uni/housing and the scam check down with it",
    );
  });

  await t.test("and the words are the pages' own, not new ones", async () => {
    // Each is the label the page already puts in its own PlanBand. If one of
    // these is renamed on the page, this fails rather than letting the tab
    // and the page drift apart, which is the whole of what this file is for.
    for (const [file, label] of [
      ["features/housing/housing-page.tsx", "Housing"],
      ["features/scam-check/scam-check-page.tsx", "Scam check"],
      ["features/housemates/housemates-page.tsx", "Housemates"],
    ] as const)
      assert.match(uncommented(await src(file)), new RegExp(`page="${label}"`));
  });

  await t.test("and main.tsx is where a description is decided", async () => {
    // The assertions above are only worth having while this stays true. The
    // first version of this one asserted main.tsx was the ONLY writer and
    // failed, which is how public-pages.tsx turned up: it rewrites the
    // description on /properties/:id once the listing loads, so that one
    // route is not left with main.tsx's generic sentence. No other page does,
    // so every other route wears whatever that map gives it, permanently. If
    // a third writer appears, this file is no longer the place the defect
    // lives and these tests have to be rewritten rather than trusted.
    const writers: string[] = [];
    for (const f of await clientFiles())
      if (/meta\[name="description"\]/.test(await src(f))) writers.push(f);
    assert.deepEqual(writers.sort(), ["main.tsx", "public-pages.tsx"]);
  });

  await t.test("the catch-all still has its name", () => {
    assert.match(main, /: "Page not found"\);/);
  });
});
