// Geometry helpers used by My plan and housing near campus (client/src/uni/geo.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  collectStops,
  haversineKm,
  homesNear,
  nearestStops,
} from "../client/src/uni/geo";
import { demoProperties } from "../shared/demo";
import { UNIVERSITIES } from "../client/src/uni/universities";

const york = { lat: 43.7735, lng: -79.5019 };

test("haversine distance is about right", () => {
  // York Keele to U of T St. George is roughly 15 km.
  const km = haversineKm(york, { lat: 43.6629, lng: -79.3957 });
  assert.ok(km > 14 && km < 16, String(km));
  assert.equal(haversineKm(york, york), 0);
});

test("homesNear uses a hard radius from that campus and never another city", () => {
  for (const uni of UNIVERSITIES) {
    const near = homesNear(uni, demoProperties, 6);
    assert.ok(
      near.length >= 2,
      `${uni.id} has at least two sample homes within 6 km (found ${near.length})`,
    );
    assert.ok(near.every((h) => h.km <= 6));
    for (let i = 1; i < near.length; i++)
      assert.ok(near[i - 1]!.km <= near[i]!.km);
  }
  const waterloo = UNIVERSITIES.find((u) => u.id === "waterloo")!;
  assert.ok(
    homesNear(waterloo, demoProperties).every((h) => h.city === "Waterloo"),
  );
  assert.equal(
    homesNear({ centroid: { lat: 49.28, lng: -123.12 } }, demoProperties)
      .length,
    0,
    "no fallback to another city",
  );
});

test("nearest stops come back nearest first", () => {
  const stops = collectStops([
    { stop: "A", mode: "bus", lines: [], lat: 43.7, lng: -79.4 },
    { stop: "B", mode: "bus", lines: [], lat: 43.71, lng: -79.4 },
    { stop: "C", mode: "bus", lines: [], lat: 43.8, lng: -79.4 },
  ]);
  assert.deepEqual(
    nearestStops({ lat: 43.709, lng: -79.4 }, stops, 2).map((s) => s.name),
    ["B", "A"],
  );
});
