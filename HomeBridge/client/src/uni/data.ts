// Loaders for the dated data files. Each university is its own chunk (dynamic import).
import type { Level, Residence, Sourced, UniId, UniversityData } from "./types";

const loaders: Record<UniId, () => Promise<{ default: unknown }>> = {
  york: () => import("../data/universities/york.json"),
  uoft: () => import("../data/universities/uoft.json"),
  mcmaster: () => import("../data/universities/mcmaster.json"),
  waterloo: () => import("../data/universities/waterloo.json"),
  tmu: () => import("../data/universities/tmu.json"),
};

const uniCache = new Map<UniId, Promise<UniversityData>>();

/** Loads one university's full data file (cached). */
export function loadUniversity(id: UniId): Promise<UniversityData> {
  let pending = uniCache.get(id);
  if (!pending) {
    pending = loaders[id]().then((m) => m.default as UniversityData);
    pending.catch(() => uniCache.delete(id));
    uniCache.set(id, pending);
  }
  return pending;
}

/**
 * Which of our four levels a residence's for_levels values mean.
 * first-year / upper-year → undergrad; graduate → masters and phd; family → none
 * of the four on its own; an empty or "unspecified" list → unknown (null).
 */
export function residenceLevels(residence: Residence): Set<Level> | null {
  const raw = (residence.for_levels ?? []).map((v) =>
    String(v).toLowerCase().trim(),
  );
  const known = raw.filter((v) => v && v !== "unspecified");
  if (!known.length) return null;
  const out = new Set<Level>();
  for (const v of known) {
    if (
      v === "undergrad" ||
      v === "first-year" ||
      v === "upper-year" ||
      v === "undergraduate"
    )
      out.add("undergrad");
    else if (v === "masters" || v === "master's") out.add("masters");
    else if (v === "phd" || v === "doctoral") out.add("phd");
    else if (v === "graduate") {
      out.add("masters");
      out.add("phd");
    } else if (v === "exchange") out.add("exchange");
  }
  return out;
}

/**
 * Residences open to a level. Residences whose level is not stated are left
 * out by default (pass includeUnstated to show them with a "level not stated" note).
 */
export function residencesFor(
  uni: Pick<UniversityData, "residences">,
  level: Level | null | undefined,
  options: { includeUnstated?: boolean } = {},
): Residence[] {
  return uni.residences.filter((r) => {
    const levels = residenceLevels(r);
    if (!levels) return Boolean(options.includeUnstated);
    return level ? levels.has(level) : true;
  });
}

/**
 * The checked-on date for a fact: its own date, else the file's checked_on or
 * generated_on, else the date in the file's attribution line. Null if none.
 */
export function factDate(
  fact: Sourced,
  uni?: Pick<UniversityData, "checked_on" | "generated_on" | "attribution">,
): string | null {
  if (fact.checked_on) return fact.checked_on;
  if (!uni) return null;
  if (uni.checked_on) return uni.checked_on;
  if (uni.generated_on) return uni.generated_on;
  for (const line of uni.attribution ?? []) {
    const iso = line.match(/\b(20\d\d-\d\d-\d\d)\b/);
    if (iso?.[1]) return iso[1];
    const long = line.match(
      /\b(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (20\d\d)\b/,
    );
    if (long) {
      const month =
        [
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
        ].indexOf(long[2]!) + 1;
      return `${long[3]}-${String(month).padStart(2, "0")}-${long[1]!.padStart(2, "0")}`;
    }
  }
  return null;
}
