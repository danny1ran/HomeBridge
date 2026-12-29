// =============================================================================
// The installation instructions have to name every migration, and the only way
// to keep them honest is to count the files.
//
// This is the root cause and not a symptom. README.md listed seven migration
// files and stopped at 007_contact_retention.sql; START-HERE.md said "001
// through 007". There are nineteen files. So a person installing this product
// by following its own instructions built a database missing twelve of them,
// including 005_owner_ads.sql, and then could not publish a listing at all,
// because the listing form sends columns that file adds.
//
// Nobody wrote a wrong instruction. The instruction was right when 007 was the
// last file, and then eleven migrations were added over the following days and
// the two documents were never part of the change. An enumerated list in prose
// has no way to notice that, which is why the assertions below are against the
// directory and not against a list written down here as well. A twentieth
// migration fails this file until both documents are updated.
//
// It also asserts that both documents account for the two files that share the
// number 005, because the count and the highest number disagree by one only
// for that reason, and a reader who assumes the files run 001 to 018 with no
// gaps applies eighteen of the nineteen and gets the defect above.
// =============================================================================
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const doc = (f: string) =>
  readFile(new URL(`../${f}`, import.meta.url), "utf8");
const DOCS = ["README.md", "START-HERE.md"];

const migrations = async () =>
  (await readdir(new URL("../supabase/migrations", import.meta.url)))
    .filter((f) => f.endsWith(".sql"))
    .sort();

// The documents are written for a person, so they say "nineteen" and not "19".
const WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
  "twenty-one",
  "twenty-two",
  "twenty-three",
  "twenty-four",
  "twenty-five",
];

test("both documents say how many migrations there are, and are right", async () => {
  const files = await migrations();
  const word = WORDS[files.length];
  assert.ok(word, `add ${files.length} to WORDS`);
  for (const name of DOCS) {
    const text = (await doc(name)).toLowerCase();
    // The count is the tripwire. It cannot be kept accurate by accident, and
    // it is what makes adding a migration without touching these documents a
    // failing test rather than a silent install defect.
    assert.match(
      text,
      new RegExp(`\\b${word}\\b`),
      `${name} does not say there are ${word} (${files.length}) migrations, so a reader cannot tell whether the list they are following is complete`,
    );
  }
});

test("both documents name the last migration, so neither stops part way", async () => {
  const files = await migrations();
  const last = files[files.length - 1];
  for (const name of DOCS) {
    const text = await doc(name);
    assert.ok(
      text.includes(last),
      `${name} never names ${last}, which is the last migration. This is exactly how it broke before: the instructions named 001 to 007 while the directory had reached 018.`,
    );
  }
});

test("both documents tell the reader to apply every file, not a list of them", async () => {
  for (const name of DOCS) {
    const text = await doc(name);
    assert.match(
      text,
      // `**` because README.md emphasises the word "every", which is the word
      // doing the work. The markers are part of the prose, not of the claim.
      /\*{0,2}every\*{0,2} file in [`[]?supabase\/migrations/i,
      `${name} should send the reader to the directory rather than to a list in prose, because a list in prose is what went stale`,
    );
  }
});

test("both documents account for the two migrations numbered 005", async () => {
  const files = await migrations();
  const numbers = files.map((f) => f.slice(0, 3));
  const duplicated = [
    ...new Set(numbers.filter((n, i) => numbers.indexOf(n) !== i)),
  ];
  // The number is the owner's and is not renumbered here. What the documents
  // owe the reader is that it exists, since a migration tool keyed on the
  // number alone records one of the pair and skips the other.
  assert.deepEqual(duplicated, ["005"]);
  for (const name of DOCS) {
    const text = await doc(name);
    assert.match(
      text,
      /numbered 005|two that are numbered/i,
      `${name} does not warn that two migrations share the number 005`,
    );
    for (const file of files.filter((f) => f.startsWith("005")))
      assert.ok(text.includes(file), `${name} never names ${file}`);
  }
});

test("no document names a migration that does not exist", async () => {
  const files = new Set(await migrations());
  for (const name of DOCS) {
    const text = await doc(name);
    for (const [, named] of text.matchAll(/\b(\d{3}_[a-z0-9_]+\.sql)\b/g))
      assert.ok(
        files.has(named),
        `${name} tells the reader to apply ${named}, which is not in supabase/migrations`,
      );
  }
});
