// =============================================================================
// Round Three places where the product stated something that was
// not true, established against the SQL and against a probe that booked,
// wrote, cancelled and counted on the real local stack, and then fixed.
//
// These assertions read the source, as confirm-steps.test.ts and
// booking-messages.test.ts do, because this repository has no DOM harness.
// What they pin is not the presence of a string: an earlier change shipped a
// heading with the quotation marks painted on screen past an assertion that
// only asked whether a substring was there. Where a fact is about ORDER (the
// person reads before acting) or about ABSENCE (no removal word is used of
// contact details), the assertion asks that instead.
//
// Every assertion in this file was checked to FAIL at 482a0ec by stashing
// client/ and re-running, except the two guards at the end, which must pass
// at the base because they pin settled wording that this round did not touch.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = (f: string) =>
  readFile(new URL(`../client/src/${f}`, import.meta.url), "utf8");
const sql = (f: string) =>
  readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
// Comments in these files argue with the reader at length. An assertion that
// matched a comment would pass on a page that says nothing.
const uncommented = (s: string) =>
  s
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l))
    .join("\n");
// And the migrations argue at even greater length, in -- comments. 013 carries
// a commented-out `grant delete on public.booking_messages`, written there to
// explain why it is NOT granted; the first version of the grant assertion
// below matched that comment and failed on a correct schema. Stripping only
// whole comment lines is enough here and deliberately does not try to parse
// trailing comments or dollar-quoted bodies.
const unSqlCommented = (s: string) =>
  s
    .split("\n")
    .filter((l) => !/^\s*--/.test(l))
    .join("\n");

test("the cancel step discloses what cancelling does, before it is pressed", async (t) => {
  const page = uncommented(await src("account-pages.tsx"));
  const step = page.slice(page.indexOf("Cancel this viewing?"));
  const disclosure = step.indexOf("Cancelling removes every message");
  const button = step.indexOf("Yes, cancel");

  await t.test("it says the messages go, both people's", () => {
    assert.notEqual(disclosure, -1, "the cancel step discloses nothing");
    assert.match(step.slice(disclosure, disclosure + 200), /yours and theirs/);
  });

  await t.test("it is read before the button, not after it", () => {
    // THIS ASSERTION PASSED AT 482a0ec, ON A STEP THAT DISCLOSED NOTHING, and
    // I found it by checking rather than by assuming. indexOf gives -1 when
    // the string is absent and -1 is less than every real index, so
    // `disclosure < button` was true precisely because there was no
    // disclosure. confirm-steps.test.ts records this same trap, in this same
    // repository, about this same step. The guard below is the fix and the
    // whole of it.
    assert.notEqual(button, -1);
    assert.notEqual(
      disclosure,
      -1,
      "nothing is disclosed, so nothing is first",
    );
    assert.ok(
      disclosure < button,
      "a consequence disclosed below the irreversible button is not disclosed",
    );
  });

  await t.test("the question still holds focus and still comes first", () => {
    // confirm-steps.test.ts owns this; repeated here only so that inserting
    // the disclosure above the <p> instead of below it fails something.
    assert.ok(
      step.indexOf("Cancel this viewing?") < disclosure,
      "the question the step asks comes before the detail",
    );
  });

  await t.test(
    "and it matches what cancel_booking() actually does",
    async () => {
      const m = await sql("014_booking_messages.sql");
      const fn = m.slice(m.indexOf("function public.cancel_booking"));
      const body = fn.slice(0, fn.indexOf("$$;"));
      assert.match(
        body,
        /delete from public\.booking_messages where booking_id=b\.id/,
        "the disclosure would be a lie if this delete were not here",
      );
      assert.equal(
        /booking_id=b\.id and sender_id/.test(body),
        false,
        "the delete takes the whole thread; 'yours and theirs' depends on it",
      );
    },
  );

  await t.test(
    "it uses the product's own word, and no removal word of the details",
    () => {
      const text = step.slice(disclosure, button);
      assert.match(text, /removes every message/);
      // Settled across the project, and the one rule this round could most
      // easily have broken while writing about removal.
      const details = text.slice(text.indexOf("name and email") - 120);
      assert.equal(
        /deleted|erased|destroyed|wiped|forgotten/i.test(details),
        false,
        "contact details are never said to be deleted, erased or forgotten",
      );
      assert.match(text, /stops showing/);
    },
  );
});

test("the thread page's two retention bullets can be read in order", async (t) => {
  const page = uncommented(await src("thread-page.tsx"));

  await t.test("the per-message promise says it is per message", () => {
    assert.match(
      page,
      /Neither of you can edit or take back a message on its own\./,
      "an unbounded 'nobody can' is contradicted eleven lines below it",
    );
  });

  await t.test("the whole-thread sentence is untouched", () => {
    assert.match(
      page,
      /If the viewing is cancelled they are removed straight away, by\s*\n?\s*whichever of you cancels\./,
    );
  });

  await t.test(
    "and the database agrees that one message cannot go",
    async () => {
      const m = await sql("014_booking_messages.sql");
      assert.match(
        m,
        /grant select, insert on public\.booking_messages to authenticated;/,
      );
      assert.equal(
        /grant (update|delete)[^;]*on public\.booking_messages to authenticated;/.test(
          unSqlCommented(m),
        ),
        false,
        "an UPDATE or DELETE grant would make the bounded promise false too",
      );
    },
  );
});

test("the notifications page says whose actions arrive there", async (t) => {
  const page = uncommented(await src("notices-page.tsx"));

  await t.test("it no longer promises a feed of your own actions", () => {
    assert.equal(
      /When a viewing is booked, cancelled, completed/.test(page),
      false,
      "add_notice() never records an actor's own action for the actor",
    );
    assert.match(page, /When the other person books, cancels or completes/);
  });

  await t.test("it points at the page that does hold your own actions", () => {
    assert.match(page, /What you do yourself is in your record, not here\./);
  });

  await t.test("the empty state names the same events as the subtitle", () => {
    const subtitle = page.slice(
      page.indexOf("When the other person books"),
      page.indexOf("</p>", page.indexOf("When the other person books")),
    );
    const empty = page.slice(page.indexOf("You will be told here"));
    for (const event of [
      "books, cancels or completes",
      "comes off the\n          site",
    ]) {
      const bare = event.replace(/\s+/g, " ");
      assert.ok(
        subtitle.replace(/\s+/g, " ").includes(bare),
        `the subtitle dropped: ${bare}`,
      );
    }
    // The defect an earlier change logged as 3.2(f): four events in one sentence
    // and three in the other, forty pixels apart.
    assert.match(empty, /comes off the\s*\n?\s*site/);
    assert.match(empty, /the other person books, cancels or\s*\n?\s*completes/);
  });

  await t.test("and the rule it now describes is still the rule", async () => {
    const m = await sql("006_notifications.sql");
    assert.match(
      m,
      /if p_recipient is null or p_recipient = p_actor then return; end if;/,
      "the page was rewritten to match this line; if it goes, the page lies again",
    );
  });
});

test("an earlier change altered nothing that was settled", async (t) => {
  const identity =
    "RabbitNest has not checked that this is who they say they are";

  await t.test(
    "the identity sentence is byte-identical on both surfaces",
    async () => {
      assert.ok((await src("public-pages.tsx")).includes(identity));
      assert.ok((await src("account-pages.tsx")).includes(identity));
    },
  );

  await t.test(
    "the no-filter sentence and its wiring are where they were",
    async () => {
      const page = await src("thread-page.tsx");
      assert.match(
        page,
        /RabbitNest does not read, check or filter what you write/,
      );
      assert.match(page, /aria-describedby/);
      assert.match(page, /id="thread-no-filter"/);
    },
  );

  await t.test("the booking step's own disclosure is unchanged", async () => {
    const page = await src("public-pages.tsx");
    assert.match(
      page,
      /Confirming shows the owner your full name and email\s*\n?\s*address, and shows you theirs\. RabbitNest shows both until\s*\n?\s*30 days after the viewing ends, and stops sooner if either\s*\n?\s*of you cancels\./,
      "this round modelled its disclosure on this one and must not have edited it",
    );
  });
});

test("the pin picker no longer says a published address is withheld", async (t) => {
  // Not uncommented(): that strips the line a JSX block comment OPENS on and
  // leaves its body behind, which is worse than not stripping at all, because
  // the remaining prose then has no marker to find it by. The third version of
  // the map assertion below failed on exactly that. Strip the blocks whole,
  // from the raw file.
  const page = (await src("pin-picker.tsx")).replace(
    /\{\/\*[\s\S]*?\*\/\}/g,
    " ",
  );

  await t.test("the false half-sentence is gone", () => {
    assert.equal(
      /Students see the pin, not an exact\s*\n?\s*street number/.test(page),
      false,
      "GET /api/properties returns address in full; this told owners otherwise",
    );
  });

  await t.test("and what replaced it says where the address goes", () => {
    assert.match(
      page,
      /the address\s*\n?\s*you typed above is shown in full on your listing/,
    );
  });

  await t.test(
    "the Address field's hint, which was the true one, is unchanged",
    async () => {
      assert.match(
        await src("landlord-pages.tsx"),
        /<small>Shown publicly in your listing\.<\/small>/,
      );
    },
  );

  await t.test("nothing new is claimed about the map", () => {
    // Gate B1. The clause about the map is the owner's and is byte-identical;
    // this asserts only that this round added no second claim about it.
    //
    // The first version of this assertion ran the sentence split over the
    // WHOLE FILE and matched `map.current`, `L.map(container.`, `map.remove()`
    // and nine other identifiers, because "." ends a sentence and also
    // dereferences a ref. It failed loudly, which is the only reason it is
    // right now. Scope it to the help paragraph, which is the only prose here.
    const help = page.slice(
      page.indexOf('id="pin-picker-help"'),
      page.indexOf("</p>", page.indexOf('id="pin-picker-help"')),
    );
    // And a JSX {/* ... */} block now sits inside this <p>, so the second
    // version of this matched my own comment arguing that it claims nothing
    // new about the map. Line-prefix stripping cannot see a block comment's
    // middle lines; this removes the block whole.
    const prose = help
      .slice(help.indexOf(">") + 1)
      .replace(/\s+/g, " ")
      .trim();
    const sentences = (prose.match(/[^.;]*\bmap\b[^.;]*[.;]/g) ?? []).map((s) =>
      s.trim(),
    );
    assert.deepEqual(sentences, [
      "Click the map where this home is.",
      "Every listing needs one: the map shows only homes that have been pinned, and it is how most students start looking.",
    ]);
  });
});
