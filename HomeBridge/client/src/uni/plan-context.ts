// What the student told us for their plan: university, level and arrival month, and
// optionally the monthly budget and room type that narrow the homes near campus.
// Saved only in this browser (localStorage 'rabbitnest-uni', {v:1,...}); nothing is sent anywhere.
import { isLevel, isUniId } from "./universities";
import type { Level, UniId } from "./types";

export const PLAN_STORAGE_KEY = "rabbitnest-uni";

export interface PlanContext {
  uniId: UniId | null;
  level: Level | null;
  /** Arrival month as YYYY-MM-01. */
  month: string | null;
  /** Highest monthly rent the student wants to see, in CAD. Optional. */
  budget?: number | null;
  /** The one room type the student wants to see. Optional. */
  room?: RoomType | null;
}

/** The client's room types (the same four as the /map filter). */
export const ROOM_TYPES = [
  "Private room",
  "Shared room",
  "Studio",
  "Entire apartment",
] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

const isRoomType = (value: unknown): value is RoomType =>
  ROOM_TYPES.includes(value as RoomType);
const isBudget = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) > 0 &&
  (value as number) <= 10000;

const isMonth = (value: unknown): value is string =>
  typeof value === "string" && /^20\d\d-(0[1-9]|1[0-2])-01$/.test(value);

export function parsePlanContext(raw: string | null): PlanContext {
  const empty: PlanContext = {
    uniId: null,
    level: null,
    month: null,
    budget: null,
    room: null,
  };
  if (!raw) return empty;
  try {
    const value = JSON.parse(raw) as Record<string, unknown> | null;
    if (!value || typeof value !== "object" || value.v !== 1) return empty;
    return {
      uniId: isUniId(value.uniId) ? value.uniId : null,
      level: isLevel(value.level) ? value.level : null,
      month: isMonth(value.month) ? value.month : null,
      budget: isBudget(value.budget) ? value.budget : null,
      room: isRoomType(value.room) ? value.room : null,
    };
  } catch {
    return empty;
  }
}

export function readPlanContext(): PlanContext {
  try {
    return parsePlanContext(localStorage.getItem(PLAN_STORAGE_KEY));
  } catch {
    return parsePlanContext(null);
  }
}

/**
 * Saves the plan, keeping any saved field the caller leaves out (so saving the campus
 * keeps the budget). Returns false when browser storage is blocked (the plan still opens from the URL).
 */
export function savePlanContext(context: Partial<PlanContext>): boolean {
  try {
    localStorage.setItem(
      PLAN_STORAGE_KEY,
      JSON.stringify({ v: 1, ...readPlanContext(), ...context }),
    );
    return true;
  } catch {
    return false;
  }
}

/** The next eight months, starting with next month, as YYYY-MM-01. */
export function arrivalMonths(now = new Date(), count = 8): string[] {
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() + i + 1, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
  });
}

/** The next main intake (January or September) that has not started yet. */
export function nextIntake(now = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month < 9) return `${year}-09-01`;
  return `${year + 1}-01-01`;
}

/** "2027-09-01" → "September 2027". */
export function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  const name = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ][(m ?? 1) - 1];
  return `${name} ${year}`;
}

export type StageId = "before" | "landing" | "month";

/** Which stage is current: before the arrival month, its first week, or after that. */
export function currentStage(month: string, now = new Date()): StageId {
  const [year, m] = month.split("-").map(Number);
  const arrival = new Date(year!, (m ?? 1) - 1, 1);
  const days = (now.getTime() - arrival.getTime()) / 86_400_000;
  if (days < 0) return "before";
  return days < 7 ? "landing" : "month";
}

/** "2026-11-25" → "25 November 2026". */
export function longDate(iso: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!match) return "";
  return `${Number(match[3])} ${monthLabel(`${match[1]}-${match[2]}-01`)}`;
}
