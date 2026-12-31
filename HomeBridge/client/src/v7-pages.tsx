import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { ArrowRight, ChevronDown, MapPin, Search, SlidersHorizontal } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { demoProperties, photos } from "../../shared/demo";
import type { Property } from "../../shared/types";
import { filtersSchema } from "../../shared/validation";
import { PropertyCard, PropertyImage } from "./components";
import { api, configured, Loading, Notice, useAuth, useLoad } from "./lib";
import { useLocalFavorites } from "./local-favorites";
import { PropertyMap } from "./lazy-property-map";
import { rentalMapAreas } from "./rental-areas";
import { PlanReturnLink } from "./plan-return";
import { hasMapPin, listLink } from "./listing-views";
import { canonicalCity, cityKey, cityMatches, SERVED_CITIES } from "../../shared/cities";

// The cities the product searches by, read from shared/cities.ts so the chips
// here, the homepage city cards, the rentals map areas and the server's own
// filter cannot drift apart again.
const mapCities = SERVED_CITIES;
export const roomTypes = ["Private room", "Shared room", "Studio", "Entire apartment"];

export function RentalsMap() {
  const { data, error, loading } = useLoad(
    () => configured ? api<Property[]>("/properties?sort=price-low") : Promise.resolve(demoProperties),
    [],
  );
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState("");
  const searchToggle = useRef<HTMLButtonElement>(null);
  const filterPanel = useRef<HTMLDivElement>(null);
  const [filterError, setFilterError] = useState("");
  const navigate = useNavigate();
  const { savedIds } = useAuth();
  const localFavorites = useLocalFavorites();
  const favorites = configured ? savedIds : localFavorites;
  /* THE CITY IN THE URL, not just the ones this page has a chip for. It used
     to be read through mapCities.find, so ?city=York was dropped and the map
     listed EVERY city while GET /api/properties answered the same query with
     nothing. That is the two-surfaces disagreement in its other direction, so
     the city is taken as written and canonicalised when it is one the product
     searches by, which is what makes the chip below show as pressed for
     ?city=toronto as well as ?city=Toronto. */
  const requestedCity = params.get("city")?.trim() ?? "";
  const city = canonicalCity(requestedCity) ?? requestedCity;
  const savedOnly = params.get("tab") === "saved";
  const searchOpen = params.get("search") === "1";
  const max = params.get("max")?.trim();
  const parsedBudget = max ? Number(max) : NaN;
  const budget = Number.isInteger(parsedBudget) && parsedBudget >= 0 ? parsedBudget : null;
  const selectedRooms = params.getAll("room_type").filter(type => roomTypes.includes(type));
  const personalized = params.get("tab") === "for-you";
  const move = params.get("move") ?? "";
  const campus = params.get("campus") ?? "";
  const filterKeys = ["city", "university", "min", "max", "room_type", "bedrooms", "available", "sort"];
  const activeFilterCount = filterKeys.filter(key => key !== "sort" && Boolean(params.get(key))).length;
  const filtered = activeFilterCount > 0;
  const min = params.get("min")?.trim();
  const university = params.get("university") || (personalized ? campus : "");
  const bedrooms = params.get("bedrooms");
  const available = params.get("available") ?? "";
  const sort = params.get("sort") ?? "price-low";
  const universities = Array.from(new Set((data ?? []).map(home => home.university).filter(Boolean))).sort();
  const homes = (data ?? []).filter(home =>
    (!savedOnly || favorites.includes(home.id)) &&
    (!min || home.monthly_rent >= Number(min)) &&
    (budget === null || home.monthly_rent <= budget) &&
    (!selectedRooms.length || selectedRooms.includes(home.room_type)) &&
    (!university || home.university === university) &&
    (!bedrooms || home.bedrooms === Number(bedrooms)) &&
    (!available || home.available_from <= available))
    .sort((a, b) => {
      if (sort === "newest") return b.created_at.localeCompare(a.created_at);
      if (sort === "price-high") return b.monthly_rent - a.monthly_rent;
      return (move && personalized ? Number(a.available_from > move) - Number(b.available_from > move) : 0)
        || a.monthly_rent - b.monthly_rent;
    });
  /* cityMatches, not an inline comparison: the API asked a substring question
     here while this line asked an equality one, so a listing typed "Toronto,
     ON" was in the API's answer and off the map. Both call the same predicate
     now. */
  const cityHomes = homes.filter(home => cityMatches(home.city, city));
  /* The list said "105 homes" beside a map drawing 54 and neither
     number explained the other. 64 of the 119 active listings carry no map pin
     at all, so the surface the site leads with cannot show them. The count now
     says what it counts, and where some of the homes are missing from the map
     it says how many and why. Nothing is moved onto the map to close the gap:
     a listing with no pin has no place on it. */
  const pinnedCityHomes = cityHomes.filter(hasMapPin).length;
  const unpinnedCityHomes = cityHomes.length - pinnedCityHomes;
  /* Which cities the map can draw anything in. A chip for a city with no
     pinned home leads to an empty map, so it says so before it is pressed. */
  const pinnedByCity = new Map<string, number>();
  for (const home of homes) {
    if (!hasMapPin(home)) continue;
    const key = cityKey(home.city);
    pinnedByCity.set(key, (pinnedByCity.get(key) ?? 0) + 1);
  }
  const pinnedIn = (name: string) => pinnedByCity.get(cityKey(name)) ?? 0;

  useEffect(() => {
    if (searchOpen) filterPanel.current?.querySelector("select")?.focus({ preventScroll: true });
  }, [searchOpen]);

  function chooseCity(next: string) {
    setSelectedId("");
    setParams(current => {
      const query = new URLSearchParams(current);
      if (next) query.set("city", next);
      else query.delete("city");
      return query;
    });
  }

  function setSavedOnly(next: boolean) {
    setSelectedId("");
    setParams(current => {
      const query = new URLSearchParams(current);
      if (next) query.set("tab", "saved");
      else query.set("tab", "all");
      return query;
    });
  }

  function toggleSearch(event: MouseEvent<HTMLButtonElement>) {
    searchToggle.current = event.currentTarget;
    setParams(current => {
      const query = new URLSearchParams(current);
      if (searchOpen) query.delete("search");
      else query.set("search", "1");
      return query;
    }, { replace: true });
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const entries = Object.fromEntries(Array.from(values.entries()).filter(([, value]) => String(value).trim()));
    const result = filtersSchema.safeParse(entries);
    if (!result.success) {
      setFilterError(result.error.issues[0].message);
      return;
    }
    setFilterError("");
    setSelectedId("");
    setParams(current => {
      const query = new URLSearchParams(current);
      for (const key of filterKeys) {
        const value = String(values.get(key) ?? "").trim();
        if (value) query.set(key, value);
        else query.delete(key);
      }
      query.delete("search");
      return query;
    });
    searchToggle.current?.focus({ preventScroll: true });
  }

  function clearFilters() {
    setSelectedId("");
    setFilterError("");
    setParams(current => {
      const query = new URLSearchParams(current);
      for (const key of filterKeys) query.delete(key);
      return query;
    });
  }

  return (
    <div className="v7-page v7-map-workspace">
      <section className="v7-map-sidebar" aria-labelledby="v7-map-title" data-search-open={searchOpen}>
        <div className="v7-map-sidebar-top">
          <PlanReturnLink className="v7-map-plan-link" />
          <h1 id="v7-map-title">{savedOnly ? "Saved homes" : city ? `Homes in ${city}` : "Homes in Ontario"}</h1>
          <nav className="v7-map-tabs" aria-label="Rental views">
            {campus && <button type="button" aria-pressed={personalized} onClick={() => setParams(current => { const query = new URLSearchParams(current); query.set("tab", "for-you"); return query; })}>For you</button>}
            <button type="button" aria-pressed={!savedOnly && !personalized} onClick={() => setSavedOnly(false)}>All</button>
            <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly(true)}>Saved</button>
          </nav>
          {campus && personalized && (
            <div className="v7-preference-chips">
              {budget !== null && <span>UP TO ${budget.toLocaleString("en-CA")}</span>}
              <span>{university}</span>
              {selectedRooms.map(room => <span key={room}>{room}</span>)}
              <Link to="/start">Retake questionnaire</Link>
            </div>
          )}
          <button className="v7-map-search-link" type="button" aria-expanded={searchOpen} aria-controls="v7-map-filters" onClick={toggleSearch}>
            <span><strong>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</strong><small>Filter by city, budget, and room type</small></span>
            <ChevronDown size={17} aria-hidden="true" />
          </button>
          <div ref={filterPanel} id="v7-map-filters" className="motion-collapse" data-open={searchOpen} aria-hidden={!searchOpen} inert={!searchOpen} onKeyDown={event => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setParams(current => { const query = new URLSearchParams(current); query.delete("search"); return query; }, { replace: true });
              searchToggle.current?.focus({ preventScroll: true });
            }
          }}>
            <div className="motion-collapse-clip"><form className="v7-map-filter-form" onSubmit={applyFilters} key={params.toString()}>
              <label>City
                <select name="city" defaultValue={city}>
                  <option value="">All cities</option>
                  {mapCities.map(name => <option key={name}>{name}</option>)}
                </select>
              </label>
              <label>University
                <select name="university" defaultValue={params.get("university") ?? ""}>
                  <option value="">{personalized && campus ? `Use my campus (${campus})` : "All universities"}</option>
                  {universities.map(name => <option key={name}>{name}</option>)}
                </select>
              </label>
              <label>Min monthly rent (CAD)
                <input type="number" name="min" min="0" step="1" defaultValue={min ?? ""} placeholder="No minimum" />
              </label>
              <label>Max monthly rent (CAD)
                <input type="number" name="max" min="0" step="1" defaultValue={budget ?? ""} placeholder="Any budget" />
              </label>
              <label>Room type
                <select name="room_type" defaultValue={selectedRooms[0] ?? ""}>
                  <option value="">All room types</option>
                  {roomTypes.map(type => <option key={type}>{type}</option>)}
                </select>
              </label>
              <label>Bedrooms
                <select name="bedrooms" defaultValue={bedrooms ?? ""}>
                  <option value="">Any</option>
                  {[0, 1, 2, 3, 4].map(count => <option key={count} value={count}>{count === 0 ? "Studio" : count}</option>)}
                </select>
              </label>
              <label>Available by
                <input type="date" name="available" defaultValue={available} />
              </label>
              <label>Sort by
                <select name="sort" defaultValue={sort}>
                  <option value="price-low">Price: low to high</option>
                  <option value="price-high">Price: high to low</option>
                  <option value="newest">Newest first</option>
                </select>
              </label>
              {filterError && <div className="v7-map-filter-error"><Notice error>{filterError}</Notice></div>}
              <button className="button" type="submit"><Search size={16} />Apply filters</button>
            </form></div>
          </div>
          {filtered && <button type="button" className="v7-clear-filters" onClick={clearFilters}>Clear filters</button>}
        </div>
        <div className="v7-map-list" id="v7-map-list" role="group" aria-label={savedOnly ? "Saved rentals" : "Matching rentals"}>
          {loading ? <Loading /> : error ? <Notice error>{error}</Notice> : cityHomes.length ? (
            <>
              <p className="v7-map-count" role="status">{cityHomes.length} {configured ? "" : "sample "}{cityHomes.length === 1 ? "home" : "homes"}</p>
              {unpinnedCityHomes > 0 && (
                <p className="v7-map-pin-note">
                  {pinnedCityHomes === 0
                    ? `None of ${cityHomes.length === 1 ? "this home" : `these ${cityHomes.length} homes`} is on the map yet: no owner has placed a pin, so the map beside this list is empty. The list is complete.`
                    : `${pinnedCityHomes} of them are on the map. The other ${unpinnedCityHomes} have no pin from their owner yet, so they are in this list only.`}
                </p>
              )}
              <Link className="v7-clear-filters" to={listLink(params)}>See these homes as a list</Link>
              {cityHomes.map(home => (
                <div className="v7-map-list-item" key={home.id} data-selected={selectedId === home.id}>
                  <PropertyCard property={home} />
                </div>
              ))}
            </>
          ) : <p className="v7-map-count" role="status">{savedOnly && !filtered ? "No saved homes yet." : "No homes match your filters."}</p>}
        </div>
      </section>
      <section className="v7-map-panel" aria-label="Map of rental areas">
        <div className="v7-map-toolbar">
          <div className="v7-map-cities" role="group" aria-label="Filter map by city">
          <button type="button" aria-pressed={!city} onClick={() => chooseCity("")}>All</button>
          {mapCities.map(name => <button
            type="button"
            key={name}
            aria-pressed={city === name}
            data-unpinned={pinnedIn(name) === 0 || undefined}
            aria-label={pinnedIn(name) === 0 ? `${name}, nothing on the map yet, list only` : undefined}
            title={pinnedIn(name) === 0 ? `${name} has no homes on the map yet. The list still works.` : undefined}
            onClick={() => chooseCity(name)}
          >{name}</button>)}
          </div>
          <button className="v7-map-filter-toggle" type="button" aria-expanded={searchOpen} aria-controls="v7-map-filters" onClick={toggleSearch}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </button>
        </div>
        <PropertyMap
          properties={homes}
          selectedId={cityHomes.some(home => home.id === selectedId) ? selectedId : ""}
          onSelect={setSelectedId}
          onDetails={id => navigate(`/properties/${id}`, { state: { mapReturnTo: `/map?${params}` } })}
          cityExplorer={{
            areas: rentalMapAreas,
            selectedCity: city,
            activeCity: city || null,
            onSelectCity: chooseCity,
            onShowAllCities: () => chooseCity(""),
            showCitySummaries: true,
          }}
        />
      </section>
    </div>
  );
}

export function EditorialHero({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <header className="v7-editorial-hero">
      <div>
        <p className="v7-label">{label}</p>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
    </header>
  );
}

const landlordSteps = [
  ["List your place", "Add photos, the monthly rent, what’s included, and the nearest campus."],
  ["Set viewing times", "Choose hours that work for you. Students see those times in their own time zone."],
  ["Show it live", "Meet students over a video call or in person. RabbitNest doesn’t handle rent or deposits."],
];

export function Landlords() {
  const { profile } = useAuth();
  const [previewed, setPreviewed] = useState(false);
  return (
    <div className="v7-page">
      <EditorialHero label="For landlords" title="Meet students before they land.">
        List your place, publish your available times, and meet students before they move.
      </EditorialHero>
      <div className="v7-editorial-content">
        <ol className="v7-landlord-steps">
          {landlordSteps.map(([title, copy], i) => (
            <li key={title}>
              <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <h2>{title}</h2>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
        <section className="v7-landlord-card" aria-labelledby="landlord-start-title">
          <PropertyImage src={photos[0]} alt="A sunlit living room with seating and plants" />
          <div>
            <p className="v7-label">{configured ? "Get started" : "Early access preview"}</p>
            <h2 id="landlord-start-title">{configured ? "List your rental on RabbitNest" : "Join the landlord list"}</h2>
            {configured ? (
              <>
                <p>Create a landlord account or sign in to add your first property.</p>
                <Link className="v7-button" to={profile?.role === "landlord" ? "/listings/new" : "/register?role=landlord"}>List your property <ArrowRight size={17} /></Link>
              </>
            ) : (
              <>
                <p>Try the signup form with a sample email. The preview keeps it on this page.</p>
                <form onSubmit={event => {
                  event.preventDefault();
                  event.currentTarget.reset();
                  setPreviewed(true);
                }}>
                  <label className="sr-only" htmlFor="landlord-preview-email">Sample email address</label>
                  <input id="landlord-preview-email" type="email" placeholder="you@example.com" autoComplete="off" required />
                  <button className="v7-button" type="submit">Join</button>
                </form>
                {previewed && <p role="status"><MapPin size={15} /> Preview complete. No email was sent or saved.</p>}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
