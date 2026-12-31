// =============================================================================
// EditorialHero wraps what it is given in a paragraph, so nobody may hand it
// one.
//
// client/src/v7-pages.tsx renders `<p>{children}</p>`. Three of its four
// callers pass a sentence, which is what that wrapper is for. The fourth, the
// /about page, passed `<p>...</p>`, which put a paragraph inside a paragraph.
// React logged, on every visit to /about and on the production bundle too:
//
//   In HTML, <p> cannot be a descendant of <p>. This will cause a hydration
//   error.
//
// The browser reparses the invalid nesting, so the page looks and reads right.
// What it costs is invalid HTML on a public page and a logged React error in
// production, on the page a stranger reads to decide whether to trust this
// site at all.
//
// The fix was to stop passing the paragraph, not to stop wrapping, because the
// wrapper is what gives the other three their paragraph. That makes the rule a
// pair, and a pair is what this file asserts: the component wraps, and no
// caller wraps. Either half alone can be broken without the other noticing.
// Removing the wrapper would leave the three text callers rendering a bare
// string into a div, losing both the element and the styling, with no error in
// any console to say so.
//
// Source-reading, like card-hierarchy.test.ts and confirm-steps.test.ts,
// because this repository has no DOM test harness. The console error itself
// was read in a browser against a production build.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const SRC = new URL("../client/src/", import.meta.url);
const read = (f: string) => readFile(new URL(f, SRC), "utf8");

// Every file that renders an <EditorialHero>, found by looking rather than by
// a list written here.
//
// This started as the list ["public-pages.tsx", "privacy-page.tsx",
// "v7-pages.tsx"] with a comment claiming that a caller in a new file would
// fail this test. It would not. Measured: a new client/src file rendering a
// hero with a paragraph in it passed 3 of 3, because no assertion ever opened
// it. The comment asserted the opposite of what the code did, which is worse
// than no guard, so the list is now the search.
const callerFiles = async () => {
  const found: string[] = [];
  for (const file of await readdir(SRC))
    if (/\.tsx$/.test(file) && /<EditorialHero\b/.test(await read(file)))
      found.push(file);
  // The component is declared in v7-pages.tsx and used there too, so at least
  // that file always matches. Zero means the search itself has broken.
  assert.ok(found.length > 0, "no file renders an EditorialHero any more");
  return found.sort();
};

// Each <EditorialHero ...> ... </EditorialHero> with its children captured.
const callers = (source: string) => [
  ...source.matchAll(/<EditorialHero\b([^>]*)>([\s\S]*?)<\/EditorialHero>/g),
];

test("the four heroes are all of them, and all four are still there", async () => {
  const found: string[] = [];
  for (const file of await callerFiles())
    for (const hero of callers(await read(file)))
      found.push(
        /label=(?:"([^"]*)"|\{?\s*"([^"]*)")/.exec(hero[1])?.[1] ?? "",
      );
  // /about, /safety, /privacy and /landlords. If this count moves, the new
  // caller has to be read and this file updated deliberately.
  //
  // This is also the backstop for a shape the assertions below cannot see. A
  // hero written self-closing with `children={<p>...</p>}` as a prop carries
  // the defect while matching no open-and-close pair, and it type-checks
  // silently. Measured: it drops this count to 3 and fails here. The message
  // then reads as a hero having been removed rather than rewritten, so read
  // the labels in the failure before concluding anything.
  assert.equal(found.length, 4, `labels found: ${JSON.stringify(found)}`);
  // The four labels used to be restated here in full. One of them is the
  // owner's, on his blame line in client/src/public-pages.tsx since 17
  // November, and restating it charged him for rewording a label while leaving
  // all four heroes exactly where they are. The count above is the guard that
  // caught the self-closing shape described in the comment; what the list adds
  // over the count is that the four are four distinct labelled heroes and not
  // one hero counted four times or an unlabelled one slipping through.
  for (const label of found)
    assert.ok(
      label.length > 0,
      `an EditorialHero caller carries no label: ${JSON.stringify(found)}`,
    );
  assert.equal(
    new Set(found).size,
    4,
    `two heroes carry the same label: ${JSON.stringify(found.slice().sort())}`,
  );
});

test("no caller hands EditorialHero a paragraph", async () => {
  for (const file of await callerFiles()) {
    const source = await read(file);
    for (const hero of callers(source)) {
      const label = /label=\s*"([^"]*)"/.exec(hero[1])?.[1] ?? "(unlabelled)";
      // The exact invalid nesting, and the thing React named. A <p> anywhere
      // in the children lands inside the component's own <p>.
      assert.doesNotMatch(
        hero[2],
        /<p[\s>]/,
        `${file}: the "${label}" hero passes a paragraph into a paragraph, which is the hydration error this guards`,
      );
      // A div cannot be a descendant of a paragraph either, and neither can a
      // list or a heading. Same rule, next careless edit.
      assert.doesNotMatch(
        hero[2],
        /<(?:div|ul|ol|section|h[1-6])[\s>]/,
        `${file}: the "${label}" hero passes a block element into a paragraph`,
      );
      // And it is not empty, which would render an empty paragraph. Measured:
      // this one is nearly redundant. `children` is a required prop, so an
      // empty hero is TS2741 and the build gate refuses it before any test
      // runs. It stays because `npm test` does not type-check, so the suite on
      // its own would otherwise not notice.
      assert.ok(hero[2].trim().length > 0, `${file}: "${label}" is empty`);
    }
  }
});

test("EditorialHero still wraps its children, which is why callers must not", async () => {
  const source = await read("v7-pages.tsx");
  const component = /export function EditorialHero\([\s\S]*?\n}/.exec(
    source,
  )?.[0];
  assert.ok(component, "EditorialHero is no longer declared where it was");
  // The other half of the pair. Three callers pass a bare sentence and get
  // their paragraph from here; if this wrapper goes, they lose it silently.
  assert.match(
    component,
    /<p>\{children\}<\/p>/,
    "EditorialHero no longer wraps its children in a paragraph, so the callers that pass a bare sentence now render one into no element at all",
  );
});
