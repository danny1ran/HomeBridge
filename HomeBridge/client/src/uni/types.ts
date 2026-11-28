// Tolerant types for the dated university data files (client/src/data/universities/*.json)
// and explainers.json. The files were researched separately, so optional fields vary:
// read every field defensively and show gaps as gaps, never invent a value.

export type UniId = "york" | "uoft" | "mcmaster" | "waterloo" | "tmu";
export type Level = "undergrad" | "masters" | "phd" | "exchange";
export type TransitRegion = "gta" | "hamilton" | "waterloo";

export interface LatLng {
  lat: number;
  lng: number;
}

/** Every data-file fact carries where it came from and when it was checked. */
export interface Sourced {
  source_url?: string | null;
  checked_on?: string | null;
}

export interface Residence extends Sourced {
  name: string;
  /** Values seen: undergrad, masters, phd, exchange, first-year, upper-year, graduate, family, unspecified. */
  for_levels?: string[] | null;
  type?: string | null;
  room_types?: string[] | null;
  fee_text?: string | null;
  /** "required", "optional", "none" or missing. */
  meal_plan?: string | null;
  how_to_apply?: string | null;
  deadline_text?: string | null;
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
  level_note?: string | null;
  building_note?: string | null;
  note?: string | null;
  notes?: string | string[] | null;
  extra_sources?: string[] | null;
  other_sources?: string[] | null;
  coords_source?: string | null;
  fee_source_url?: string | null;
  deadline_source_url?: string | null;
  apply_source_url?: string | null;
}

/** Categories seen: library, international office, student centre, health, clinic, grocery,
 *  pharmacy, transit card, bank, phone/SIM, halal food, vietnamese food, indian food, other. */
export interface GuidePlace extends Sourced {
  category: string;
  name: string;
  what?: string | null;
  lat?: number | null;
  lng?: number | null;
  data_source?: string | null;
}

/** Modes seen: subway, LRT, ION, bus, GO bus, GO train. */
export interface TransitStop extends Sourced {
  stop: string;
  mode: string;
  lines?: string[] | null;
  lat: number;
  lng: number;
  note?: string | null;
  coords_source?: string | null;
}

export interface ArrivalTip extends Sourced {
  title: string;
  text: string;
}

export interface ResidenceNote extends Sourced {
  text: string;
}

export interface UniversityData {
  id: UniId;
  name: string;
  short: string;
  campus: string;
  city: string;
  centroid: LatLng;
  accent?: string | null;
  accent_source?: string | null;
  accent_source_url?: string | null;
  official: {
    housing_url?: string | null;
    off_campus_url?: string | null;
    off_campus_listings_url?: string | null;
    international_office_url?: string | null;
    international_housing_url?: string | null;
    apply_url?: string | null;
    fees_url?: string | null;
    [key: string]: string | null | undefined;
  };
  levels?: string[] | null;
  residences: Residence[];
  residence_notes?: ResidenceNote[] | null;
  campus_guide: GuidePlace[];
  transit: TransitStop[];
  arrival_tips?: ArrivalTip[] | null;
  attribution?: string[] | null;
  checked_on?: string | null;
  generated_on?: string | null;
  gaps?: string[] | null;
}

export interface ExplainerLink {
  label?: string | null;
  url: string;
  [key: string]: unknown;
}

export interface Explainer {
  id: string;
  title: string;
  summary: string;
  steps?: string[] | null;
  watch_out?: string | string[] | null;
  official_links?: (ExplainerLink | string)[] | null;
  checked_on?: string | null;
  verification_note?: string | null;
  general_information?: boolean | string | null;
}

export interface ExplainersFile {
  meta: {
    product?: string;
    checked_on?: string;
    disclaimer?: string;
    sources_policy?: string;
  };
  explainers: Explainer[];
}

// ---- Transit GeoJSON (public/data/transit-<region>.geojson, OSM, ODbL) ----

export type TransitMode =
  "subway" | "light_rail" | "tram" | "train" | "bus" | string;

export interface TransitLineProps {
  kind?: "line";
  mode: TransitMode;
  ref?: string | null;
  name?: string | null;
  colour?: string | null;
  colour_source?: string | null;
  operator?: string | null;
}

export interface TransitStationProps {
  kind?: "station" | "stop";
  mode: TransitMode;
  name?: string | null;
  lines?: string[] | null;
  operator?: string | null;
}

export type Position = [number, number] | number[];

export interface TransitLineFeature {
  type: "Feature";
  geometry:
    | { type: "LineString"; coordinates: Position[] }
    | { type: "MultiLineString"; coordinates: Position[][] };
  properties: TransitLineProps;
}

export interface TransitStationFeature {
  type: "Feature";
  geometry: { type: "Point"; coordinates: Position };
  properties: TransitStationProps;
}

export type TransitFeature = TransitLineFeature | TransitStationFeature;

export interface TransitCollection {
  type: "FeatureCollection";
  attribution?: string;
  fetched_on?: string;
  source?: string;
  bbox?: unknown;
  features: TransitFeature[];
}
