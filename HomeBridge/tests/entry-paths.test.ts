// How a first-time visitor reaches the listings, and which campuses the product
// says it covers. Two faults are pinned here:
//
//   1. /browse, the page that shows the listings as a list, had no link from any
//      public page: it was reachable only by typing the address.
//   2. Mohawk College is advertised on the homepage, is one of the four campuses a
//      landlord can label a listing with, and has a demo listing of its own, yet
//      the plan quiz offered Hamilton students only McMaster and said nothing.
//
// The link assertions read the source files, the same way myplan.test.ts and
// housemates.test.ts read theirs. They are not renders: client components import
// CSS, which the test runner cannot load. What they prove is that the link is
// written in the component every page shows, not that a browser painted it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  CAMPUSES,
  LAUNCH_CITIES,
  campusLine,
  campusesIn,
  campusesWithoutAPlan,
  nameList,
} from "../client/src/uni/campuses";
import { UNIVERSITIES, isUniId } from "../client/src/uni/universities";
import {
  SHARED_FILTERS,
  listLink,
  mapLink,
  sharedFilters,
} from "../client/src/listing-views";
import { demoProperties } from "../shared/demo";

const source = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the listings are reachable from the public site", async (t) => {
  await t.test("every page's footer links the list of homes", () => {
    const layout = source("client/src/components.tsx");
    const footer = layout.slice(layout.indexOf("<footer"));
    assert.ok(
      footer.includes('to="/browse"'),
      "the footer, which every page renders, must link /browse",
    );
    assert.ok(footer.includes('to="/map"'), "and still link the map");
  });

  await t.test(
    "the map links the same homes as a list, with the filters kept",
    () => {
      const map = source("client/src/v7-pages.tsx");
      assert.ok(
        map.includes("listLink(params)"),
        "the map sidebar links the list",
      );
      assert.ok(
        map.includes('from "./listing-views"'),
        "and builds that link from the shared filters, not by hand",
      );
    },
  );

  await t.test(
    "the list links back to the map, so neither view is a dead end",
    () => {
      const browse = source("client/src/public-pages.tsx");
      assert.ok(browse.includes("mapLink(params)"));
    },
  );
});

test("switching view keeps the filters and drops view state", async (t) => {
  await t.test("only the filters both views read are carried", () => {
    const from =
      "city=Hamilton&university=McMaster+University&max=1200&room_type=Private+room" +
      "&tab=saved&search=1&page=3&size=12&campus=McMaster+University&move=2027-09-01";
    const carried = sharedFilters(from);
    assert.deepEqual(
      [...carried.keys()],
      ["city", "university", "max", "room_type"],
    );
    assert.equal(carried.get("city"), "Hamilton");
    assert.equal(carried.get("room_type"), "Private room");
    for (const dropped of ["tab", "search", "page", "size", "campus", "move"])
      assert.equal(carried.get(dropped), null, `${dropped} is view state`);
  });

  await t.test("the filter names are spelled the same in both views", () => {
    const browse = source("client/src/public-pages.tsx");
    const map = source("client/src/v7-pages.tsx");
    for (const name of SHARED_FILTERS) {
      assert.ok(browse.includes(`"${name}"`), `/browse reads ${name}`);
      assert.ok(map.includes(`"${name}"`), `/map reads ${name}`);
    }
  });

  await t.test(
    "no filters gives the bare page, and the links point at each other",
    () => {
      assert.equal(listLink(""), "/browse");
      assert.equal(mapLink(""), "/map");
      assert.equal(listLink("city=Hamilton"), "/browse?city=Hamilton");
      assert.equal(mapLink("city=Hamilton"), "/map?city=Hamilton");
      // Blank values are not filters.
      assert.equal(listLink("city=&max="), "/browse");
    },
  );

  await t.test("a round trip through both views changes nothing", () => {
    const start = "city=Hamilton&max=1200";
    const there = listLink(start).split("?")[1]!;
    const back = mapLink(there).split("?")[1]!;
    assert.deepEqual([...sharedFilters(back)], [...sharedFilters(start)]);
  });
});

test("the campuses the product names are one list", async (t) => {
  await t.test(
    "Hamilton has two campuses and only one of them has a plan",
    () => {
      const hamilton = campusesIn("Hamilton");
      assert.deepEqual(
        hamilton.map((campus) => campus.name),
        ["McMaster University", "Mohawk College"],
      );
      assert.deepEqual(
        hamilton.filter((campus) => campus.uniId).map((campus) => campus.uniId),
        ["mcmaster"],
        "Mohawk College has no researched data file, so it has no plan",
      );
      assert.equal(
        campusLine("Hamilton"),
        "McMaster University · Mohawk College",
      );
    },
  );

  await t.test(
    "a city with two plans is represented too, so this is not a model limit",
    () => {
      assert.deepEqual(
        campusesIn("Toronto").map((campus) => campus.uniId),
        ["uoft", "tmu"],
      );
    },
  );

  await t.test(
    "every campus with a plan has an index entry and a data file",
    () => {
      for (const campus of CAMPUSES) {
        if (!campus.uniId) continue;
        assert.ok(isUniId(campus.uniId), campus.name);
        const entry = UNIVERSITIES.find((u) => u.id === campus.uniId);
        assert.ok(entry, `${campus.name} is in the university index`);
        assert.equal(
          entry.campusName,
          campus.name,
          "the campus name is spelled the same as Property.university",
        );
        assert.ok(
          existsSync(
            new URL(
              `../client/src/data/universities/${campus.uniId}.json`,
              import.meta.url,
            ),
          ),
          `${campus.uniId}.json exists`,
        );
      }
      // Every plan in the index belongs to a campus in the list.
      for (const entry of UNIVERSITIES)
        assert.ok(
          CAMPUSES.some((campus) => campus.uniId === entry.id),
          `${entry.id} is in CAMPUSES`,
        );
    },
  );

  await t.test("every campus a listing can name is in the list", () => {
    const named = new Set(CAMPUSES.map((campus) => campus.name));
    for (const home of demoProperties)
      assert.ok(
        named.has(home.university),
        `${home.university} is a known campus`,
      );
    // The field a landlord fills in offers the campuses of the launch cities.
    const form = source("client/src/landlord-pages.tsx");
    const offered = CAMPUSES.filter((campus) =>
      LAUNCH_CITIES.includes(campus.city),
    );
    assert.equal(offered.length, 4);
    for (const campus of offered)
      assert.ok(
        form.includes(`<option>${campus.name}</option>`),
        `a landlord can label a listing ${campus.name}`,
      );
  });

  await t.test(
    "the homepage and the map read the list instead of their own copies",
    () => {
      assert.ok(source("client/src/landing-v7.tsx").includes("campusesIn("));
      assert.ok(source("client/src/rental-areas.tsx").includes("campusLine("));
    },
  );
});

test("the quiz says which campuses it has no plan for", async (t) => {
  await t.test(
    "the campuses without a plan are named, Mohawk College among them",
    () => {
      const names = campusesWithoutAPlan().map((campus) => campus.name);
      assert.ok(names.includes("Mohawk College"));
      assert.ok(names.includes("Seneca Polytechnic"));
      assert.equal(
        names.length + UNIVERSITIES.length,
        CAMPUSES.length,
        "every campus either has a plan or is named as having none",
      );
    },
  );

  await t.test("the first question reads that list", () => {
    const quiz = source("client/src/start-page.tsx");
    assert.ok(quiz.includes("campusesWithoutAPlan()"));
    assert.ok(
      quiz.includes("No plan yet for"),
      "and says so in words, rather than leaving the student to guess",
    );
    assert.ok(quiz.includes('to="/map"'), "and still sends them to the homes");
  });

  await t.test("the sentence reads as a sentence", () => {
    assert.equal(nameList([]), "");
    assert.equal(nameList([CAMPUSES[0]!]), "York University");
    assert.equal(
      nameList([CAMPUSES[0]!, CAMPUSES[1]!]),
      "York University and Seneca Polytechnic",
    );
    assert.match(
      nameList(campusesWithoutAPlan()),
      /, .+ and Wilfrid Laurier University$/,
    );
  });
});
