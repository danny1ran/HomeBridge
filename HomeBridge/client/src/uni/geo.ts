// Small geometry helpers for My plan and housing near campus. Pure: no DOM,
// no map library, so they run in node tests too (tests/geo.test.ts).
import type {
  LatLng,
  Position,
  TransitCollection,
  TransitStationFeature,
  TransitStop,
} from "./types";

const EARTH_RADIUS_KM = 6371;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle ("as the crow flies") distance in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A stop or station from either source, in one shape. */
export interface StopPoint extends LatLng {
  name: string;
  /** subway, LRT, ION, light_rail, tram, train, GO train, GO bus, bus ... */
  mode: string;
  lines: string[];
  /** "uni": the university data file (sourced, dated). "osm": the transit GeoJSON. */
  from: "uni" | "osm";
  source_url?: string | null;
  checked_on?: string | null;
}

export interface NearStop extends StopPoint {
  km: number;
}

const toLatLng = (p: Position): LatLng => ({
  lat: Number(p[1]),
  lng: Number(p[0]),
});

function isStation(
  f: TransitCollection["features"][number],
): f is TransitStationFeature {
  return f.geometry.type === "Point";
}

/**
 * Every stop we know near a campus: the university file's sourced stops first,
 * then GeoJSON stations not already covered (an OSM station within 120 m of a
 * university stop is treated as the same place).
 */
export function collectStops(
  uniStops: readonly TransitStop[] = [],
  fc?: TransitCollection | null,
): StopPoint[] {
  const out: StopPoint[] = uniStops
    .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
    .map((s) => ({
      name: s.stop,
      mode: s.mode,
      lines: s.lines ?? [],
      lat: s.lat,
      lng: s.lng,
      from: "uni" as const,
      source_url: s.source_url ?? null,
      checked_on: s.checked_on ?? null,
    }));
  for (const f of fc?.features ?? []) {
    if (!isStation(f)) continue;
    const point = toLatLng(f.geometry.coordinates);
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) continue;
    const duplicate = out.some(
      (s) => s.from === "uni" && haversineKm(s, point) < 0.12,
    );
    if (duplicate) continue;
    out.push({
      name: f.properties.name ?? "Station",
      mode: f.properties.mode,
      lines: f.properties.lines ?? [],
      ...point,
      from: "osm",
    });
  }
  return out;
}

/** The n stops closest to a point, nearest first, each with its distance in km. */
export function nearestStops(
  point: LatLng,
  stops: readonly StopPoint[],
  n = 3,
): NearStop[] {
  return stops
    .map((s) => ({ ...s, km: haversineKm(point, s) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, Math.max(0, n));
}

// ---------- Walking, and homes near a campus ----------

/** Straight-line km is stretched to street km by this factor. */
export const WALK_DETOUR = 1.25;
/** Average walking speed in km/h. */
export const WALK_KMH = 4.8;

export type NearHome<P> = P & { km: number };

/**
 * Homes within a hard radius of the campus (default 6 km), nearest first.
 * Never falls back to another city: an empty result means none nearby.
 */
export function homesNear<
  P extends { latitude?: number | null; longitude?: number | null },
>(
  uni: { centroid: LatLng },
  properties: readonly P[],
  radiusKm = 6,
): NearHome<P>[] {
  const out: NearHome<P>[] = [];
  for (const p of properties) {
    if (typeof p.latitude !== "number" || typeof p.longitude !== "number")
      continue;
    if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) continue;
    const km = haversineKm({ lat: p.latitude, lng: p.longitude }, uni.centroid);
    if (km <= radiusKm) out.push({ ...p, km });
  }
  return out.sort((a, b) => a.km - b.km);
}
