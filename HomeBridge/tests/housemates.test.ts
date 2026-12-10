// Housemates (sample only): scoring, the sample data rules, and a source scan
// that nothing in the feature talks to the network or stores outside the one
// allowed key. Copied from annontrix/upstream-sync without the campus guide,
// group times and sample chat, which this branch does not use.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  PROFILE_STORAGE_KEY,
  WEIGHTS,
  arrivalPoints,
  budgetPoints,
  compatibility,
  languagePoints,
  levelPoints,
  matchLabel,
  monthGap,
  rankMatches,
  sanitizeStore,
  type HousemateProfile,
  type SampleProfile,
} from "../client/src/features/housemates/compatibility";
import {
  SAMPLE_PROFILES,
  initials,
  samplesFor,
} from "../client/src/features/housemates/sample-profiles";
import { UNI_IDS } from "../client/src/uni/universities";

const me: HousemateProfile = {
  name: "An",
  level: "masters",
  arrival: "2027-09",
  budgetMin: 900,
  budgetMax: 1200,
  sleep: "early",
  cooking: "most-days",
  guests: "rarely",
  quiet: "22",
  smoking: "no",
  clean: "tidy",
  languages: ["Vietnamese", "English"],
  lookingFor: "together",
};
const twin: SampleProfile = {
  ...me,
  id: "york-99",
  uni: "york",
  name: "Twin",
  from: "Vietnam",
  city: "Hà Nội",
  zone: "Asia/Ho_Chi_Minh",
  level: "masters",
  arrival: "2027-09",
  studies: "Testing",
  about: "Same as you.",
};

test("weights add up to 100", () => {
  assert.equal(
    Object.values(WEIGHTS).reduce((a, b) => a + b, 0),
    100,
  );
});

test("an identical profile scores 100 with every part at its maximum", () => {
  const c = compatibility(me, twin);
  assert.equal(c.score, 100);
  assert.equal(c.label, "Lots in common");
  for (const p of c.parts) assert.equal(p.points, p.max, p.id);
  assert.equal(c.smokingClash, false);
  assert.ok(c.habits.every((h) => h.match === 1));
});

test("the parts always add up to the score and stay in range", () => {
  for (const id of UNI_IDS)
    for (const s of samplesFor(id)) {
      const c = compatibility(me, s);
      assert.equal(
        c.parts.reduce((a, p) => a + p.points, 0),
        c.score,
        s.id,
      );
      assert.ok(c.score >= 0 && c.score <= 100);
      for (const p of c.parts)
        assert.ok(p.points >= 0 && p.points <= p.max, `${s.id} ${p.id}`);
      assert.equal(c.label, matchLabel(c.score));
    }
});

test("opposite habits and a smoking clash score low and say so", () => {
  const opposite: SampleProfile = {
    ...twin,
    sleep: "late",
    cooking: "rarely",
    guests: "often",
    quiet: "00",
    smoking: "yes",
    clean: "relaxed",
    budgetMin: 2000,
    budgetMax: 2400,
    arrival: "2028-05",
    level: "undergrad",
    languages: ["Spanish"],
  };
  const c = compatibility(me, opposite);
  assert.equal(c.parts.find((p) => p.id === "habits")!.points, 0);
  assert.equal(c.parts.find((p) => p.id === "budget")!.points, 0);
  assert.equal(c.parts.find((p) => p.id === "languages")!.points, 0);
  assert.equal(c.smokingClash, true);
  assert.ok(c.score < 40, String(c.score));
  assert.equal(c.label, "Quite different");
});

test("budget overlap is graded and explained", () => {
  assert.equal(budgetPoints(900, 1200, 900, 1200).points, 25);
  const half = budgetPoints(900, 1200, 1050, 1350);
  assert.ok(half.points > 15 && half.points < 25, String(half.points));
  assert.match(half.detail, /\$1,050 to \$1,200/);
  assert.equal(budgetPoints(900, 1000, 1050, 1200).points, 8);
  assert.equal(budgetPoints(900, 1000, 1200, 1400).points, 4);
  assert.equal(budgetPoints(500, 600, 1500, 1800).points, 0);
  // Order of min and max doesn't matter.
  assert.equal(budgetPoints(1200, 900, 900, 1200).points, 25);
});

test("arrival, level and language parts", () => {
  assert.equal(monthGap("2027-09", "2027-09"), 0);
  assert.equal(monthGap("2026-12", "2027-01"), 1);
  assert.equal(monthGap(null, "2027-01"), null);
  assert.equal(arrivalPoints("2027-09", "2027-09").points, 15);
  assert.equal(arrivalPoints("2027-08", "2027-09").points, 10);
  assert.equal(arrivalPoints("2027-07", "2027-09").points, 5);
  assert.equal(arrivalPoints("2027-01", "2027-09").points, 0);
  assert.equal(arrivalPoints(null, "2027-09").points, 7);
  assert.equal(levelPoints("phd", "phd").points, 10);
  assert.equal(levelPoints("masters", "phd").points, 7);
  assert.equal(levelPoints("exchange", "undergrad").points, 5);
  assert.equal(levelPoints("undergrad", "phd").points, 3);
  assert.equal(levelPoints(null, "phd").points, 5);
  assert.equal(
    languagePoints(["vietnamese", "English"], ["Vietnamese", "English"]).points,
    10,
  );
  assert.equal(languagePoints(["English"], ["Hindi", "English"]).points, 6);
  assert.equal(languagePoints(["French"], ["Hindi"]).points, 0);
});

test("ranking puts the best match first and leaves blocked people out", () => {
  const list = rankMatches(me, samplesFor("york"));
  for (let i = 1; i < list.length; i++)
    assert.ok(list[i - 1]!.match.score >= list[i]!.match.score);
  const blocked = rankMatches(
    me,
    samplesFor("york"),
    new Set([list[0]!.sample.id]),
  );
  assert.equal(blocked.length, list.length - 1);
  assert.ok(!blocked.some((m) => m.sample.id === list[0]!.sample.id));
});

test("sample profiles: 8 to 12 per university, diverse, and fictional in shape", () => {
  const ids = new Set<string>();
  for (const id of UNI_IDS) {
    const list = SAMPLE_PROFILES[id];
    assert.ok(list.length >= 8 && list.length <= 12, `${id}: ${list.length}`);
    const countries = new Set(list.map((s) => s.from));
    assert.ok(countries.has("Vietnam"), `${id} has a Vietnamese student`);
    assert.ok(countries.has("India"), `${id} has an Indian student`);
    assert.ok(countries.size >= 6, `${id} countries ${countries.size}`);
    for (const s of list) {
      assert.equal(s.uni, id);
      assert.ok(!ids.has(s.id), `unique ${s.id}`);
      ids.add(s.id);
      assert.match(s.id, /^[a-z]+-\d{2}$/);
      // First names only, no contact details or addresses anywhere in the text.
      assert.ok(
        !/\s/.test(s.name.replace(/-/g, "")),
        `one name only: ${s.name}`,
      );
      const text = JSON.stringify(s);
      assert.ok(
        !/@|https?:|www\.|\+?\d[\d\s().-]{7,}\d/.test(
          text
            .replace(/"(budgetMin|budgetMax)":\d+/g, "")
            .replace(/\d{4}-\d{2}/g, ""),
        ),
        `no contact details: ${s.id}`,
      );
      assert.ok(
        !/\b\d+\s+[A-Z][a-z]+\s+(St|Street|Ave|Avenue|Rd|Road|Blvd|Dr|Drive)\b/.test(
          text,
        ),
        `no street address: ${s.id}`,
      );
      assert.ok(s.budgetMin < s.budgetMax);
      assert.match(s.arrival, /^\d{4}-\d{2}$/);
      assert.ok(new Intl.DateTimeFormat("en-US", { timeZone: s.zone }));
    }
  }
  assert.equal(initials("Ji-woo"), "JW");
  assert.equal(initials("Linh"), "L");
});

test("the store is sanitised: unknown keys and bad values are dropped", () => {
  const s = sanitizeStore({
    v: 1,
    profile: {
      name: " Minh ",
      sleep: "never",
      budgetMin: -5,
      languages: ["English", 3],
    },
    hi: { "york-01": "accepted", bad: "waiting", "york-02": "yes" },
    blocked: ["york-03", "<script>"],
    reported: "x",
    extra: 1,
  });
  assert.equal(s.profile?.name, "Minh");
  assert.equal(s.profile?.sleep, "middle");
  assert.equal(s.profile?.budgetMin, 800);
  assert.deepEqual(s.profile?.languages, ["English"]);
  assert.deepEqual(s.hi, { "york-01": "accepted" });
  assert.deepEqual(s.blocked, ["york-03"]);
  assert.deepEqual(s.reported, []);
  assert.equal(sanitizeStore(null).profile, null);
});

// ---------- Privacy scan ----------

function sources(dir: string): [string, string][] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? sources(path.join(dir, e.name))
        : /\.(tsx?|css)$/.test(e.name)
          ? [
              [
                path.join(dir, e.name),
                fs.readFileSync(path.join(dir, e.name), "utf8"),
              ] as [string, string],
            ]
          : [],
    );
}

test("housemates makes no network calls of its own", () => {
  const files = sources(path.resolve("client/src/features/housemates"));
  assert.ok(files.length >= 3);
  for (const [file, text] of files) {
    assert.ok(
      !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|navigator\.share|supabase/i.test(
        text,
      ),
      `${file} has a network call`,
    );
    assert.ok(
      !/\bsessionStorage\b|indexedDB|document\.cookie/.test(text),
      `${file} uses other storage`,
    );
  }
});

test("housemates stores only under its one key", () => {
  assert.equal(PROFILE_STORAGE_KEY, "rabbitnest-housemate-profile");
  const files = sources(path.resolve("client/src/features/housemates"));
  for (const [file, text] of files) {
    const calls = [
      ...text.matchAll(
        /localStorage\.(setItem|getItem|removeItem)\(\s*([^,)]+)/g,
      ),
    ];
    for (const c of calls)
      assert.equal(c[2]!.trim(), "PROFILE_STORAGE_KEY", `${file}: ${c[0]}`);
  }
});
