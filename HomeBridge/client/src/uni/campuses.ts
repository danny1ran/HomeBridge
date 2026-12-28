// Every campus RabbitNest names anywhere in the product, in one place.
//
// Before this file the list lived in four copies: the homepage campus band and
// city cards (landing-v7.tsx), the rentals map areas (rental-areas.tsx), the
// university filter on /browse and the "Nearby university" field a landlord fills
// in. They had already drifted. Mohawk College is advertised on the homepage, is
// one of the campuses a landlord can label a listing with, and has demo
// listings of its own, yet the first question of the plan quiz offered Hamilton
// students only McMaster, so a Mohawk student was handed a McMaster plan without
// being told. The quiz now reads the campuses with no plan from here and says so.
//
// Corrected 28 December 2026: the sentence above claimed four copies were made
// one, and only two were. The homepage and the rentals map read this file; the
// /browse university filter (public-pages.tsx) and the landlord's "Nearby
// university" field (landlord-pages.tsx) still held their own hand-typed lists
// of the four LAUNCH_CITIES campuses. Three of the five campuses that have a
// researched plan (U of T, TMU and Waterloo) were not among those four, so no
// landlord could label a listing with them, and those three plans' own "See them
// on the map" link could never match a real home however many landlords joined.
// Both fields now read this list, so all four copies really are one.
//
// This is a list of campus NAMES, cities and whether a researched plan exists. It
// invents nothing: every name below is already shipped somewhere in the product,
// and a campus gets a plan only when a dated data file exists for it under
// client/src/data/universities.
import type { UniId } from "./types";

export interface Campus {
  /** Spelled exactly as Property.university spells it, in the city's own order. */
  name: string;
  /** The /map city. Two campuses may share one, and three cities have two. */
  city: string;
  /** The plan this campus opens, or null when no dated data file exists for it. */
  uniId: UniId | null;
}

/**
 * The cities the footer says the product has started in ("Starting in North York
 * & Hamilton, Ontario", components.tsx). That is a claim about where RabbitNest
 * is concentrating, not a limit on what can be listed: the listing form's city
 * is free text and a landlord can pick any campus in CAMPUSES.
 */
export const LAUNCH_CITIES: readonly string[] = ["North York", "Hamilton"];

export const CAMPUSES: readonly Campus[] = [
  { name: "York University", city: "North York", uniId: "york" },
  { name: "Seneca Polytechnic", city: "North York", uniId: null },
  { name: "University of Toronto", city: "Toronto", uniId: "uoft" },
  { name: "Toronto Metropolitan University", city: "Toronto", uniId: "tmu" },
  {
    name: "University of Toronto Mississauga",
    city: "Mississauga",
    uniId: null,
  },
  { name: "Sheridan College", city: "Mississauga", uniId: null },
  { name: "McMaster University", city: "Hamilton", uniId: "mcmaster" },
  { name: "Mohawk College", city: "Hamilton", uniId: null },
  { name: "University of Waterloo", city: "Waterloo", uniId: "waterloo" },
  { name: "Wilfrid Laurier University", city: "Waterloo", uniId: null },
];

/** The campuses in one city, in the order the city lists them. */
export function campusesIn(city: string): readonly Campus[] {
  const wanted = city.trim().toLowerCase();
  return CAMPUSES.filter((campus) => campus.city.toLowerCase() === wanted);
}

/** "McMaster University · Mohawk College", the line the city cards and map areas show. */
export function campusLine(city: string): string {
  return campusesIn(city)
    .map((campus) => campus.name)
    .join(" · ");
}

/** Campuses the product names but has no plan for, in city order. */
export function campusesWithoutAPlan(): readonly Campus[] {
  return CAMPUSES.filter((campus) => campus.uniId === null);
}

/** "A, B and C" for a sentence; "" for an empty list. */
export function nameList(campuses: readonly Campus[]): string {
  const names = campuses.map((campus) => campus.name);
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * What a student whose campus has no plan is told. ONE string, rendered by two
 * surfaces: the homepage picker (landing-v7.tsx) and the first question of the
 * quiz (start-page.tsx). Byte-identical on both, with a test, because the
 * homepage picker used to offer five campuses, require a choice, and say nothing
 * at all to a student whose campus was one of the other five.
 *
 * It promises only what the product can do: the plan does not exist, the homes
 * near that campus are on the map. Both halves are true. A landlord can label a
 * listing with any campus in CAMPUSES, so a home near a campus with no plan can
 * exist and can be found by its campus.
 */
export function noPlanSentence(): string {
  return `No plan yet for ${nameList(campusesWithoutAPlan())}. The homes near those campuses are still on the map.`;
}
