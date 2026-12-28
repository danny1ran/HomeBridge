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
