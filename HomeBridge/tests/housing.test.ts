// The housing area: reading official residence fees without inventing
// anything, the housing page's residence rows and nearest homes.
import { test } from "node:test";
import assert from "node:assert/strict";
import york from "../client/src/data/universities/york.json";
import uoft from "../client/src/data/universities/uoft.json";
import mcmaster from "../client/src/data/universities/mcmaster.json";
import waterloo from "../client/src/data/universities/waterloo.json";
import tmu from "../client/src/data/universities/tmu.json";
import type { UniversityData } from "../client/src/uni/types";
import { residencesFor } from "../client/src/uni/data";
import {
  filterHomes,
  filterText,
  kmText,
  nearestHomes,
  residenceRows,
  walkMinutes,
} from "../client/src/features/housing/campus-housing";
import {
  anchorFee,
  feeIncludesMealPlan,
} from "../client/src/features/myplan/fees";
import { demoProperties } from "../shared/demo";
import { UNIVERSITIES } from "../client/src/uni/universities";
const res = (data: UniversityData, name: string) => {
  const r = data.residences.find((x) => x.name === name);
  assert.ok(r, `missing residence ${name}`);
  return r!;
};
const ALL = [
  york,
  uoft,
  mcmaster,
  waterloo,
  tmu,
] as unknown as UniversityData[];
const Y = york as unknown as UniversityData;
const U = uoft as unknown as UniversityData;
const T = tmu as unknown as UniversityData;

// ---------- Fees ----------

test("the meal plan counts as included only when the fee text says so", () => {
  assert.equal(
    feeIncludesMealPlan(res(U, "Chestnut Residence").fee_text),
    true,
  );
  assert.equal(
    feeIncludesMealPlan(res(Y, "Bethune Residence (traditional)").fee_text),
    false,
  );
});

test("the anchor picks the cheapest residence for the level, never another level's", () => {
  const masters = anchorFee(residencesFor(Y, "masters"), "masters");
  assert.equal(
    masters?.residence.name,
    "York Apartments: Assiniboine Road Apartments",
  );
  const undergrad = anchorFee(residencesFor(Y, "undergrad"), "undergrad");
  assert.equal(undergrad?.residence.name, "Founders Residence");
  assert.equal(
    anchorFee(residencesFor(T, "exchange"), "exchange"),
    null,
    "TMU lists no exchange residence",
  );
});

test("residence rows: level only, cheapest quoted figure first, walk is a positive estimate", () => {
  for (const data of ALL) {
    for (const level of ["undergrad", "masters", "phd", "exchange"] as const) {
      const rows = residenceRows(data, level);
      assert.equal(
        rows.length,
        residencesFor(data, level).length,
        `${data.id} ${level}`,
      );
      const priced = rows.filter((r) => r.fee);
      // Unpriced rows come last.
      assert.ok(
        rows.slice(0, priced.length).every((r) => r.fee),
        `${data.id} ${level} priced first`,
      );
      for (let i = 1; i < priced.length; i++) {
        const a = priced[i - 1]!.fee!,
          b = priced[i]!.fee!;
        if (a.period === b.period)
          assert.ok(a.amount <= b.amount, `${data.id} ${level} order`);
      }
      for (const r of rows)
        if (r.walkMin !== null)
          assert.ok(
            r.walkMin >= 1 && r.walkMin < 90,
            `${data.id} ${r.residence.name} ${r.walkMin}`,
          );
    }
  }
  const first = residenceRows(Y, "undergrad")[0]!;
  assert.equal(first.fee?.period, "year8");
  assert.equal(first.fee?.residence.name, first.residence.name);
});

test("nearest homes: nearest first, within the limit, at most three", () => {
  for (const uni of UNIVERSITIES) {
    const near = nearestHomes(uni, demoProperties);
    assert.ok(
      near.length >= 2 && near.length <= 3,
      `${uni.id}: ${near.length}`,
    );
    for (let i = 1; i < near.length; i++)
      assert.ok(near[i - 1]!.km <= near[i]!.km);
    assert.ok(
      near.every((h) => h.km <= 8 && h.is_demo),
      uni.id,
    );
  }
  assert.equal(
    walkMinutes(
      { lat: 43.7735, lng: -79.5019 },
      { lat: 43.7735, lng: -79.5019 },
    ),
    1,
  );
  assert.equal(kmText(0.64), "0.6 km");
  assert.equal(kmText(12.4), "12 km");
});

test("narrow it down: budget and room type filter the homes; an empty filter keeps them all", () => {
  const homes = [
    { id: "a", monthly_rent: 900, room_type: "Private room" },
    { id: "b", monthly_rent: 1300, room_type: "Private room" },
    { id: "c", monthly_rent: 800, room_type: "Shared room" },
  ];
  assert.deepEqual(
    filterHomes(homes, {}).map((h) => h.id),
    ["a", "b", "c"],
  );
  assert.deepEqual(
    filterHomes(homes, { budget: 1000 }).map((h) => h.id),
    ["a", "c"],
  );
  assert.deepEqual(
    filterHomes(homes, { budget: 1000, room: "Private room" }).map((h) => h.id),
    ["a"],
  );
  assert.deepEqual(
    filterHomes(homes, { budget: 1300 }).map((h) => h.id),
    ["a", "b", "c"],
    "the budget itself is included",
  );
  assert.equal(filterText({}), "");
  assert.equal(
    filterText({ budget: 1200, room: "Studio" }),
    "Up to $1,200 · Studio",
  );
});
