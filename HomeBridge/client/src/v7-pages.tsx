import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, ChevronDown, MapPin, Search } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { demoProperties, photos } from "../../shared/demo";
import type { Property } from "../../shared/types";
import { PropertyCard, PropertyImage } from "./components";
import { api, configured, Loading, Notice, useAuth, useLoad } from "./lib";
import { useLocalFavorites } from "./local-favorites";
import { PropertyMap } from "./property-map";
import { rentalMapAreas } from "./rental-areas";

const mapCities = ["North York", "Toronto", "Mississauga", "Hamilton", "Waterloo"];
export const roomTypes = ["Private room", "Shared room", "Studio", "Entire apartment"];

export function RentalsMap() {
  const { data, error, loading } = useLoad(
    () => configured ? api<Property[]>("/properties?sort=price-low") : Promise.resolve(demoProperties),
    [],
  );
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState("");
  const searchToggle = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const { savedIds } = useAuth();
  const localFavorites = useLocalFavorites();
  const favorites = configured ? savedIds : localFavorites;
  const city = mapCities.find(name => name === params.get("city")) ?? "";
  const savedOnly = params.get("tab") === "saved";
  const searchOpen = params.get("search") === "1";
  const max = params.get("max")?.trim();
  const parsedBudget = max ? Number(max) : NaN;
  const budget = Number.isInteger(parsedBudget) && parsedBudget >= 0 ? parsedBudget : null;
  const selectedRooms = params.getAll("room_type").filter(type => roomTypes.includes(type));
  const roomType = selectedRooms[0] ?? "";
  const personalized = params.get("tab") === "for-you";
  const allView = params.get("tab") === "all";
  const move = params.get("move") ?? "";
  const campus = params.get("campus") ?? "";
  const filtered = Boolean(city || budget !== null || roomType);
  const homes = (data ?? []).filter(home =>
    (!savedOnly || favorites.includes(home.id)) &&
    (allView || budget === null || home.monthly_rent <= budget) &&
    (allView || !selectedRooms.length || selectedRooms.includes(home.room_type)))
    .sort((a, b) => (move && !allView ? Number(a.available_from > move) - Number(b.available_from > move) : 0) || a.monthly_rent - b.monthly_rent);
  const cityHomes = homes.filter(home => allView || !city || home.city.trim().toLowerCase() === city.toLowerCase());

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

  function toggleSearch() {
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
    setSelectedId("");
    setParams(current => {
      const query = new URLSearchParams(current);
      for (const key of ["city", "max", "room_type"]) {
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
    setParams(current => {
      const query = new URLSearchParams(current);
      for (const key of ["city", "max", "room_type"]) query.delete(key);
      return query;
    });
  }

  return (
    <div className="v7-page v7-map-workspace">
      <section className="v7-map-sidebar" aria-labelledby="v7-map-title" data-search-open={searchOpen}>
        <div className="v7-map-sidebar-top">
          <h1 id="v7-map-title">{savedOnly ? "Saved homes" : !allView && city ? `Homes in ${city}` : "Homes in Ontario"}</h1>
          <nav className="v7-map-tabs" aria-label="Rental views">
            {campus && <button type="button" aria-pressed={personalized} onClick={() => setParams(current => { const query = new URLSearchParams(current); query.set("tab", "for-you"); return query; })}>For you</button>}
            <button type="button" aria-pressed={!savedOnly && !personalized} onClick={() => setSavedOnly(false)}>All</button>
            <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly(true)}>Saved</button>
          </nav>
          {campus && !allView && <div className="v7-preference-chips"><span>UP TO ${budget?.toLocaleString("en-CA")}</span><span>{campus}</span>{selectedRooms.map(room => <span key={room}>{room}</span>)}<Link to="/start">Edit answers</Link></div>}
          <button ref={searchToggle} className="v7-map-search-link" type="button" aria-expanded={searchOpen} aria-controls="v7-map-filters" onClick={toggleSearch}>
            <span><strong>Find homes that fit you</strong><small>Filter by city, budget, and room type</small></span>
            <ChevronDown size={17} aria-hidden="true" />
          </button>
          <div id="v7-map-filters" hidden={!searchOpen}>
            {searchOpen && <form className="v7-map-filter-form" onSubmit={applyFilters} key={JSON.stringify([city, budget, roomType])}>
              <label>City
                <select name="city" defaultValue={city}>
                  <option value="">All cities</option>
                  {mapCities.map(name => <option key={name}>{name}</option>)}
                </select>
              </label>
              <label>Max monthly rent (CAD)
                <input type="number" name="max" min="0" step="1" defaultValue={budget ?? ""} placeholder="Any budget" />
              </label>
              <label>Room type
                <select name="room_type" defaultValue={roomType}>
                  <option value="">All room types</option>
                  {roomTypes.map(type => <option key={type}>{type}</option>)}
                </select>
              </label>
              <button className="button" type="submit"><Search size={16} />Apply filters</button>
            </form>}
          </div>
          {filtered && <button type="button" className="v7-clear-filters" onClick={clearFilters}>Clear filters</button>}
        </div>
        <div className="v7-map-list" id="v7-map-list" aria-label={savedOnly ? "Saved rentals" : "Matching rentals"}>
          {loading ? <Loading /> : error ? <Notice error>{error}</Notice> : cityHomes.length ? (
            <>
              <p className="v7-map-count" role="status">{cityHomes.length} {configured ? "" : "sample "}{cityHomes.length === 1 ? "home" : "homes"}</p>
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
        <div className="v7-map-cities" role="group" aria-label="Filter map by city">
          <button type="button" aria-pressed={!city} onClick={() => chooseCity("")}>All</button>
          {mapCities.map(name => <button type="button" key={name} aria-pressed={city === name} onClick={() => chooseCity(name)}>{name}</button>)}
        </div>
        <PropertyMap
          properties={allView ? (data ?? []) : homes}
          selectedId={cityHomes.some(home => home.id === selectedId) ? selectedId : ""}
          onSelect={setSelectedId}
          onDetails={id => navigate(`/properties/${id}`)}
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
