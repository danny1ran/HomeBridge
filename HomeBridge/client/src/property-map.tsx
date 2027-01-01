import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Property } from "../../shared/types";
import { money } from "./lib";
import { cityPinName, groupByPin, hasMapPin } from "./listing-views";

type CityExplorer = {
  areas: { city: string; point: L.LatLngTuple }[];
  selectedCity: string;
  activeCity: string | null;
  onSelectCity: (city: string) => void;
  onShowAllCities: () => void;
  showCitySummaries?: boolean;
};

// North York, Toronto and Mississauga sit about 40 px apart at the overview zoom, so their badges fan out
// around the point (above, below-right, left) instead of stacking on top of each other.
const CITY_BADGE_ANCHOR: Record<string, [number, number]> = {
  "North York": [61, 46],
  Toronto: [-4, -6],
  Mississauga: [128, 20],
};

export function PropertyMap({ properties, selectedId, onSelect, onDetails, initialCity, cityExplorer, listingId }: {
  properties: Property[];
  selectedId: string;
  onSelect: (id: string) => void;
  onDetails: (id: string) => void;
  initialCity?: string;
  cityExplorer?: CityExplorer;
  listingId?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const cityMarkers = useRef(new Map<string, L.Marker>());
  const needsInitialView = useRef(true);
  const callbacks = useRef({ onSelect, onDetails, onSelectCity: cityExplorer?.onSelectCity });
  callbacks.current = { onSelect, onDetails, onSelectCity: cityExplorer?.onSelectCity };
  const [tileError, setTileError] = useState(false);
  const [mapArea, setMapArea] = useState(initialCity ?? "");
  const listingPage = Boolean(listingId);
  const mapped = properties.filter(hasMapPin);
  const signature = JSON.stringify(mapped.map((p) => [p.id, p.latitude, p.longitude, p.title, p.city, p.monthly_rent, p.is_demo]));
  const areas = cityExplorer?.areas;
  const activeCity = cityExplorer?.activeCity;
  const selectedCity = cityExplorer?.selectedCity;
  const showCitySummaries = cityExplorer?.showCitySummaries;
  const cityHomes = activeCity ? mapped.filter(home => home.city.trim().toLowerCase() === activeCity.toLowerCase()) : [];
  const highlightedId = selectedId || cityHomes[0]?.id || "";
  const showMap = Boolean(areas || mapped.length);
  const mappedCities = Array.from(new Set(mapped.map(home => home.city)));
  const animate = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (!container.current || !showMap) return;
    const mapElement = container.current;
    const reduced = !animate();
    const instance = L.map(container.current, {
      scrollWheelZoom: false,
      zoomControl: false,
      zoomAnimation: Boolean(areas || listingPage) && !reduced,
      fadeAnimation: !reduced,
      markerZoomAnimation: Boolean(areas || listingPage) && !reduced,
      inertia: !reduced,
    });
    if (areas) {
      instance.fitBounds(L.latLngBounds(areas.map(area => area.point)), { padding: [55, 55], maxZoom: 10, animate: false });
    } else {
      instance.setView([mapped[0].latitude!, mapped[0].longitude!], 12);
    }
    map.current = instance;
    needsInitialView.current = true;
    L.control.zoom({ position: "bottomleft" }).addTo(instance);
    if (!listingPage && !showCitySummaries) instance.attributionControl.setPosition("topright");
    const updateOverviewPins = () => mapElement.classList.toggle("map-overview", instance.getZoom() < 12);
    if (listingPage) {
      instance.on("zoomend", updateOverviewPins);
      updateOverviewPins();
    }
    const tileUrl = import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    const attribution = import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
    const tiles = L.tileLayer(tileUrl, { maxZoom: 19, maxNativeZoom: 19, detectRetina: true, attribution }).addTo(instance);
    tiles.on("tileerror", () => setTileError(true));
    tiles.on("tileload", () => setTileError(false));
    for (const area of areas ?? []) {
      const isToronto = area.city === "Toronto";
      const homes = mapped.filter(home => home.city.trim().toLowerCase() === area.city.toLowerCase());
      if (showCitySummaries && !homes.length) continue;
      const summary = document.createElement("span");
      if (showCitySummaries) {
        summary.className = "v7-map-city-badge";
        const count = document.createElement("b");
        count.textContent = String(homes.length);
        const description = document.createElement("span");
        const city = document.createElement("strong");
        city.textContent = area.city;
        const rent = document.createElement("small");
        rent.textContent = `From ${money(Math.min(...homes.map(home => home.monthly_rent)))}`;
        description.append(city, rent);
        summary.append(count, description);
      }
      const marker = L.marker(area.point, {
        title: area.city,
        icon: showCitySummaries
          ? L.divIcon({ className: "v7-map-city-marker", html: summary, iconSize: [122, 40], iconAnchor: CITY_BADGE_ANCHOR[area.city] ?? [61, 20] })
          : L.divIcon({ className: "rental-city-pin", html: summary, iconSize: [34, 34], iconAnchor: [17, 17] }),
      });
      if (!showCitySummaries) marker.bindTooltip(area.city, {
        permanent: true,
        direction: isToronto ? "bottom" : "top",
        offset: [0, isToronto ? 16 : -16],
        className: "rental-city-label",
      });
      const selectCity = () => callbacks.current.onSelectCity?.(area.city);
      marker.on("click", selectCity);
      marker.on("add", () => {
        marker.getElement()?.setAttribute("aria-label", showCitySummaries ? cityPinName(area.city, homes.length, money(Math.min(...homes.map(home => home.monthly_rent)))) : area.city);
        marker.getElement()?.setAttribute("aria-controls", showCitySummaries ? "v7-map-list" : "area-rental-map area-rental-results");
        bindMarkerKeys(marker, selectCity);
      });
      cityMarkers.current.set(area.city, marker);
    }
    /* One marker per coordinate pair, not one per listing. Fifty
       Hamilton listings carried the same pin, so the map drew one dot for
       fifty homes and opening it showed one of them with no sign of the other
       forty-nine. Grouping is on the owners' own coordinates and moves
       nothing: a home pinned on its own is a group of one and renders exactly
       what it rendered before. A group of more says how many it holds, on the
       pin and in the popup, and the popup lists every one of them. */
    for (const group of groupByPin(mapped)) {
      const homes = group.homes;
      const home = homes[0];
      const stacked = homes.length > 1;
      const cheapest = Math.min(...homes.map(each => each.monthly_rent));
      const label = document.createElement("span");
      label.className = "home-map-pin-label";
      const price = document.createElement("span");
      price.textContent = money(cheapest);
      label.append(price);
      if (stacked) {
        const count = document.createElement("b");
        count.textContent = String(homes.length);
        label.append(count);
      }
      const width = stacked ? (listingPage ? 86 : 104) : listingPage ? 62 : 78;
      const height = listingPage ? 30 : 36;
      const stackName = `${homes.length} homes at one map pin, from ${money(cheapest)} per month`;
      const marker = L.marker([group.latitude, group.longitude], {
        icon: L.divIcon({
          className: stacked ? "home-map-pin is-stacked" : "home-map-pin",
          html: label,
          iconSize: [width, height],
          iconAnchor: listingPage ? [width / 2, 15] : [width / 2, 36],
          popupAnchor: listingPage ? [0, -20] : [0, -48],
        }),
        title: stacked
          ? stackName
          : `${home.title} — ${home.city}${home.is_demo ? " (sample location)" : ""}`,
        keyboard: true,
      });
      // DOM textContent avoids interpreting listing content as HTML.
      const content = document.createElement("div");
      content.className = stacked ? "home-map-popup is-stacked" : "home-map-popup";
      if (stacked) {
        const title = document.createElement("strong");
        title.textContent = `${homes.length} homes at this pin`;
        const description = document.createElement("p");
        description.textContent = `${homes.length} owners placed their pin at the same point, so one dot covers all of them. Every one is listed here.`;
        const list = document.createElement("ul");
        list.className = "home-map-stack-list";
        for (const each of homes) {
          const item = document.createElement("li");
          const open = document.createElement("button");
          open.type = "button";
          const name = document.createElement("span");
          name.textContent = each.title;
          const rent = document.createElement("small");
          rent.textContent = `${each.city} · ${money(each.monthly_rent)} CAD / month`;
          open.append(name, rent);
          open.addEventListener("click", () => {
            callbacks.current.onSelect(each.id);
            callbacks.current.onDetails(each.id);
          });
          item.append(open);
          list.append(item);
        }
        const note = document.createElement("small");
        note.className = "home-map-popup-note";
        note.textContent = homes.some(each => each.is_demo)
          ? "Approximate sample pins, not real rental addresses."
          : "Listing locations supplied by the owners.";
        content.append(title, description, list, note);
      } else {
        const title = document.createElement("strong"); title.textContent = home.title;
        const description = document.createElement("p"); description.textContent = `${home.city} · ${money(home.monthly_rent)} CAD / month`;
        const note = document.createElement("small"); note.textContent = home.is_demo ? "Approximate sample pin, not a real rental address." : "Listing location supplied by the owner.";
        const button = document.createElement("button"); button.type = "button"; button.textContent = "Show home details";
        button.addEventListener("click", () => callbacks.current.onDetails(home.id));
        content.append(title, description, note, button);
      }
      /* The city chips are drawn over the top of the map canvas, and Leaflet's
         auto-pan does not know they are there: measured at 1280, a stacked
         popup panned to a top edge of y=165 with the chip row occupying
         y=120..163. 60px of top padding keeps the popup's own heading clear of
         it. A single-home popup is short enough that it never reached. */
      marker.bindPopup(content, stacked
        ? { maxWidth: 230, minWidth: 160, autoPanPaddingTopLeft: L.point(20, 60), autoPanPaddingBottomRight: L.point(20, 35) }
        : { maxWidth: 230, minWidth: 160, autoPanPadding: [20, 35] });
      marker.on("click", () => callbacks.current.onSelect(home.id));
      if (areas || listingPage) {
        marker.on("add", () => {
          marker.getElement()?.setAttribute("aria-label", stacked
            ? stackName
            : `${home.title}, ${money(home.monthly_rent)} per month`);
          /* TWENTY-FIVE TAB STOPS, MEASURED IN CHROMIUM, NOT GUESSED. On a
             sample listing page this map draws a pin for every sample home,
             and Leaflet's `keyboard: true` puts each one in the tab order. On
             /properties/...015 that was stops 22 to 46 of 66: twenty-four
             other people's rooms sitting between this room's photographs and
             the panel that asks to view it. On a real listing the map draws
             one pin, this room's, and costs one stop.

             WHY THESE PINS COME OUT OF THE TAB ORDER AND THE PAGE'S OWN DOES
             NOT. The rule is that a marker should not be individually
             tabbable when the same listings are reachable as a list, and that
             was checked here rather than assumed. This page renders NO list
             beside the map: zero a.property-title links, measured. But /map
             renders 121 of them in #v7-map-list and /browse renders cards, so
             every home these pins point at is reachable as an ordinary link
             elsewhere, and no route to any listing is lost. Ten of the
             twenty-five are better than lost: ids 016 to 025 exist only in the
             client's sample data, and /api/properties/<id> answers 404 for
             every one of them, so those pins led to a Not found page.

             They stay focusable programmatically at tabindex="-1", so the
             popup, the selection and `focusHome` all still work, they stay
             clickable, and nothing moves: Leaflet's own attribute is the only
             thing changed. The room the page is about keeps its stop. */
          if (listingPage && !homes.some(each => each.id === listingId))
            marker.getElement()?.setAttribute("tabindex", "-1");
          bindMarkerKeys(marker, () => {
            callbacks.current.onSelect(home.id);
            marker.openPopup();
          });
        });
      }
      if (!areas) marker.addTo(instance);
      // Every home at this point answers to the one marker that covers it, so
      // selecting, centring and filtering keep working per listing.
      for (const each of homes) markers.current.set(each.id, marker);
    }
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      instance.remove();
      markers.current.clear();
      cityMarkers.current.clear();
      map.current = null;
    };
    // Rebuild only when mapped listing data changes, not on every selection.
  }, [signature, areas, showMap, listingPage, showCitySummaries]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !areas) return;
    instance.closePopup();
    for (const [city, marker] of cityMarkers.current) {
      if (activeCity) {
        marker.remove();
      } else {
        marker.addTo(instance);
        marker.getElement()?.classList.toggle("is-selected", city === selectedCity);
        marker.getElement()?.setAttribute("aria-pressed", String(city === selectedCity));
        marker.setZIndexOffset(city === selectedCity ? 1000 : 0);
      }
    }
    // One marker can cover several homes, so visibility is decided per marker.
    // Looping by id would add and then remove the same shared marker.
    const visibleMarkers = new Set<L.Marker>();
    for (const home of cityHomes) {
      const marker = markers.current.get(home.id);
      if (marker) visibleMarkers.add(marker);
    }
    for (const marker of new Set(markers.current.values())) {
      if (visibleMarkers.has(marker)) marker.addTo(instance);
      else marker.remove();
    }

    fitCityExplorer(!needsInitialView.current);
    needsInitialView.current = false;
  }, [activeCity, selectedCity, signature, areas]);

  function fitCityExplorer(animated = true) {
    const instance = map.current;
    if (!instance || !areas) return;
    const areaPoints = areas.filter(area => !activeCity || area.city === activeCity).map(area => area.point);
    const rentalPoints = cityHomes.map(home => L.latLng(home.latitude!, home.longitude!));
    /* A city with no pinned home AND no area of its own leaves both lists empty,
       and leaflet throws "Bounds are not valid." out of an effect rather than
       drawing anything. It became reachable the moment /map started honouring a
       city in the URL that it has no chip for (?city=Guelph), so the fall back
       is every area: the whole region the product covers, which is what the map
       shows before a city is chosen. */
    const points = rentalPoints.length
      ? rentalPoints
      : areaPoints.length
        ? areaPoints
        : areas.map(area => area.point);
    const bounds = L.latLngBounds(points);
    if (!bounds.isValid()) return;
    const options = {
      /* an earlier change: 55, not 45, now that a stacked pin is 104px wide. Half of
         it is 52, and 45 of padding clipped the pin at the edge of the fitted
         bounds by 7px, measured at 375px on Hamilton. */
      padding: L.point(55, 55),
      maxZoom: activeCity ? 13 : 10,
    };
    if (animated && animate()) {
      instance.flyToBounds(bounds, { ...options, duration: 0.767 });
    } else {
      instance.fitBounds(bounds, { ...options, animate: false });
    }
  }

  function focusHome(id: string) {
    const marker = markers.current.get(id);
    if (!map.current || !marker) return;
    map.current.stop();
    map.current.setView(marker.getLatLng(), 13, { animate: animate(), duration: 0.354 });
    marker.openPopup();
  }
  useEffect(() => {
    // Per marker, not per id: a stacked pin answers to several ids and a loop
    // over ids would switch its highlight on and straight back off again.
    const highlighted = highlightedId ? markers.current.get(highlightedId) : undefined;
    for (const marker of new Set(markers.current.values())) {
      const on = Boolean(highlighted) && marker === highlighted;
      marker.getElement()?.classList.toggle("is-selected", on);
      marker.getElement()?.setAttribute("aria-pressed", String(on));
      marker.setZIndexOffset(on ? 1000 : 100);
      if (areas && !on && marker.isPopupOpen()) marker.closePopup();
    }
    if (areas) return;
    if (needsInitialView.current && (initialCity || listingPage)) {
      fitArea(listingPage ? mapArea : initialCity, false);
    } else if (!listingPage) {
      focusHome(selectedId);
    }
    needsInitialView.current = false;
  }, [highlightedId, signature, initialCity, areas, activeCity, listingPage, mapArea]);

  function fitArea(city?: string, animated = animate()) {
    if (!map.current) return;
    const homes = mapped.filter((p) => !city || p.city.trim().toLowerCase() === city.toLowerCase());
    if (!homes.length) return;
    map.current.closePopup();
    const bounds = L.latLngBounds(homes.map(home => L.latLng(home.latitude!, home.longitude!)));
    if (listingPage) {
      const options = { padding: L.point(45, 30), maxZoom: 15 }; // 45: half of the 86px stacked pin, plus 2.
      if (animated) {
        map.current.flyToBounds(bounds, { ...options, duration: 0.649 });
      } else {
        map.current.fitBounds(bounds, { ...options, animate: false });
      }
      return;
    }
    map.current.stop();
    map.current.fitBounds(bounds, { padding: [55, 55], maxZoom: 13, animate: animated, duration: 0.354 });
  }

  function changeMapArea(city: string) {
    setMapArea(city);
    fitArea(city);
  }

  return <section className="geographic-map" aria-label="Rental locations map">
    <div className="geographic-map-toolbar" role="group" aria-label="Map area controls">
      {listingPage ? (
        <>
          {mappedCities.length > 1 ? (
            <label className="listing-map-area">
              <span>Area</span>
              <select value={mapArea} onChange={event => changeMapArea(event.target.value)}>
                {mappedCities.map(city => <option key={city} value={city}>{city}</option>)}
                <option value="">All rental areas</option>
              </select>
            </label>
          ) : <span className="listing-map-city">{mappedCities[0] ?? "Map view"}</span>}
          <button type="button" onClick={() => {
            onSelect(listingId!);
            changeMapArea(initialCity ?? "");
          }} disabled={!mapped.length}>Reset view</button>
        </>
      ) : cityExplorer ? (
        <>
          <button type="button" onClick={cityExplorer.onShowAllCities} disabled={!activeCity}>All cities</button>
          <button type="button" onClick={() => fitCityExplorer()} disabled={!activeCity}>Fit rentals</button>
        </>
      ) : (
        <>
          {mappedCities.map(city => <button type="button" key={city} onClick={() => fitArea(city)}>{city}</button>)}
          <button type="button" onClick={() => fitArea()} disabled={!mapped.length}>All homes</button>
        </>
      )}
      {!listingPage && <button type="button" onClick={() => focusHome(highlightedId)} disabled={Boolean(areas && !activeCity) || !mapped.some(home => home.id === highlightedId)}>Center selected</button>}
    </div>
    {showMap ? <div ref={container} className="geographic-map-canvas" role="group" aria-label="Interactive map. Drag to pan, use plus and minus to zoom, or focus the map and use arrow keys." /> : <p className="geographic-map-note">No coordinates have been added for these homes yet.</p>}
    {tileError && <p className="geographic-map-note" role="status">{listingPage ? "Some map tiles could not load." : "Map tiles could not load. Check your connection; the home list below still works."}</p>}
    {listingPage ? (
      <p className="geographic-map-note listing-map-note">
        {mapped.length > 0 && <span className="listing-map-key">Selected rental</span>}
        <span>{mapped.some(home => home.is_demo) ? "Approximate sample locations" : "Locations supplied by owners"}</span>
      </p>
    ) : (
      <p className="geographic-map-note">Drag to explore · + / − to zoom · pinch on touch screens.<br />{!mapped.length ? "No rental locations have been added yet. Owners place a pin on the map when they publish a listing." : activeCity && !cityHomes.length ? "No rental locations are available in this area yet." : mapped.some((p) => p.is_demo) ? "Demo pins show approximate areas, not real rental addresses." : "Locations are supplied by listing owners."}</p>
    )}
    {!cityExplorer && !listingPage && <div className="map-home-picker" role="group" aria-label="Choose a mapped home">
      {properties.map((home) => <button type="button" key={home.id} aria-pressed={selectedId === home.id} onClick={() => { onSelect(home.id); if (home.id === selectedId) focusHome(home.id); }}><span>{home.title}</span><small>{home.city} · {money(home.monthly_rent)}</small></button>)}
    </div>}
  </section>;
}

function bindMarkerKeys(marker: L.Marker, activate: () => void) {
  marker.getElement()?.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    activate();
  });
}
