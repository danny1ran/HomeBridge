// The dated university data files: every file parses, every fact has a source and
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { UNIVERSITIES, LEVELS, isUniId } from "../client/src/uni/universities";
import {
  factDate,
  residencesFor,
  residenceLevels,
} from "../client/src/uni/data";
import type { UniversityData } from "../client/src/uni/types";

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const ids = ["york", "uoft", "mcmaster", "waterloo", "tmu"] as const;
const files = Object.fromEntries(
  ids.map((id) => [
    id,
    read(`../client/src/data/universities/${id}.json`) as UniversityData,
  ]),
) as Record<(typeof ids)[number], UniversityData>;
const isDate = (s: string | null) =>
  typeof s === "string" && /^20\d\d-\d\d-\d\d$/.test(s);

test("all five launch universities are in the index, with matching files", () => {
  assert.deepEqual(UNIVERSITIES.map((u) => u.id).sort(), [...ids].sort());
  for (const u of UNIVERSITIES) {
    const file = files[u.id];
    assert.equal(file.id, u.id);
    assert.equal(file.name, u.name);
    assert.ok(
      Math.abs(file.centroid.lat - u.centroid.lat) < 0.01,
      `${u.id} centroid lat`,
    );
    assert.ok(
      Math.abs(file.centroid.lng - u.centroid.lng) < 0.01,
      `${u.id} centroid lng`,
    );
    assert.equal(
      file.official.housing_url,
      u.housingUrl,
      `${u.id} housing URL comes from the data file`,
    );
    assert.match(u.accentLight, /^#[0-9A-F]{6}$/);
    assert.match(u.accentDark, /^#[0-9A-F]{6}$/);
    assert.ok(isUniId(u.id));
  }
  assert.deepEqual(
    LEVELS.map((l) => l.id),
    ["undergrad", "masters", "phd", "exchange"],
  );
});

test("every residence, guide place and stop has a source URL and a checked-on date", () => {
  for (const id of ids) {
    const uni = files[id];
    assert.ok(uni.residences.length > 0, `${id} has residences`);
    assert.ok(uni.campus_guide.length > 0, `${id} has a campus guide`);
    assert.ok(uni.transit.length > 0, `${id} has transit stops`);
    for (const [kind, list] of [
      ["residence", uni.residences],
      ["guide place", uni.campus_guide],
      ["stop", uni.transit],
    ] as const)
      for (const item of list as {
        source_url?: string | null;
        checked_on?: string | null;
        name?: string;
        stop?: string;
      }[]) {
        const label = `${id} ${kind} ${item.name ?? item.stop}`;
        assert.match(
          item.source_url ?? "",
          /^https:\/\//,
          `${label} needs a source_url`,
        );
        assert.ok(
          isDate(factDate(item, uni)),
          `${label} needs a checked_on date (own or file-level)`,
        );
      }
    for (const s of uni.transit)
      assert.ok(
        Number.isFinite(s.lat) && Number.isFinite(s.lng),
        `${id} stop ${s.stop} has a point`,
      );
  }
});

test("residence levels are normalised and filtered", () => {
  assert.deepEqual(
    [...residenceLevels({ name: "x", for_levels: ["first-year"] })!],
    ["undergrad"],
  );
  assert.deepEqual(
    [...residenceLevels({ name: "x", for_levels: ["graduate"] })!].sort(),
    ["masters", "phd"],
  );
  assert.equal(residenceLevels({ name: "x", for_levels: [] }), null);
  assert.equal(
    residenceLevels({ name: "x", for_levels: ["unspecified"] }),
    null,
  );
  // York lists residences for every level; TMU lists none for graduate students.
  for (const level of ["undergrad", "masters", "phd", "exchange"] as const)
    assert.ok(
      residencesFor(files.york, level).length > 0,
      `York has ${level} residences`,
    );
  assert.equal(residencesFor(files.tmu, "masters").length, 0);
  assert.ok(
    residencesFor(files.uoft, "undergrad").every((r) =>
      residenceLevels(r)?.has("undergrad"),
    ),
  );
  assert.ok(
    residencesFor(files.uoft, null, { includeUnstated: true }).length >=
      residencesFor(files.uoft, null).length,
  );
});
