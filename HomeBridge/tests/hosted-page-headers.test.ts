import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

// The API answers with helmet's headers. The pages do not pass through the API: the host serves
// them as files, so whatever protects them has to be written in vercel.json.
const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
type Rule = { source: string; headers: { key: string; value: string }[] };
const rules: Rule[] = JSON.parse(read("vercel.json")).headers ?? [];
const every = new Map(
  rules.filter((rule) => rule.source === "/(.*)").flatMap((rule) => rule.headers)
    .map(({ key, value }) => [key.toLowerCase(), value]),
);

test("no other site can put a RabbitNest page inside a frame", () => {
  assert.equal(every.get("x-frame-options"), "DENY");
  assert.match(every.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
});

test("pages are not sniffed into another type", () => {
  assert.equal(every.get("x-content-type-options"), "nosniff");
});

test("a link out carries the site's origin and never the page's address", () => {
  // Not no-referrer: OpenStreetMap's tile policy asks for a Referer, and the map would lose its tiles.
  assert.equal(every.get("referrer-policy"), "strict-origin-when-cross-origin");
});

test("robots.txt is a real file and keeps signed-in pages out of search", () => {
  assert.ok(existsSync(new URL("public/robots.txt", root)));
  const robots = read("public/robots.txt");
  for (const path of ["/bookings", "/listings", "/api/"]) assert.match(robots, new RegExp(`^Disallow: ${path}`, "m"));
  assert.doesNotMatch(robots, /^Disallow: \/$/m);
});

test("a shared link says what RabbitNest is", () => {
  const html = read("index.html");
  for (const name of ["og:title", "og:description", "og:type", "og:site_name"])
    assert.match(html, new RegExp(`property="${name}"\\s+content="[^"]+"`), name);
});
