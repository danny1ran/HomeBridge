// My plan and Make my plan: fee figures quoted from the data files, the
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  anchorFee,
  feeFigures,
  formatAmount,
  residenceSummary,
} from "../client/src/features/myplan/fees";
import {
  parseProgress,
  readProgress,
  progressKey,
} from "../client/src/features/myplan/plan-progress";
import { UNIVERSITIES } from "../client/src/uni/universities";
import { parsePlanContext } from "../client/src/uni/plan-context";
import type { UniversityData } from "../client/src/uni/types";

const read = (id: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../client/src/data/universities/${id}.json`, import.meta.url),
      "utf8",
    ),
  ) as UniversityData;

test("fee figures keep the period the official page states", () => {
  assert.deepEqual(
    feeFigures(
      "Double $9,336; Single $11,002 per 8-month academic year (Fall/Winter), 2026-27",
    ),
    [
      { amount: 9336, period: "year8" },
      { amount: 11002, period: "year8" },
    ],
  );
  assert.deepEqual(
    feeFigures(
      "Bachelor $1,538; 1-Bedroom $1,848 per month, heat/hydro/water included",
    ),
    [
      { amount: 1538, period: "month" },
      { amount: 1848, period: "month" },
    ],
  );
  // Per-term amounts are skipped; the 8-month totals in brackets are kept.
  assert.deepEqual(
    feeFigures(
      "2026/27: single $4,600 per term ($9,200 for 8 months); double $4,127 per term ($8,254).",
    ),
    [
      { amount: 9200, period: "year8" },
      { amount: 8254, period: "year8" },
    ],
  );
  // Fees, deposits and instalment tables are never quoted as a price.
  assert.deepEqual(
    feeFigures(
      "$957.62/month - $1,477.20/month; $350 application fee; $1,650 confirmation deposit",
    ),
    [
      { amount: 957.62, period: "month" },
      { amount: 1477.2, period: "month" },
    ],
  );
  assert.deepEqual(
    feeFigures("Rent per installment (4 installments): $3,971.36 (1st)"),
    [],
  );
  assert.deepEqual(
    feeFigures(
      "$10,600.00 (8-month academic year; plus $45.00 non-refundable Health and Wellbeing Fee)",
    ),
    [{ amount: 10600, period: "year8" }],
  );
  assert.deepEqual(feeFigures(null), []);
});

test("every quoted anchor appears word for word in its residence's fee text", () => {
  for (const u of UNIVERSITIES) {
    const data = read(u.id);
    for (const level of ["undergrad", "masters", "phd", "exchange"] as const) {
      const { forLevel, anchor } = residenceSummary(data, level);
      if (!anchor) continue;
      assert.ok(
        forLevel.includes(anchor.residence),
        `${u.id} ${level}: anchor residence is for the level`,
      );
      const text = anchor.residence.fee_text ?? "";
      const plain = formatAmount(anchor.amount).replace(".00", "");
      assert.ok(
        text.replace(/\.00\b/g, "").includes(plain),
        `${u.id} ${level}: ${plain} is in "${text.slice(0, 60)}"`,
      );
      assert.ok(
        anchor.residence.source_url,
        `${u.id} ${level}: anchor has a source`,
      );
    }
  }
});

test("levels with no residence get no anchor, and grads see a monthly figure first", () => {
  const tmu = read("tmu");
  assert.equal(residenceSummary(tmu, "masters").forLevel.length, 0);
  assert.equal(residenceSummary(tmu, "exchange").anchor, null);
  // TMU publishes instalments only: residences exist, but no single figure.
  assert.ok(residenceSummary(tmu, "undergrad").forLevel.length > 0);
  assert.equal(residenceSummary(tmu, "undergrad").anchor, null);
  const york = read("york");
  assert.equal(
    anchorFee(residenceSummary(york, "masters").forLevel, "masters")?.period,
    "month",
  );
  assert.equal(residenceSummary(york, "undergrad").anchor?.period, "year8");
});

test("formatAmount writes CAD the house way", () => {
  assert.equal(formatAmount(9072), "$9,072");
  assert.equal(formatAmount(957.62), "$957.62");
  assert.equal(formatAmount(10600), "$10,600");
});

test("plan progress keeps only ticks it understands", () => {
  assert.equal(progressKey("york"), "rabbitnest-plan-progress:york");
  assert.deepEqual(
    parseProgress(JSON.stringify({ v: 1, done: { live: true, scam: true } })),
    { live: true, scam: true },
  );
  assert.deepEqual(
    parseProgress(
      JSON.stringify({ v: 1, done: { live: "yes", "<script>": true } }),
    ),
    {},
  );
  assert.deepEqual(
    parseProgress(JSON.stringify({ v: 2, done: { live: true } })),
    {},
  );
  assert.deepEqual(parseProgress("not json"), {});
  assert.deepEqual(parseProgress(null), {});
});

test("the saved plan keeps a budget and room type only when they make sense", () => {
  const ok = parsePlanContext(
    JSON.stringify({
      v: 1,
      uniId: "york",
      level: "undergrad",
      month: "2027-01-01",
      budget: 1200,
      room: "Studio",
    }),
  );
  assert.equal(ok.budget, 1200);
  assert.equal(ok.room, "Studio");
  const bad = parsePlanContext(
    JSON.stringify({ v: 1, uniId: "york", budget: -5, room: "Castle" }),
  );
  assert.equal(bad.budget, null);
  assert.equal(bad.room, null);
  const older = parsePlanContext(
    JSON.stringify({ v: 1, uniId: "mcmaster", level: null, month: null }),
  );
  assert.equal(older.uniId, "mcmaster");
  assert.equal(older.budget, null, "plans saved before the filter still open");
});

test("blocked storage gives the same empty record every read (no render loop)", () => {
  // Node has no localStorage, which is what a blocked browser looks like here.
  assert.equal(readProgress("york"), readProgress("york"));
  assert.deepEqual(readProgress("york"), {});
});
