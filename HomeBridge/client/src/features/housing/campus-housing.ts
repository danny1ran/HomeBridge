// Pure helpers for /u/:uni/housing (tests/housing.test.ts). No browser APIs.
// Residence fees are quoted exactly as the official page gives them (fees.ts);
// walking times are our own estimate from the map position, and say so on screen.
import type { Property } from "../../../../shared/types";
import { residencesFor } from "../../uni/data";
import {
  WALK_DETOUR,
  WALK_KMH,
  haversineKm,
  homesNear,
  type NearHome,
} from "../../uni/geo";
import type { RoomType } from "../../uni/plan-context";
import type { LatLng, Level, Residence, UniversityData } from "../../uni/types";
import { anchorFee, type CheapestFee } from "../myplan/fees";

export interface ResidenceRow {
  residence: Residence;
  /** The lowest figure this residence quotes for the level, or null when the page gives none we can place. */
  fee: CheapestFee | null;
  /** Walking minutes to the middle of campus, an estimate, or null without a map position. */
  walkMin: number | null;
}

/** Walking minutes between two points: straight line, plus a detour for real paths. At least 1. */
export function walkMinutes(from: LatLng, to: LatLng): number {
  return Math.max(
    1,
    Math.round(((haversineKm(from, to) * WALK_DETOUR) / WALK_KMH) * 60),
  );
}

/** Residences open to a level, cheapest quoted figure first; those without a figure last, by name. */
export function residenceRows(
  data: Pick<UniversityData, "residences" | "centroid">,
  level: Level,
): ResidenceRow[] {
  const rows = residencesFor(data, level).map((residence) => ({
    residence,
    fee: anchorFee([residence], level),
    walkMin:
      typeof residence.lat === "number" && typeof residence.lng === "number"
        ? walkMinutes({ lat: residence.lat, lng: residence.lng }, data.centroid)
        : null,
  }));
  // A year figure and a month figure are not comparable, so year figures sort before month figures
  // only when the level's anchor is a year figure, and the other way round for graduate levels.
  const first = level === "masters" || level === "phd" ? "month" : "year8";
  return rows.sort((a, b) => {
    if (!a.fee || !b.fee)
      return (
        Number(!a.fee) - Number(!b.fee) ||
        a.residence.name.localeCompare(b.residence.name)
      );
    if (a.fee.period !== b.fee.period) return a.fee.period === first ? -1 : 1;
    return (
      a.fee.amount - b.fee.amount ||
      a.residence.name.localeCompare(b.residence.name)
    );
  });
}

/** How far "near campus" reaches, in a straight line. Farther homes belong to another campus. */
export const NEAR_KM = 8;

/** The nearest homes to campus, nearest first, within maxKm (straight line). */
export function nearestHomes<
  P extends Pick<Property, "latitude" | "longitude">,
>(
  uni: { centroid: LatLng },
  homes: readonly P[],
  count = 3,
  maxKm = NEAR_KM,
): NearHome<P>[] {
  return homesNear(uni, homes, maxKm).slice(0, count);
}

/** What "Choose budget and room type" asks: a monthly budget and one room type, both optional. */
export interface HomeFilter {
  budget?: number | null;
  room?: RoomType | null;
}

/** Homes at or under the budget and of the room type; a filter left empty keeps every home. */
export function filterHomes<
  P extends Pick<Property, "monthly_rent" | "room_type">,
>(homes: readonly P[], filter: HomeFilter): P[] {
  return homes.filter(
    (home) =>
      (!filter.budget || home.monthly_rent <= filter.budget) &&
      (!filter.room || home.room_type === filter.room),
  );
}

/** "Up to $1,200 · Private room", or "" when nothing is narrowed. */
export function filterText(filter: HomeFilter): string {
  return [
    filter.budget ? `Up to $${filter.budget.toLocaleString("en-CA")}` : "",
    filter.room ?? "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "0.6 km" under 10 km, whole kilometres above. */
export function kmText(km: number): string {
  return km < 10
    ? `${(Math.round(km * 10) / 10).toLocaleString("en-CA")} km`
    : `${Math.round(km)} km`;
}
