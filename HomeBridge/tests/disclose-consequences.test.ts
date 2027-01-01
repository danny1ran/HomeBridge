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
import { after } from "node:test";
import { createElement as h, type ReactElement } from "react";
import { render, client, closeDom } from "./dom-harness";
import { renderPage, visibleText } from "./rendered-text";

/* One jsdom document is opened lazily by the first render in this file and the
   process cannot exit while it is open. */
after(() => closeDom());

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
  // THE REPAIR. This whole block read notices-page.tsx as text and sliced it
  // with indexOf on "</p>", which is not a sentence, not a reader and not even
  // a reliable boundary: a nested element inside the subtitle moves it. Two of
  // its patterns carried `\s*\n?\s*`, which is the tell that the pin was
  // tracking where prettier put the line break. One of them searched for the
  // literal string "comes off the\n          site", ten spaces of indentation
  // included, so a single tab-width change in this component would have turned
  // "the subtitle dropped" red while the subtitle said exactly what it says
  // now.
  //
  // Rendered instead. The page mounts with no notices, which is the state
  // where both sentences are on screen at once, and that is the state the
  // comparison is about.
  const view = await renderPage("notices-page.tsx", "NoticesPage", "/notices");
  const said = visibleText(view);
  t.after(() => view.cleanup());

  // RE-ANCHORED BY RN-BOTHROLES, and the reason is the reason RN-WHOACTED
  // wrote down about a different pin: a word-for-word pin guards a string and
  // a string can be false. `said.includes("When the other person books,
  // cancels or completes")` was GREEN for as long as that sentence promised a
  // student a notice of a booking she can never be sent, because
  // book_viewing() addresses booking_confirmed to the landlord alone. The pin
  // did not see it and could not: it asserted the wording the defect was
  // written in. What is asserted now is the claim, per role, against the
  // migrations that decide it. This is the THIRD pin in three rounds to hold a
  // false sentence in place, and it is the strongest argument this project has
  // for assertion by relation.
  await t.test("it no longer promises a feed of your own actions", () => {
    assert.equal(
      said.includes("When a viewing is booked, cancelled, completed"),
      false,
      "add_notice() never records an actor's own action for the actor",
    );
    // The rendered arm is the student's, because AuthProvider has no profile
    // in this harness and the page defaults to her the way the dashboard, the
    // record and the appointments page all default to her.
    assert.ok(
      /the owner (?:cancels|takes|marks)/.test(said),
      said.slice(0, 400),
    );
    // And it must not promise HER the two kinds that are addressed to him.
    assert.equal(
      /\b(?:somebody|someone|a student|the other person) books\b/i.test(said),
      false,
      "a student is told nothing when a viewing is booked: book_viewing() addresses that notice to the landlord and add_notice() drops the actor's own copy",
    );
  });

  await t.test("it points at the page that does hold your own actions", () => {
    assert.ok(said.includes("What you do yourself is in your record, not here."));
  });

  await t.test("the empty state names the same events as the subtitle", async () => {
    // Both halves are taken from the rendered page and split on the empty
    // state's own first words, so neither boundary is a tag.
    const split = said.indexOf("You will be told here");
    assert.notEqual(split, -1, "the empty state is not rendered");
    const subtitle = said.slice(0, split);
    const empty = said.slice(split);
    // The defect an earlier change logged as 3.2(f): four events in one
    // sentence and three in the other, forty pixels apart. Both must name all
    // of them. Whitespace is already flattened, so this is the fact and not
    // the layout of the file.
    // The three a STUDENT can actually be sent, which is what this harness
    // renders. Each is the event and not the sentence it sits in, so a reword
    // that keeps the fact stays green and a dropped event goes red.
    for (const event of [
      "cancels your viewing",
      "marks one completed",
      "off the site",
    ]) {
      assert.ok(subtitle.includes(event), `the subtitle dropped: ${event}`);
      assert.ok(empty.includes(event), `the empty state dropped: ${event}`);
    }
    // The owner's arm is in the file and not on this screen, so it is checked
    // where it lives. Both of his sentences must name a booking, and neither
    // may promise him a completion or a home coming off the site: the first is
    // addressed to the student by complete_booking() and the second skips him
    // by "b.student_id is distinct from auth.uid()".
    const page = await src("notices-page.tsx");
    const ownerArms = page
      .split("\n")
      .filter((l) => /books a viewing at one of your listings/.test(l));
    assert.equal(
      ownerArms.length,
      2,
      "the owner has an arm in the subtitle and one in the empty state, or he is being shown the student's",
    );
    for (const arm of ownerArms) {
      assert.equal(
        /completed|off the site|due to visit/.test(arm),
        false,
        `an owner is promised something addressed to the student: ${arm.trim()}`,
      );
    }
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

  // THE REPAIR, and this was the worst pin of the nineteen.
  //
  // A sub-test here asserted that thread-page.tsx contains the no-filter
  // sentence, contains the characters `aria-describedby`, and contains the
  // characters `id="thread-no-filter"`. It was named "and its wiring are where
  // they were" and it could not see the wiring at all: three independent
  // string searches in one file cannot tell whether the description points at
  // the id, and a description that points at an id which is not rendered is
  // silence for the reader it exists for.
  //
  // tests/thread-page-rendered.test.ts now resolves the box's
  // aria-describedby against the rendered document and asserts that every id
  // in it is present and that one of them carries the sentence. That is the
  // fact. Removed here.

  // THE SECOND REPAIR, BY RN-RESIDUES, AND IT IS THE SAME FAULT AS THE ONE
  // ABOVE. This asserted the booking step's disclosure BYTE FOR BYTE, to say
  // that an earlier round had modelled its own wording on it and must not have
  // edited it. What it actually did was hold a false sentence in place: it
  // read "and shows you theirs", which is a claim about the owner's name and
  // address, and the confirmation step holds no field that could know whether
  // 013 has replaced them, and "shows the owner your full name and email
  // address", which 013 makes false about the reader herself. The pin went
  // green for as long as the sentence stayed wrong and would have reddened the
  // moment it was put right, which is the opposite of a guard.
  //
  // What this test is FOR is that the step still carries a disclosure at all,
  // so that is what it asks. WHICH disclosure, on both arms and against 013,
  // is card-truth.test.ts's "each side is told what the other can see", which
  // is where the claim belongs: that file already holds the owner's half of
  // the same sentence.
  await t.test("the booking step still makes its own disclosure", async () => {
    const page = await src("public-pages.tsx");
    const at = page.indexOf('<div className="confirmation">');
    assert.ok(at > 0, "the confirmation step moved");
    const block = page.slice(at, page.indexOf("Confirm reservation", at));
    assert.match(
      block,
      /Confirming shows the owner/,
      "the confirmation step stopped saying what confirming does",
    );
    assert.ok(
      /\bemail address\b/.test(block) &&
        /30 days after the viewing ends/.test(block),
      "the confirmation step stopped naming what is shown or for how long",
    );
  });
});

test("the pin picker no longer says a published address is withheld", async (t) => {
  // THE REPAIR, and the history under it is the argument for rendering.
  //
  // Three successive versions of the assertions below failed on artefacts of
  // reading the file rather than the page, and every one of them is written
  // down in the comments this replaces:
  //   1. the sentence split ran over the whole file and matched
  //      `map.current`, `L.map(container.` and `map.remove()`, because "."
  //      both ends a sentence and dereferences a ref;
  //   2. uncommented() stripped the line a JSX block comment OPENS on and left
  //      its body behind, so the assertion matched a comment arguing about the
  //      very claim it was checking for;
  //   3. scoping by indexOf('</p>') put the boundary on a tag, which a nested
  //      element inside the paragraph moves.
  // None of those three faults exists in a rendered paragraph: text nodes are
  // text, comments are not rendered at all, and the paragraph's boundary is
  // the element.
  //
  // TWO THINGS THIS HARNESS NEEDS, both written down rather than hidden:
  //   - Leaflet reads `window` at MODULE SCOPE, so importing pin-picker.tsx
  //     before the harness has installed a document throws "window is not
  //     defined" before React is involved. The trivial render below opens the
  //     document first. That is an ordering requirement of the harness and not
  //     a defect in the product.
  //   - jsdom implements no ResizeObserver, so the map throws on mount. It is
  //     stubbed the way dom-harness.ts stubs Element.scrollTo and with the
  //     same warning: NOTHING HERE CAN ASSERT THAT ANY MAP DREW, that any pin
  //     appeared, or that any resize was observed. This test is about the
  //     words beside the map, which is what it was always about.
  (globalThis as unknown as Record<string, unknown>).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  await render(h("div", null, "open the document before Leaflet is imported"));
  const { PinPicker } = await client<{
    PinPicker: (p: { city: string }) => ReactElement | null;
  }>("pin-picker.tsx");
  const view = await render(h(PinPicker, { city: "Hamilton" }));
  t.after(() => view.cleanup());
  const help = view.root.querySelector("#pin-picker-help");
  assert.ok(help, "the pin picker renders no help text at all");
  const prose = (help.textContent ?? "").replace(/\s+/g, " ").trim();

  await t.test("the false half-sentence is gone", () => {
    assert.equal(
      prose.includes("Students see the pin, not an exact street number"),
      false,
      "GET /api/properties returns address in full; this told owners otherwise",
    );
  });

  await t.test("and what replaced it says where the address goes", () => {
    assert.ok(
      prose.includes(
        "the address you typed above is shown in full on your listing",
      ),
      prose,
    );
  });

  await t.test(
    "the Address field's hint, which was the true one, is unchanged",
    async () => {
      // Still a source read. landlord-pages.tsx's form needs a signed-in
      // owner and a listing to edit, and standing that up is a round of its
      // own; this is named in ROUND-PINS2.md as one of the ones left.
      assert.match(
        await src("landlord-pages.tsx"),
        /<small>Shown publicly in your listing\.<\/small>/,
      );
    },
  );

  await t.test("nothing new is claimed about the map", () => {
    // Gate B1. The clause about the map is the owner's and is byte-identical;
    // this asserts only that no second claim about it has been added.
    const sentences = (prose.match(/[^.;]*\bmap\b[^.;]*[.;]/g) ?? []).map((x) =>
      x.trim(),
    );
    assert.deepEqual(sentences, [
      "Click the map where this home is.",
      "Every listing needs one: the map shows only homes that have been pinned, and it is how most students start looking.",
    ]);
  });
});
