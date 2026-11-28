// The small bundled index of launch universities. The full dated data for each
// lives in client/src/data/universities/<id>.json and loads on demand (data.ts).
// Accent colours are DESIGN.md §1: a stripe, dot or marker only, never text,
// a fill or a logo.
import type { LatLng, Level, TransitRegion, UniId } from "./types";

export interface UniversityIndexEntry {
  id: UniId;
  name: string;
  short: string;
  campus: string;
  city: string;
  centroid: LatLng;
  accentLight: string;
  accentDark: string;
  /** The CAMPUSES name in shared/campuses.ts (and Property.university). */
  campusName: string;
  transitRegion: TransitRegion;
  /** Official housing page (official.housing_url in the data file), for "See current availability". */
  housingUrl: string;
  housingHost: string;
}

export const UNIVERSITIES: readonly UniversityIndexEntry[] = [
  {
    id: "york",
    name: "York University",
    short: "York U",
    campus: "Keele Campus",
    city: "Toronto (North York)",
    centroid: { lat: 43.7735, lng: -79.5019 },
    accentLight: "#E31837",
    accentDark: "#FF5A6B",
    campusName: "York University",
    transitRegion: "gta",
    housingUrl: "https://www.yorku.ca/housing/keele-campus/",
    housingHost: "yorku.ca",
  },
  {
    id: "uoft",
    name: "University of Toronto",
    short: "U of T",
    campus: "St. George",
    city: "Toronto",
    centroid: { lat: 43.6629, lng: -79.3957 },
    accentLight: "#1E3765",
    accentDark: "#7F9BD6",
    campusName: "University of Toronto",
    transitRegion: "gta",
    housingUrl: "https://studentlife.utoronto.ca/department/housing/",
    housingHost: "utoronto.ca",
  },
  {
    id: "mcmaster",
    name: "McMaster University",
    short: "McMaster",
    campus: "Main campus",
    city: "Hamilton",
    centroid: { lat: 43.26394, lng: -79.91783 },
    accentLight: "#7A003C",
    accentDark: "#D45C93",
    campusName: "McMaster University",
    transitRegion: "hamilton",
    housingUrl: "https://housing.mcmaster.ca/",
    housingHost: "mcmaster.ca",
  },
  {
    id: "waterloo",
    name: "University of Waterloo",
    short: "Waterloo",
    campus: "Main campus",
    city: "Waterloo",
    centroid: { lat: 43.4723, lng: -80.5449 },
    accentLight: "#8C6A00",
    accentDark: "#EAAB00",
    campusName: "University of Waterloo",
    transitRegion: "waterloo",
    housingUrl: "https://uwaterloo.ca/campus-housing/",
    housingHost: "uwaterloo.ca",
  },
  {
    id: "tmu",
    name: "Toronto Metropolitan University",
    short: "TMU",
    campus: "Downtown campus",
    city: "Toronto",
    centroid: { lat: 43.6582, lng: -79.3795 },
    accentLight: "#004C9B",
    accentDark: "#5C9BE6",
    campusName: "Toronto Metropolitan University",
    transitRegion: "gta",
    housingUrl: "https://www.torontomu.ca/housing/",
    housingHost: "torontomu.ca",
  },
];

export const UNI_IDS: readonly UniId[] = UNIVERSITIES.map((u) => u.id);

export interface LevelEntry {
  id: Level;
  label: string;
  /** Longer label for sentences: "a master's student". */
  long: string;
}

export const LEVELS: readonly LevelEntry[] = [
  { id: "undergrad", label: "Undergrad", long: "undergraduate" },
  { id: "masters", label: "Master's", long: "master's" },
  { id: "phd", label: "PhD", long: "PhD" },
  { id: "exchange", label: "Exchange", long: "exchange" },
];

export function isUniId(value: unknown): value is UniId {
  return (
    typeof value === "string" && (UNI_IDS as readonly string[]).includes(value)
  );
}

export function isLevel(value: unknown): value is Level {
  return typeof value === "string" && LEVELS.some((l) => l.id === value);
}

export function uniById(
  id: string | null | undefined,
): UniversityIndexEntry | undefined {
  return UNIVERSITIES.find((u) => u.id === id);
}

export function levelLabel(level: Level | null | undefined): string {
  return LEVELS.find((l) => l.id === level)?.label ?? "";
}
