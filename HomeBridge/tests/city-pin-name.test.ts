import assert from "node:assert/strict";
import test from "node:test";
import { cityPinName } from "../client/src/listing-views";

test("a city's pin says its city, how many homes and the lowest rent", () => {
  assert.equal(cityPinName("North York", 1, "$950"), "North York, 1 home, from $950 per month");
  assert.equal(cityPinName("Hamilton", 2, "$700"), "Hamilton, 2 homes, from $700 per month");
});
