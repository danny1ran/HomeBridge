import { useRef, useState } from "react";
import type { LatLngTuple } from "leaflet";
import { Link, useNavigate } from "react-router-dom";
import type { Property } from "../../shared/types";
import { PropertyCard, PropertyImage } from "./components";
import { money } from "./lib";
import { PropertyMap } from "./lazy-property-map";
import { campusLine } from "./uni/campuses";
import { cityMatches } from "../../shared/cities";

// The points are this file's own; the campus line comes from uni/campuses.ts so the
// map, the homepage and the plan quiz name the same campuses.
const areaPoints: { city: string; point: LatLngTuple }[] = [
  { city: "Waterloo", point: [43.465, -80.52] },
  { city: "North York", point: [43.766, -79.415] },
  { city: "Toronto", point: [43.653, -79.383] },
  { city: "Mississauga", point: [43.589, -79.644] },
  { city: "Hamilton", point: [43.255, -79.871] },
];
export const rentalMapAreas: { city: string; campuses: string; point: LatLngTuple }[] =
  areaPoints.map((area) => ({ ...area, campuses: campusLine(area.city) }));

const areas = rentalMapAreas;

export function RentalAreas({ properties, demo }: { properties: Property[]; demo: boolean }) {
  const [selected, setSelected] = useState("North York");
  const [showCityHomes, setShowCityHomes] = useState(false);
  const [selectedHomeId, setSelectedHomeId] = useState("");
  const mapPanel = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  function chooseCity(city: string) {
    setSelected(city);
    setShowCityHomes(true);
    setSelectedHomeId("");
  }
  // The same predicate the /map chips and GET /api/properties use. These city
  // cards and the API disagreed about what a city is until shared/cities.ts.
  const homesIn = (city: string) => properties.filter(home => cityMatches(home.city, city));
  const homes = homesIn(selected);
  const previewHome = homes.find(home => home.id === selectedHomeId) ?? homes[0];
  const countLabel = (count: number) => `${count} ${demo ? "sample " : ""}${count === 1 ? "home" : "homes"}`;

  return (
    <section className="rental-areas" aria-labelledby="rental-areas-title">
      <div className="section">
        <div className="rental-areas-layout">
          <div>
            <p className="eyebrow">Browse by city</p>
            <h2 id="rental-areas-title">Find rentals near your campus</h2>
            <p>Choose a city, then select a price pin to preview a rental.</p>
            <ul className="rental-areas-list">
              {areas.map(area => (
                <li key={area.city}>
                  <button type="button" aria-pressed={selected === area.city} aria-controls="area-rental-map area-rental-results" onClick={() => chooseCity(area.city)}>
                    <span><strong>{area.city}</strong><small>{area.campuses}</small></span>
                    <span className="area-count">{countLabel(homesIn(area.city).length)} <span aria-hidden="true">→</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="rental-area-map-panel" id="area-rental-map" ref={mapPanel} tabIndex={-1} role="group" aria-label={showCityHomes ? `${selected} rentals map` : "Rental areas map"}>
            <PropertyMap
              properties={properties}
              selectedId={previewHome?.id ?? ""}
              onSelect={setSelectedHomeId}
              onDetails={id => navigate(`/properties/${id}`)}
              cityExplorer={{
                areas,
                selectedCity: selected,
                activeCity: showCityHomes ? selected : null,
                onSelectCity: city => {
                  chooseCity(city);
                  mapPanel.current?.focus({ preventScroll: true });
                },
                onShowAllCities: () => {
                  setShowCityHomes(false);
                  mapPanel.current?.focus({ preventScroll: true });
                },
              }}
            />
          </div>
        </div>
        <div className="area-rental-results" id="area-rental-results">
          <div className="section-heading">
            <h3 aria-live="polite" aria-atomic="true">{selected} · {countLabel(homes.length)}</h3>
            <Link className="text-link" to={`/browse?city=${encodeURIComponent(selected)}`}>Browse {selected} rentals <span aria-hidden="true">→</span></Link>
          </div>
          {previewHome ? (
            <div className="area-rental-preview">
              <div className="area-rental-choices">
                <h4>Choose a rental</h4>
                <ul>
                  {homes.map(home => (
                    <li key={home.id}>
                      <button
                        type="button"
                        aria-pressed={previewHome.id === home.id}
                        aria-controls="area-selected-rental area-rental-map"
                        onClick={() => {
                          setSelectedHomeId(home.id);
                          setShowCityHomes(true);
                        }}
                      >
                        <PropertyImage src={home.property_images[0]?.image_url} alt="" />
                        <span className="area-rental-choice-details">
                          <strong>{home.title}</strong>
                          <small>{home.room_type} · {money(home.monthly_rent)} / mo</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="area-selected-rental" id="area-selected-rental">
                <span className="sr-only" role="status">Previewing {previewHome.title}</span>
                <PropertyCard key={previewHome.id} property={previewHome} />
              </div>
            </div>
          ) : <p>No rentals to show for this city yet. Try another area or browse all rentals.</p>}
        </div>
      </div>
    </section>
  );
}
