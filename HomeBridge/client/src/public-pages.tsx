import {OwnerAds} from "./owner-ads";
import { CompareAds } from "./compare-ads";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Link,
  useSearchParams,
  useParams,
  useNavigate,
  useLocation,
} from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  MapPin,
  Globe,
  Check,
  Video,
  House,
  SlidersHorizontal,
  BedDouble,
  Bath,
  UserRound,
  X,
} from "lucide-react";
import { demoProperties } from "../../shared/demo";
import type { ListingOwner, Property, Slot } from "../../shared/types";
import { timezone as timezoneSchema } from "../../shared/validation";
import {
  api,
  configured,
  dateTime,
  Loading,
  message,
  money,
  monthOnly,
  Notice,
  useAuth,
  useLoad,
} from "./lib";
import {
  Empty,
  PropertyCard,
  features,
  PropertyImage,
} from "./components";
import { FaqItem } from "./motion";
import { ViewingWalkthrough } from "./viewing-walkthrough";
import { LandingV7 } from "./landing-v7";
import { EditorialHero, roomTypes } from "./v7-pages";
import { PlanReturnLink, housingUni } from "./plan-return";
import { PropertyMap } from "./lazy-property-map";
import { PropertyGallery } from "./property-gallery";
import { mapLink, hasMapPin } from "./listing-views";
import { CAMPUSES } from "./uni/campuses";

export function Home() {
  const { data } = useLoad(
    () =>
      configured
        ? api<Property[]>("/properties?sort=newest")
        : Promise.resolve(demoProperties),
    [],
  );
  return (
    <LandingV7
      homes={data ?? []}
      demo={!configured}
      support={(
        <section className="section faq-section">
          <div>
            <p className="eyebrow">BEFORE YOU MAKE YOUR MOVE</p>
            <h2>Frequently asked questions</h2>
            <Link className="safety-link" to="/safety">
              <span>Rent smart. Stay informed.</span>
              <p>Learn the warning signs and questions to ask.</p>
              <span className="text-link">
                Read our rental safety guide <ArrowUpRight size={17} />
              </span>
            </Link>
          </div>
          <div className="faq">
            {[
              [
                "Can I view a home before arriving in Canada?",
                "Yes. Choose a virtual viewing from the times a landlord has made available. Your appointment displays in your preferred time zone.",
              ],
              [
                "Are properties and landlords verified?",
                "No. RabbitNest does not verify landlords or guarantee listings. Always check the property, the person offering it, and the terms before making a commitment.",
              ],
              [
                "Do I pay rent through RabbitNest?",
                "No. RabbitNest is for discovering properties and booking viewings. We do not collect rent, deposits, or other rental payments.",
              ],
              [
                "Can I cancel a viewing?",
                "Yes. You can cancel an upcoming confirmed appointment from Appointments. The slot becomes available for other students.",
              ],
            ].map(([q, a]) => (
              <FaqItem key={q} question={q} answer={a} />
            ))}
          </div>
        </section>
      )}
    />
  );
}
export function Browse() {
  const [params, setParams] = useSearchParams();
  const [filterError, setFilterError] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const query = new URLSearchParams(params);
  query.delete("page");
  query.delete("size");
  const key = query.toString();
  const pageSize = [3, 6, 12, 15].includes(Number(params.get("size"))) ? Number(params.get("size")) : configured ? 6 : 15;
  const filterNames: Record<string, string> = {
    city: "City",
    university: "University",
    min: "Min rent",
    max: "Max rent",
    room_type: "Room type",
    bedrooms: "Bedrooms",
    available: "Available by",
  };
  const activeFilters = Array.from(params.entries()).filter(
    ([name, value]) => filterNames[name] && value,
  );
  function removeFilter(name?: string) {
    const next = new URLSearchParams(params);
    if (name) next.delete(name);
    else for (const key of Object.keys(filterNames)) next.delete(key);
    next.delete("page");
    setFilterError("");
    setParams(next);
  }
  function filterValue(name: string, value: string) {
    if (name === "min" || name === "max") return money(Number(value));
    if (name === "bedrooms" && value === "0") return "Studio";
    return value;
  }
  const { data, error, loading } = useLoad(() => {
    if (configured) return api<Property[]>(`/properties?${key}`);
    let list = demoProperties.filter(
      (p) =>
        (!params.get("city") ||
          p.city.toLowerCase() === params.get("city")!.toLowerCase()) &&
        (!params.get("university") ||
          p.university === params.get("university")) &&
        (!params.get("min") || p.monthly_rent >= Number(params.get("min"))) &&
        (!params.get("max") || p.monthly_rent <= Number(params.get("max"))) &&
        (!params.get("room_type") || p.room_type === params.get("room_type")) &&
        (!params.get("bedrooms") ||
          p.bedrooms === Number(params.get("bedrooms"))) &&
        (!params.get("available") ||
          p.available_from <= params.get("available")!),
    );
    list = [...list].sort((a, b) =>
      params.get("sort") === "price-low"
        ? a.monthly_rent - b.monthly_rent
        : params.get("sort") === "price-high"
          ? b.monthly_rent - a.monthly_rent
          : b.created_at.localeCompare(a.created_at),
    );
    return Promise.resolve(list);
  }, [key]);
  const pageCount = Math.max(1, Math.ceil((data?.length || 0) / pageSize));
  const requestedPage = Number(params.get("page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, pageCount) : 1;
  const first = (page - 1) * pageSize;
  const visibleHomes = data?.slice(first, first + pageSize) || [];
  function changePage(nextPage: number, size = pageSize) {
    const next = new URLSearchParams(params);
    next.set("page", String(nextPage));
    next.set("size", String(size));
    setParams(next);
    requestAnimationFrame(() => {
      resultsRef.current?.focus({ preventScroll: true });
      resultsRef.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    });
  }
  function filter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      p = new URLSearchParams();
    for (const [k, v] of f) if (String(v).trim()) p.set(k, String(v).trim());
    if (params.has("size")) p.set("size", params.get("size")!);
    if (Number(p.get("min") || 0) > (p.has("max") ? Number(p.get("max")) : Infinity)) {
      setFilterError("Minimum rent cannot exceed maximum rent.");
      return;
    }
    setFilterError("");
    setParams(p);
  }
  return (
    <>
      <div className="page">
        <h1>Search student rentals by city, budget, and room type</h1>
        <p className="subtitle">
          Explore student-friendly spaces, on your terms.
        </p>
        <Link className="text-link" to={mapLink(params)}>
          See these homes on the map <ArrowRight size={15} />
        </Link>
        <button type="button" className="button secondary browse-filter-toggle" aria-expanded={filtersOpen} aria-controls="browse-filters" onClick={() => setFiltersOpen(!filtersOpen)}>Filters</button>
        <div className="browse-filter-motion" data-open={filtersOpen}><div className="motion-collapse-clip">
        <form id="browse-filters" key={key} className="filter-panel browse-filters" data-open={filtersOpen} onSubmit={filter}>
          <label>
            City
            <input
              name="city"
              placeholder="Any city"
              defaultValue={params.get("city") || ""}
            />
          </label>
          <label>
            University
            <select
              name="university"
              defaultValue={params.get("university") || ""}
            >
              <option value="">All universities</option>
              {/* Every campus the product names, read from uni/campuses.ts. This
                  filter used to hold its own copy: four names always, and the
                  other six only when Supabase was unconfigured, so the demo
                  offered ten campuses and the real deployment four. A student
                  looking for a home near Waterloo could filter for it in the
                  preview and not on the product. */}
              {CAMPUSES.map((campus) => (
                <option key={campus.name}>{campus.name}</option>
              ))}
            </select>
          </label>
          <label>
            Min rent (CAD)
            <input
              name="min"
              type="number"
              min="0"
              defaultValue={params.get("min") || ""}
              placeholder="No minimum"
            />
          </label>
          <label>
            Max rent (CAD)
            <input
              name="max"
              type="number"
              min={params.get("min") || 0}
              defaultValue={params.get("max") || ""}
              placeholder="No maximum"
            />
          </label>
          <label>
            Room type
            <select
              name="room_type"
              defaultValue={params.get("room_type") || ""}
            >
              <option value="">All types</option>
              {roomTypes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Bedrooms
            <select name="bedrooms" defaultValue={params.get("bedrooms") || ""}>
              <option value="">Any</option>
              {[0, 1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "Studio" : n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Available by
            <input
              name="available"
              type="date"
              defaultValue={params.get("available") || ""}
            />
          </label>
          <label>
            Sort by
            <select name="sort" defaultValue={params.get("sort") || "newest"}>
              <option value="newest">Newest first</option>
              <option value="price-low">Price: low to high</option>
              <option value="price-high">Price: high to low</option>
            </select>
          </label>
          <div className="filter-actions">
            <button className="button">
              <SlidersHorizontal size={16} />
              Apply filters
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setFilterError("");
                setParams({});
              }}
            >
              Reset
            </button>
          </div>
        </form>
        </div></div>
        {filterError && <Notice error>{filterError}</Notice>}
        {activeFilters.length > 0 && (
          <div className="active-filters" role="group" aria-label="Active search filters">
            {activeFilters.map(([name, value]) => (
              <button
                key={name}
                className="filter-chip"
                aria-label={`Remove ${filterNames[name]} filter: ${filterValue(name, value)}`}
                onClick={() => removeFilter(name)}
              >
                <span>
                  {filterNames[name]}:{" "}
                  <strong>{filterValue(name, value)}</strong>
                </span>
                <X size={13} aria-hidden="true" />
              </button>
            ))}
            <button className="text-button" onClick={() => removeFilter()}>
              Clear filters
            </button>
          </div>
        )}
        <div
          ref={resultsRef}
          tabIndex={-1}
          className="results-heading search-results-heading"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <strong>
            {loading
              ? "Finding your next home…"
              : error
                ? "Search unavailable"
                : `${data?.length || 0} ${data?.length === 1 ? "home" : "homes"} to explore`}
          </strong>
          <span>Prices in Canadian dollars / month</span>
        </div>
        {loading ? (
          <Loading />
        ) : error ? (
          <Notice error>{error}</Notice>
        ) : data?.length ? (
          <>
            <div className="search-result-tools">
              <span>Showing {first + 1}–{Math.min(first + pageSize, data.length)} of {data.length} homes</span>
              <label>Homes per page <select value={pageSize} onChange={(e) => changePage(1, Number(e.target.value))}>
                <option value={3}>3</option><option value={6}>6</option><option value={12}>12</option><option value={15}>15</option>
              </select></label>
            </div>
            <div className="property-grid">
              {visibleHomes.map((p) => <PropertyCard property={p} key={p.id} />)}
            </div>
            {pageCount > 1 && <nav className="search-pagination" aria-label="Search result pages">
              <button className="button secondary" disabled={page === 1} onClick={() => changePage(page - 1)}>Previous</button>
              <span aria-live="polite">Page {page} of {pageCount}</span>
              <button className="button secondary" disabled={page === pageCount} onClick={() => changePage(page + 1)}>Next <ArrowRight size={16} aria-hidden="true" /></button>
            </nav>}
          </>
        ) : (
          <div className="search-empty">
            <Empty title="No homes match just yet.">
              Try a wider budget, a different room type, or fewer filters.
            </Empty>
            {activeFilters.length > 0 && <div className="search-suggestions">
              <strong>Try adjusting one filter</strong>
              <div>{activeFilters.map(([name]) => <button key={name} className="filter-chip" onClick={() => removeFilter(name)}>Remove {filterNames[name].toLowerCase()} <X size={13} aria-hidden="true" /></button>)}</div>
            </div>}
            {activeFilters.length > 0 && (
              <button className="button" onClick={() => removeFilter()}>
                Clear filters & explore homes <ArrowRight size={16} />
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
export function PropertyDetails() {
  const { hash, search, state } = useLocation();
  const mapReturnTo = typeof state?.mapReturnTo === "string" && (/^\/map(?:\?|$)/.test(state.mapReturnTo) || housingUni(state.mapReturnTo))
    ? state.mapReturnTo
    : "/map";
  const { id } = useParams();
  return <PropertyDetailPage key={id} id={id} hash={hash} search={search} mapReturnTo={mapReturnTo} />;
}

function PropertyDetailPage({
  id,
  hash,
  search,
  mapReturnTo,
}: {
  id: string | undefined;
  hash: string;
  search: string;
  mapReturnTo: string;
}) {
  /* THE CHOICE, AND NOT ONLY THE ROOM. Measured in Chromium against the served
     production build: a student chose "Jan 12, 2027, 11:47 p.m. EST", pressed
     "Book a viewing", signed in, came back to #viewing-times with the panel
     focused, and `.slots button[aria-pressed="true"]` was null. The room was
     remembered and the choice was not, so the one decision the student had
     already made was the one thing the round trip threw away.

     This is the same mechanism and not a new one: `next` is the owner's
     redirect, 8 November, and RN-LOST added the fragment to it on 29 December.
     This adds one more token beside that fragment and reads it back here. No
     store, no storage, no context: the chosen time lives in the URL the
     product already builds, which is why it survives a reload and why signing
     in on a second tab cannot inherit it.

     It is applied only if `available_slots` still offers that id, so a slot
     somebody else took while the student was signing in is simply not
     selected and the page says what it always said about a time that is gone. */
  const requestedSlot = new URLSearchParams(search).get("slot") ?? "";
  const preferences = new URLSearchParams(mapReturnTo.split("?")[1]);
  const preferredTimezone = timezoneSchema.safeParse(preferences.get("timezone"));
  const requestedViewing = preferences.get("viewing");
  const [mapSelection, setMapSelection] = useState<{ pageId: string; homeId: string }>();
  const { profile } = useAuth();
  const nav = useNavigate();
  const [viewing, setViewing] = useState(requestedViewing === "In person" ? "in-person" : "virtual"),
    [selected, setSelected] = useState(""),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  /* The same measured fault as the cancellation step on the appointments page:
     pressing Enter on "Book a viewing" unmounted the focused button,
     document.activeElement became <body>, and nothing announced that a
     confirmation had replaced it. tabIndex -1 on the heading is not selected
     by the focus-visible rules in styles.css, so no ring is drawn and no
     stylesheet changes. */
  /* The same fault in the other direction, measured in Chromium on the served
     production build: pressing "Go back" unmounted the focused button and
     document.activeElement became <body>, which puts a reader who cannot see
     at the top of the document with 55 tab stops between them and the times
     they were just reading. Dismissing a confirmation returns focus to the
     control that opened it. On the failed-booking path the control is
     disabled, because the slot is cleared, so the section itself takes focus;
     it already carries tabIndex -1 for the "Book a viewing" anchor. Neither
     landing point is selected by the focus-visible rules in styles.css, so no
     ring is drawn and no stylesheet changes. */
  /* WHICH KIND OF VISIT THE PANEL OPENS ON, and why this is not cosmetic.
     Measured on the served production build at 390px, signed in, on a
     fictional room whose landlord had published three in-person times and no
     virtual ones: the panel opened on Virtual, printed "No virtual viewings
     available right now. Please check back.", and left "Book a viewing"
     disabled. Three real times sat behind an unlabelled tap. A student reading
     that sentence has been told this room cannot be seen, which is false, and
     the panel is the only route in this product to its landlord: no booking,
     no thread, no contact.

     `audit-usability.md` already named the shape of it, that nothing tells the
     student whether the other kind has times, and treated it as the state of a
     listing with no times at all. The case that breaks the promise is the
     other one, a listing that does have times, and nobody had run it.

     So the panel opens on a kind of visit the room actually offers. It moves
     ONCE and only while nobody has chosen: `chose` is true from the first
     render if the map carried a `viewing` preference, and is set the moment
     the segmented control is pressed, so a student who deliberately looks at
     Virtual on a room with none is left there reading the true sentence. A
     room with both kinds still opens on Virtual, exactly as before, and a room
     with neither is untouched. No colour, font, spacing or component changes:
     this sets the same state the two buttons already set. */
  const chose = useRef(Boolean(requestedViewing));
  const confirmHeading = useRef<HTMLHeadingElement>(null);
  const bookButton = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirm) confirmHeading.current?.focus();
    else if (wasConfirming.current) {
      const opener = bookButton.current;
      if (opener && !opener.disabled) opener.focus();
      else
        (
          document.getElementById("viewing-times") as HTMLElement | null
        )?.focus();
    }
    wasConfirming.current = confirm;
  }, [confirm]);
  const {
    data: p,
    error: loadError,
    loading,
  } = useLoad(
    () =>
      configured
        ? api<Property>(`/properties/${id}`)
        : Promise.resolve(demoProperties.find((p) => p.id === id) || null),
    [id],
  );
  // The owner's public tier. Deliberately not allowed to fail the page: a
  // reader whose database predates 009 gets the listing without it rather than
  // an error where the home should be, which is the same choice 004's
  // current_title and 008's withdrawal reason made. `error` is read and
  // discarded on purpose; there is nothing useful to say to a reader about a
  // projection they did not ask for, and nowhere in this product to log it,
  // which is its own standing absence.
  const { data: owner } = useLoad(
    () =>
      configured
        ? api<ListingOwner>(`/properties/${id}/owner`).catch(() => null)
        : Promise.resolve(null),
    [id],
  );
  const {
    data: slots,
    reload,
    error: slotsError,
    loading: slotsLoading,
  } = useLoad(
    () =>
      configured ? api<Slot[]>(`/properties/${id}/slots`) : Promise.resolve([]),
    [id],
  );
  // The other half of the token above: the choice is restored only when the
  // database still offers it, and the viewing kind is moved to match, because
  // a time the student cannot see selected is worse than no selection at all.
  useEffect(() => {
    if (!requestedSlot || !slots) return;
    const still = slots.find((s) => s.id === requestedSlot);
    if (!still) return;
    setViewing(still.viewing_type);
    setSelected(still.id);
  }, [requestedSlot, slots]);
  /* The slot token above still wins, because it is declared first and so runs
     first in the same commit, and because it names a time and not merely a
     kind. This deliberately does NOT skip when a token is present: a token
     naming a time somebody else took while the student was signing in cannot
     be restored, and measured on the served build that student landed back on
     Virtual reading "No virtual viewings available right now" on a room with
     two in-person times. That is the same fault in the one corner the first
     version of this effect left standing, and the mutation battery in
     journey-evidence/mutations.json is what found it. */
  useEffect(() => {
    if (!slots || chose.current) return;
    if (slots.some((s) => s.viewing_type === viewing)) return;
    const other = slots.find((s) => s.viewing_type !== viewing);
    if (other) setViewing(other.viewing_type);
  }, [slots, viewing]);
  useEffect(() => {
    if (!p || p.id !== id) return;
    document.title = `${p.title} · RabbitNest`;
    document.querySelector('meta[name="description"]')?.setAttribute(
      "content",
      `Explore ${p.title} in ${p.city} on RabbitNest. See photos, review rental details, and choose a viewing time.`,
    );
  }, [id, p]);
  useEffect(() => {
    if (loading || !p || p.id !== id || hash !== "#viewing-times") return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("viewing-times")?.focus({ preventScroll: true });
      document.getElementById("viewing-times")?.scrollIntoView({ behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, id, loading, p]);
  const tz =
    (preferredTimezone.success ? preferredTimezone.data : profile?.preferred_timezone) ||
    Intl.DateTimeFormat().resolvedOptions().timeZone;
  async function book() {
    setBusy(true);
    setError("");
    try {
      await api("/bookings", {
        method: "POST",
        body: JSON.stringify({ slot_id: selected }),
      });
      nav("/bookings?booked=1");
    } catch (e) {
      setError(message(e));
      setConfirm(false);
      setSelected("");
      reload();
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <Loading />;
  if (loadError)
    return (
      <div className="page">
        <Notice error>{loadError}</Notice>
      </div>
    );
  if (!p) return <NotFound />;
  return (
    <>
      <div className="property-discover-page">
        <header className="rental-detail-header">
          <div className="v7-back-row">
            <Link to={housingUni(mapReturnTo) ? `${mapReturnTo}#homes` : mapReturnTo} className="rental-back-link">
              {housingUni(mapReturnTo) ? `← Back to housing near ${housingUni(mapReturnTo)!.short}` : "← Back to map"}
            </Link>
            {!housingUni(mapReturnTo) && <PlanReturnLink />}
          </div>
          <div className="rental-heading-row">
            <div>
              <p className="eyebrow">{p.city} · {p.room_type}</p>
              <h1>{p.title}</h1>
              <p className="rental-location"><MapPin size={17} />{p.city}, {p.province}</p>
            </div>
            <a href="#viewing-times" className="button rental-book-mobile">Book a viewing <ArrowRight size={16} /></a>
          </div>
        </header>
        <div className="rental-media-grid">
          <PropertyGallery key={p.id} property={p} />
            <section className="rental-location-section" aria-labelledby="rental-location-title">
              <h2 id="rental-location-title">Location</h2>
              {/* The map draws THIS listing, and the sentence above it says
                  only what this listing's own row holds.

                  It used to draw `demoProperties` whenever the row was
                  is_demo. That is a constant in `shared/demo.ts`, not the
                  catalogue: it holds twenty-five homes where the owner's own
                  seed script inserts fifteen, so ten of the pins a student
                  could click were listings no database has ever held, and
                  "Show home details" on any of them navigated to a 404. It
                  also carries a coordinate for every row, so a listing the
                  database records with `latitude` null was drawn at a point
                  on the map regardless, and `007_pin_required.sql` exists to
                  say that an active listing without a pin is not finished.
                  Measured against the owner's fifteen rows in
                  `ROUND-FOREIGN.md`.

                  So pass the row, as every non-demo listing already did. When
                  it carries no pin the map says so in its own words, the same
                  way /map and /u/:uni/housing already do, instead of showing
                  a place nobody gave. */}
              <p className="muted">{!hasMapPin(p) ? "No pin yet. The owner has not placed this home on the map." : p.is_demo ? "This sample pin is approximate, not a real rental address." : "Location provided by the property owner."}</p>
              <PropertyMap
                key={p.id}
                listingId={p.id}
                properties={[p]}
                initialCity={p.is_demo ? p.city : undefined}
                selectedId={mapSelection?.pageId === p.id ? mapSelection.homeId : p.id}
                onSelect={(homeId) => setMapSelection({ pageId: p.id, homeId })}
                onDetails={(homeId) => {
                  if (homeId !== p.id) {
                    nav(`/properties/${homeId}`, { state: { mapReturnTo } });
                    return;
                  }
                  document.getElementById("property-information")?.scrollIntoView({
                    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
                  });
                }}
              />
            </section>
        </div>
        <div className="detail-columns" id="property-information">
          <article>
            <h2>About this home</h2>
            <p className="muted">{p.address}</p>
            <div className="detail-features">
              <span>
                <BedDouble /> {p.bedrooms || "Studio"}{" "}
                {p.bedrooms === 1 ? "bedroom" : p.bedrooms ? "bedrooms" : ""}
              </span>
              <span>
                <Bath /> {p.bathrooms} {p.bathrooms === 1 ? "bathroom" : "bathrooms"}
              </span>
              <span>
                <House /> {p.room_type}
              </span>
            </div>
            <p className="description">{p.description}</p>
            <OwnerAds home={p} />
            <h3>What this home offers</h3>
            <div className="amenities">
              {p.amenities.map((a) => (
                <span key={a}>
                  <Check size={16} />
                  {a}
                </span>
              ))}
            </div>
            <h3>The details</h3>
            <p>
              Available from {p.available_from} · Near{" "}
              {p.university || "local campuses"}
            </p>

            <CompareAds
              key={p.id + (profile?.id ?? "guest")}
              storageKey={`rabbitnest:ads:${profile?.id ?? "guest"}:${p.id}`}
              home={p}
            />

            <section
              className="owner-ratings"
              aria-labelledby="owner-ratings-title"
            >
              <div className="owner-rating-heading">
                <span className="owner-avatar">
                  <UserRound size={20} />
                </span>
                <div>
                  <p className="eyebrow">KNOW WHO YOU RENT FROM</p>
                  {/* "Owner ratings" was Danny's heading and it named something
                      this product does not have: there is no review system, no
                      rating of any kind is stored, and nobody is verified. What
                      sits under it is a first name, the month the account was
                      made and a count of live listings. A student reading
                      "Owner ratings" on a page that then says RabbitNest has
                      checked nothing is being promised reputation data that
                      does not exist, which is the one thing a page about a
                      stranger must not do. The new heading says exactly what
                      the three rows are: facts RabbitNest holds, not judgements
                      anyone has made. His eyebrow above is left alone and is
                      reported instead: it promises more than three rows can
                      keep, but it is a claim about the page's purpose rather
                      than a label on data, and one copy change at a time. */}
                  <h3 id="owner-ratings-title">
                    What RabbitNest knows about this owner
                  </h3>
                </div>
              </div>
              {/* The eyebrow above has promised this since the listing page was
                  written and the page has never kept the promise: until now
                  there was nothing on it about the owner at all. This is the
                  public tier, so no surname and no email. The three rows use
                  the .owner-rating-categories styles that were already in
                  styles.css and had no markup using them; nothing here is a new
                  colour, a new variable or a new shape. */}
              {owner && (
                <dl className="owner-rating-categories">
                  <div>
                    <dt>Listed by</dt>
                    <dd>{owner.given_name || "No name given"}</dd>
                  </div>
                  <div>
                    <dt>On RabbitNest since</dt>
                    <dd>{monthOnly(owner.member_since)}</dd>
                  </div>
                  <div>
                    <dt>Homes listed now</dt>
                    <dd>
                      {owner.active_listings}{" "}
                      {owner.active_listings === 1 ? "listing" : "listings"}
                    </dd>
                  </div>
                </dl>
              )}
              <p className="owner-review-note">
                {owner
                  ? "RabbitNest has not checked that this is who they say they are: nobody here verifies an owner's identity, and this page will not pretend otherwise. Book a viewing and you will see their full name and email address on your appointments page, for as long as the viewing stands and 30 days after it ends. They see yours on the same terms."
                  : "No reviews yet. Check the listing and ask the owner questions before you commit."}
              </p>
              <Link className="text-link" to="/safety">
                What to check before renting <ArrowUpRight size={14} />
              </Link>
            </section>
          </article>
          {/* THE LANDING POINT, NAMED. This aside is where the product puts a
              reader twice: when they come back from signing in, and when
              somebody else takes the slot and the confirmation closes. Measured
              in Chromium both times, its own node in the accessibility tree was
              `role=complementary` with `name=""`, so a reader arriving here is
              told the role and nothing else. The heading it already carries is
              the name, pointed at rather than repeated. Attribute only: `grep
              '\[aria-labelledby' client/src/*.css` finds no rule and the h3 is
              styled by `.booking-panel h3`, which an id does not touch. */}
          <aside
            className="booking-panel"
            id="viewing-times"
            tabIndex={-1}
            aria-labelledby="viewing-times-title"
          >
            <div className="price">
              <strong>{money(p.monthly_rent)}</strong>
              <span> CAD / month</span>
            </div>
            <h3 id="viewing-times-title">Come take a look.</h3>
            <p>Choose how you’d like to visit.</p>
            <div className="segmented">
              {["virtual", "in-person"].map((t) => (
                <button
                  key={t}
                  aria-pressed={viewing === t}
                  className={viewing === t ? "active" : ""}
                  onClick={() => {
                    chose.current = true;
                    setViewing(t);
                    setSelected("");
                    setConfirm(false);
                  }}
                >
                  {t === "virtual" ? <Video size={16} /> : <MapPin size={16} />}{" "}
                  {t === "virtual" ? "Virtual" : "In person"}
                </button>
              ))}
            </div>
            <p className="timezone">
              <Globe size={14} /> Times in {tz}
            </p>
            {slotsError && <Notice error>{slotsError}</Notice>}
            {slotsLoading && configured && <Loading />}
            {!configured ? (
              <ViewingWalkthrough
                key={`${p.id}-${viewing}`}
                title={p.title}
                viewing={viewing}
                timezone={tz}
              />
            ) : slots?.filter((s) => s.viewing_type === viewing).length ? (
              <div className="slots">
                {slots
                  .filter((s) => s.viewing_type === viewing)
                  .map((s) => (
                    <button
                      key={s.id}
                      aria-pressed={selected === s.id}
                      className={selected === s.id ? "selected" : ""}
                      onClick={() => {
                        setSelected(s.id);
                        setConfirm(false);
                      }}
                    >
                      {dateTime(s.start_time, tz)}
                    </button>
                  ))}
              </div>
            ) : (
              <p className="empty-small">
                No {viewing} viewings available right now. Please check back.
              </p>
            )}
            {error && <Notice error>{error}</Notice>}
            {configured &&
              (confirm ? (
                <div className="confirmation">
                  <h4 ref={confirmHeading} tabIndex={-1}>
                    Confirm your viewing?
                  </h4>
                  <p>
                    {dateTime(
                      slots!.find((s) => s.id === selected)!.start_time,
                      tz,
                    )}{" "}
                    · {viewing}
                  </p>
                  {/* The moment the exchange of names becomes true is this
                      button, and until now nothing said so here. The product
                      said it on /privacy, which somebody has to go and find,
                      and in a 55-word paragraph further up this page which is
                      about the owner rather than about her. The round that
                      built the mutual disclosure chose the harm knowingly and
                      called the exposure bounded; a bound nobody is told about
                      is not a bound anyone can act on.

                      Nothing here grants anything. 009 already decides who
                      reads what, and this sentence is read off the same two
                      clauses: the window opens at the booking and closes 30
                      days after the slot's end, or at once if either of them
                      cancels. `.muted` works inside `.confirmation`, which
                      sets only a size, so the quieter tier costs no new rule:
                      it is the no-op in `.appointment-card` that was the
                      exception, not the rule.

                      THE OTHER HALF OF THE MUTUAL CLAIM, corrected by
                      RN-RESIDUES in the same breath as the notice it mirrors.
                      card-truth.test.ts holds these two sentences as one
                      promise, "each side is told what the other can see", and
                      RN-BOTHROLES named the owner's copy as false on both
                      halves after a withdrawal. The student's copy is the same
                      sentence with the parties swapped and was false in the
                      same two ways, and it is reachable: 013 does not stop a
                      student withdrawing and then carrying on, and
                      card-truth.test.ts already proves a withdrawn owner's
                      listing is still bookable.

                      "Confirming shows the owner your full name and email
                      address" is about HER profile, which this page holds, so
                      it is branched on profile?.withdrawn_at, the same field
                      the appointment card's stillSeesYou() and the withdrawal
                      panel read. "and shows you theirs" is about HIS, and this
                      page holds nothing about it: Property carries
                      landlord_id, a title and an address and no profile at
                      all, and putting his withdrawal state on a public listing
                      route would be a new field, a new grant and a disclosure
                      about him to somebody who has not booked anything. So
                      that half stops being asserted and points at the card
                      that does hold it, which is also the surface she reads it
                      on. Fixing one side of a mirrored pair and leaving the
                      other is the fault this project keeps finding; this is
                      both sides. */}
                  <p className="muted">
                    {profile?.withdrawn_at
                      ? "Confirming shows the owner the placeholders that stand in place of your full name and email address, because you took yours off RabbitNest."
                      : "Confirming shows the owner your full name and email address."}{" "}
                    What you can see of theirs is on your appointments page once
                    the viewing is booked. RabbitNest shows a name and an email
                    address until 30 days after the viewing ends, and stops
                    sooner if either of you cancels.
                  </p>
                  <button
                    className="button full"
                    disabled={busy}
                    onClick={book}
                  >
                    {busy ? "Reserving…" : "Confirm reservation"}
                  </button>
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => setConfirm(false)}
                  >
                    Go back
                  </button>
                </div>
              ) : (
                <button
                  ref={bookButton}
                  className="button full"
                  disabled={
                    !configured || !selected || profile?.role === "landlord"
                  }
                  onClick={() =>
                    profile
                      ? setConfirm(true)
                      : /* The return journey, not only the departure. `next`
                           carried the room but not the place in it, so a
                           student who signed in came back to the top of the
                           page and had to find the times and choose a slot
                           again. The page already focuses #viewing-times when
                           it is asked to, so asking is the whole fix. */
                        nav(
                          `/login?next=${encodeURIComponent(
                            `/properties/${id}?slot=${selected}#viewing-times`,
                          )}`,
                        )
                  }
                >
                  Book a viewing <ArrowRight size={17} />
                </button>
              ))}
            {configured && profile?.role === "landlord" && (
              <p className="empty-small">
                You are signed in as an owner. Only student accounts can book a viewing.
              </p>
            )}
            <p className="booking-footnote">
              No payment required. Just a new possibility.
            </p>
          </aside>
        </div>
      </div>
    </>
  );
}
export function About() {
  return (
    <div className="v7-page v7-about">
      <EditorialHero label="About RabbitNest" title="Find your student rental before you arrive.">
        Compare homes near Ontario campuses, meet the landlord, and choose a viewing time in your own time zone.
      </EditorialHero>
      <div className="v7-editorial-content">
        <section className="v7-about-story" aria-labelledby="about-purpose">
          <div>
            <p className="v7-label">Why we are building RabbitNest</p>
            <h2 id="about-purpose">See the space. Meet the person.</h2>
            <p>Finding a place to live should be one less unknown when you move to a new country.</p>
            <p>RabbitNest helps students compare rental housing in Canada, starting with North York and Hamilton. Our preview also includes homes in Toronto, Mississauga, and Waterloo.</p>
          </div>
          <div>
            <h2>Plan a viewing from wherever you are.</h2>
            <p>Browse homes, compare the details, and choose a time to meet the landlord virtually or in person. Viewings display in your selected time zone.</p>
            <p>We are an independent platform and are not affiliated with the universities or colleges shown on the site.</p>
            <Link className="button" to="/map">Explore student rentals <ArrowRight size={17} /></Link>
          </div>
        </section>
        <div className="v7-about-features">
          {features.map(feature => (
            <section key={feature.title}>
              <feature.icon size={23} aria-hidden="true" />
              <h2>{feature.title}</h2>
              <p>{feature.text}</p>
            </section>
          ))}
        </div>
        <section className="v7-about-landlords" aria-labelledby="about-landlords">
          <div>
            <h2 id="about-landlords">A clearer calendar for landlords.</h2>
            <p>Create a listing, add photos, and offer viewing times. Students can find a time that works for them before they travel.</p>
          </div>
          <Link className="button secondary" to="/landlords">For landlords <ArrowRight size={17} /></Link>
        </section>
      </div>
    </div>
  );
}

export function Safety() {
  return (
    <div className="v7-page v7-safety">
      <EditorialHero label="Rental safety · Ontario" title="Rent safely, even from far away.">
        Five habits to help you check a rental. General education, not legal advice.{" "}
        Or paste a listing into the <Link className="v7-safety-check-link" to="/scam-check">scam check</Link>.
      </EditorialHero>
      <div className="v7-editorial-content v7-safety-content">
        <ol className="v7-safety-steps">
          <li>
            <div>
              <h2>Slow down when something feels off</h2>
              <ul>
                <li>
                  A price far below similar rentals, pressure to send money immediately,
                  or a landlord who refuses a viewing can be warning signs.
                </li>
                <li>
                  Compare the same listing across sites. Inconsistent names, copied
                  photos, and conflicting addresses deserve a closer look.
                </li>
              </ul>
            </div>
          </li>
          <li>
            <div>
              <h2>See the property before paying</h2>
              <p>
                Arrange a live viewing, ideally in person or with someone you trust.
                During a virtual tour, ask to see the rooms and exterior in real time. A
                viewing alone does not prove the person has authority to rent the
                property: check that separately, and review the written lease before
                sending money.
              </p>
            </div>
          </li>
          <li>
            <div>
              <h2>Bring a few good questions</h2>
              <ul>
                <li>
                  Who owns or manages the property, and how can I confirm your authority
                  to rent it?
                </li>
                <li>
                  What is included in rent? Ask about utilities, internet, laundry,
                  furniture, and parking.
                </li>
                <li>
                  What are the lease dates, guest rules, maintenance arrangements, and
                  shared spaces?
                </li>
                <li>Can I review the lease and all requested deposits in writing?</li>
              </ul>
            </div>
          </li>
          <li>
            <div>
              <h2>Protect your documents</h2>
                <p>
                  Do not share identity documents or banking details until you
                  understand who is requesting them and why.
                </p>
            </div>
          </li>
          <li>
            <div>
              <h2>Know where your rights start</h2>
              <p>
                Ontario’s Residential Tenancies Act covers most private residential
                rental units, but some arrangements have exceptions. For example,
                sharing a kitchen or bathroom with the owner may affect whether the Act
                applies. Check the rules for your specific situation with an official
                source or a community legal clinic.
              </p>
              <p>
                Most covered private tenancies use Ontario’s standard lease. Rules
                govern deposits, repairs, rent increases, and ending a tenancy; read the
                current guidance before signing.
              </p>
            </div>
          </li>
        </ol>
        <section className="v7-safety-sources" aria-labelledby="safety-sources-title">
          <h2 id="safety-sources-title">Official resources</h2>
          <div className="source-links">
            <a
              href="https://www.ontario.ca/page/renting-ontario-your-rights"
              target="_blank"
              rel="noreferrer"
            >
              Ontario: Renting and your rights <ArrowUpRight size={17} />
            </a>
            <a
              href="https://tribunalsontario.ca/ltb/"
              target="_blank"
              rel="noreferrer"
            >
              Landlord and Tenant Board <ArrowUpRight size={17} />
            </a>
            <a
              href="https://www.communitysafety.utoronto.ca/fraud-prevention/types-of-frauds-and-scams/rental-and-landlord-scams/"
              target="_blank"
              rel="noreferrer"
            >
              University of Toronto: Rental scam guidance <ArrowUpRight size={17} />
            </a>
          </div>
          {/* The third way in to the one honest thing this product can offer
              somebody it has already sent to a stranger's address: a note
              written at the time, kept for its author and read by nobody. The
              link says what it leads to rather than "Report a problem", which
              would imply a recipient. The page itself says, above the box, that
              nothing is sent and no reply comes. */}
          <p>
            <Link className="text-link" to="/report">
              Write down what happened at a viewing <ArrowRight size={16} />
            </Link>
          </p>
          <p className="muted">
            Nobody at RabbitNest reads what you write there and nothing is sent
            anywhere. It is your own note, with the time on it, that only you
            can read.
          </p>
          <p className="muted">
            Guide reviewed November 2026. Check official sources for changes.
          </p>
        </section>
      </div>
    </div>
  );
}
export function NotFound() {
  return (
    <div className="page">
      <Empty
        title="This door doesn’t lead anywhere."
        primaryHeading
        link="/map"
        label="Explore homes"
      >
        We couldn’t find that page. Let’s get you back to your home search.
      </Empty>
    </div>
  );
}
