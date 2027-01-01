/* THE ONE QUESTION THE CITY FILTER ASKS, in one place, for every surface.
 *
 * It used to ask two. GET /api/properties filtered the city with a
 * case-insensitive SUBSTRING match, and the rentals map and the homepage city
 * cards filtered it with EXACT EQUALITY on the trimmed, lower-cased value. With
 * one city nothing can tell the difference. With the five cities CAMPUSES
 * already ships, two names for one municipality (Toronto and North York) and a
 * free-text column made the disagreement reachable: a listing saved as
 * "Toronto, ON" was found by the API and missing from the map, and a query of
 * "York" matched "North York" and "York University" on the API alone.
 *
 * WHICH BEHAVIOUR IS RIGHT, and the answer is neither comparison on its own.
 * Substring matching is wrong because the product's own city names are
 * substrings of one another: "York" is inside "North York", and the university
 * names a landlord picks from are inside nothing but themselves only by luck.
 * A student pressing the Toronto chip is not asking for every city whose name
 * contains "Toronto"; she is asking for Toronto. Exact equality asks the right
 * question and used to answer it against a value nobody had normalised, so the
 * answer depended on what the landlord typed. So the value is normalised where
 * it is WRITTEN (see storedCity, used by shared/validation.ts), and both
 * surfaces compare the normalised value EXACTLY.
 *
 * WHAT NORMALISATION MEANS HERE, and the two halves are deliberately not the
 * same:
 *
 *   cityKey      what READING a row asks: trim, collapse runs of whitespace,
 *                case-fold. Nothing else, because this is the only normalisation
 *                a PostgREST filter can reproduce. `ilike` is case-insensitive
 *                equality when the pattern holds no wildcard, so the server and
 *                the client can ask one question only for as long as that
 *                question is exactly this one.
 *   storedCity   what WRITING a row does: the same, plus a trailing province
 *                suffix removed and the canonical spelling of a served city
 *                substituted. It may be more generous than cityKey because it
 *                runs once, in Node, with the whole string in hand.
 *
 * WHAT THIS DOES NOT DO. It does not migrate anything. A row already holding
 * "Toronto, ON" is matched by neither surface now, where before it was matched
 * by one; no such row exists (152 of 152 active listings read on 30 December
 * 2026 hold exactly one of the five names below, with no suffix, no stray case
 * and no stray whitespace), nothing in the product writes one any more, and
 * the landlord is told when what he typed is not a city this product searches
 * by. It also does not constrain the column: a landlord in a city RabbitNest
 * does not serve can still publish, which campuses.ts says in as many words.
 */

/**
 * The cities the product searches by: the chips on /map, the homepage city
 * cards and the areas on the rentals map. These are the cities of CAMPUSES
 * (client/src/uni/campuses.ts), which cannot be imported here because shared/
 * is read by the server and client/ is not. The two lists are held to each
 * other by a test rather than by a comment.
 */
export const SERVED_CITIES: readonly string[] = [
  "North York",
  "Toronto",
  "Mississauga",
  "Hamilton",
  "Waterloo",
];

/** ", ON", " Ontario", ", Ont." and the rest of what a landlord types after a city. */
const PROVINCE_SUFFIX = /\s*,?\s*(?:on|ont|ontario)\.?$/i;

/**
 * The value a comparison reads: trimmed, internal whitespace collapsed,
 * case-folded. Deliberately no more than a PostgREST `ilike` can reproduce.
 */
export function cityKey(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

/** The product's own spelling of a served city, or null for anything else. */
export function canonicalCity(value: string): string | null {
  const bare = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  const stripped = bare.replace(PROVINCE_SUFFIX, "").trim();
  const candidates = stripped ? [bare, stripped] : [bare];
  for (const candidate of candidates) {
    const key = cityKey(candidate);
    const found = SERVED_CITIES.find((city) => cityKey(city) === key);
    if (found) return found;
  }
  return null;
}

/**
 * What goes in the column. A served city however it was typed becomes the
 * product's own spelling of it; anything else keeps the landlord's words, tidied
 * of the whitespace that would otherwise decide whether his listing is found.
 */
export function storedCity(value: string): string {
  return (
    canonicalCity(value) ?? value.normalize("NFKC").trim().replace(/\s+/g, " ")
  );
}

/**
 * Is this listing in this city? The one predicate both surfaces call. An empty
 * wanted city means every city, which is how "All cities" is spelled on /map.
 */
export function cityMatches(stored: string, wanted: string): boolean {
  if (!wanted.trim()) return true;
  return cityKey(stored) === cityKey(wanted);
}

/** True when the product searches by this city, however it was typed. */
export function isServedCity(value: string): boolean {
  return canonicalCity(value) !== null;
}

/** "North York, Toronto, Mississauga, Hamilton or Waterloo", for the landlord. */
export function servedCityList(): string {
  const names = [...SERVED_CITIES];
  const last = names.pop();
  return `${names.join(", ")} or ${last}`;
}
