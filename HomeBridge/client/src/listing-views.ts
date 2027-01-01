// The listings have two views of the same homes: the map at /map and the list at
// /browse. These build the link from one view to the other, carrying only the
// filters both views spell the same way, so neither view is a dead end and a
// student does not lose what they narrowed when they switch.
//
// /map also holds view state the list has no use for (tab, search, campus, move)
// and /browse holds paging (page, size). Neither is carried.

/** The filter names /map and /browse both read, spelled the same way in both. */
export const SHARED_FILTERS = [
  "city",
  "university",
  "min",
  "max",
  "room_type",
  "bedrooms",
  "available",
  "sort",
] as const;

/**
 * The shared filters that are actually set, in a fixed order so the same filters
 * always produce the same link. /map accepts several room_type values; the list
 * takes one, so only the first is carried.
 */
export function sharedFilters(
  search: URLSearchParams | string,
): URLSearchParams {
  const from =
    typeof search === "string" ? new URLSearchParams(search) : search;
  const carried = new URLSearchParams();
  for (const name of SHARED_FILTERS) {
    const value = from.get(name)?.trim();
    if (value) carried.set(name, value);
  }
  return carried;
}

/** The same homes as a list, with the filters kept. */
export function listLink(search: URLSearchParams | string): string {
  const carried = sharedFilters(search).toString();
  return carried ? `/browse?${carried}` : "/browse";
}

/** The same homes on the map, with the filters kept. */
export function mapLink(search: URLSearchParams | string): string {
  const carried = sharedFilters(search).toString();
  return carried ? `/map?${carried}` : "/map";
}

/**
 * Whether the map can draw this home. The map plots a listing only when both
 * coordinates are real numbers inside their range, so this is the one test that
 * decides whether a listing exists on the map or only in the list. It lives
 * here, beside the two views, so the dashboard can warn a landlord with the
 * same rule the map applies and a test can check it without a browser.
 */
export function hasMapPin(home: {
  latitude?: number | null;
  longitude?: number | null;
}): boolean {
  return (
    Number.isFinite(home.latitude) &&
    Number.isFinite(home.longitude) &&
    Math.abs(home.latitude!) <= 90 &&
    Math.abs(home.longitude!) <= 180
  );
}

/**
 * Whether a student could book this home right now. A listing with no live
 * viewing time in the future opens, reads well, and then offers nothing to
 * press: book_viewing has no slot to take, so the home is a dead end however
 * the student arrived at it.
 *
 * It lives here beside hasMapPin for the same reason that one does. The
 * landlord's card warns about a missing map pin with the rule the map itself
 * applies; this warns about a missing time with the rule the booking itself
 * applies, and a test can check both without a browser.
 *
 * The emptiness is decided by the server, not here. GET /api/listings embeds
 * `viewing_slots(id)` already filtered to removed=false and start_time in the
 * future and limited to one row, so an empty array means "no bookable time"
 * and a one-element array means "at least one". This function deliberately
 * does not look at start_time: it has no clock it can trust, and duplicating
 * the filter in the browser would be the second copy of a rule that
 * 015_one_rule_one_place.sql exists to forbid.
 *
 * `undefined` is "not asked for", which is what every other route answers,
 * and it must not draw a warning. Only an array that is present and empty is
 * a dead end.
 */
export function hasBookableTime(home: {
  viewing_slots?: { id: string }[];
}): boolean {
  return home.viewing_slots === undefined || home.viewing_slots.length > 0;
}

/**
 * A point on the map, and every home pinned at exactly that point.
 *
 * Fifty of the fifty-four pinned Hamilton listings carry the same
 * coordinate pair, so the map drew one dot where the data holds fifty homes and
 * a click opened one of them with nothing saying the other forty-nine were
 * underneath. They cannot separate at any zoom, because the coordinates are
 * equal. Grouping is on the coordinates AS GIVEN, to six decimal places, which
 * is about 11cm: two homes are merged only when the owners placed the pin at
 * the same place, never because they are near each other. Nothing is moved,
 * nothing is invented, and a home pinned on its own is a group of one and draws
 * exactly the pin it drew before.
 */
export type PinGroup<T> = {
  /** The coordinate pair, as text, which is what the homes share. */
  key: string;
  latitude: number;
  longitude: number;
  /** Every home at this point, in the order the caller gave them. */
  homes: T[];
};

export function groupByPin<
  T extends { latitude?: number | null; longitude?: number | null },
>(homes: T[]): PinGroup<T>[] {
  const groups = new Map<string, PinGroup<T>>();
  for (const home of homes) {
    if (!hasMapPin(home)) continue;
    const latitude = home.latitude!;
    const longitude = home.longitude!;
    const key = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
    const found = groups.get(key);
    if (found) found.homes.push(home);
    else groups.set(key, { key, latitude, longitude, homes: [home] });
  }
  return [...groups.values()];
}

/** What a city's pin says to a screen reader: everything the badge shows. */
export const cityPinName = (city: string, count: number, lowestRent: string) =>
  `${city}, ${count} ${count === 1 ? "home" : "homes"}, from ${lowestRent} per month`;
