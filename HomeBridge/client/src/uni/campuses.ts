// Every campus RabbitNest names anywhere in the product, in one place.
//
// Before this file the list lived in four copies: the homepage campus band and
// city cards (landing-v7.tsx), the rentals map areas (rental-areas.tsx), the
// university filter on /browse and the "Nearby university" field a landlord fills
// in. They had already drifted. Mohawk College is advertised on the homepage, is
// one of the four campuses a landlord can label a listing with, and has demo
// listings of its own, yet the first question of the plan quiz offers Hamilton
// students only McMaster, so a Mohawk student is handed a McMaster plan without
// being told. The quiz now reads the campuses with no plan from here and says so.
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
 * The cities the footer says the product has started in, and the only cities a
 * landlord can pick a campus for today (landlord-pages.tsx offers the four
 * campuses of these two cities and no others).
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
