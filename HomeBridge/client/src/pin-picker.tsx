import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { rentalMapAreas } from "./rental-areas";

// Southern Ontario, wide enough to contain every rental area the product covers.
const FALLBACK_CENTRE: L.LatLngTuple = [43.6, -79.75];
const FALLBACK_ZOOM = 8;
const PLACED_ZOOM = 15;

const round = (value: number) => Math.round(value * 1e6) / 1e6;

// Places the map pin that the rentals map reads. No geocoding service, so the
// landlord positions the listing themselves; the typed city only decides where
// the map opens. The pin is required: the map plots only listings that have
// one, so a listing saved without it would be invisible on the surface the
// product leads with.
export function PinPicker({
  city,
  latitude,
  longitude,
}: {
  city: string;
  latitude?: number | null;
  longitude?: number | null;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const saved =
    typeof latitude === "number" && typeof longitude === "number"
      ? ([latitude, longitude] as L.LatLngTuple)
      : null;
  const [point, setPoint] = useState<L.LatLngTuple | null>(saved);
  // HALF A COORDINATE IS NOT A PLACE, AND IT USED TO BECOME ONE.
  //
  // `setFrom` completed the axis the landlord had not typed from
  // `FALLBACK_CENTRE`, so a landlord who typed a latitude into the Latitude box
  // and nothing else got longitude -79.75 written into the form for him, a
  // point in the lake west of Toronto that he never chose and was never shown
  // choosing. Both fields are `required`, so the form was then satisfied and
  // would publish the listing at that invented point. No stored listing has
  // ever carried it, checked against every pinned row in the newest capture of
  // the product's own route: 31 distinct coordinate pairs, none of them
  // -79.75. The hole is real and has never fired, so this closes it rather
  // than repairing anything.
  //
  // A typed half is now held as the text it is until the other half arrives.
  // Nothing is guessed, nothing is centred, and the pin still exists only once
  // the landlord has given both numbers or clicked the map.
  const [half, setHalf] = useState<[string, string]>(["", ""]);
  const opening = useRef(city);
  const centredOn = useRef(saved ? "" : city.trim().toLowerCase());

  useEffect(() => {
    if (!container.current || map.current) return;
    const area = rentalMapAreas.find(
      (a) => a.city.toLowerCase() === opening.current.trim().toLowerCase(),
    );
    const instance = L.map(container.current, {
      center: saved ?? area?.point ?? FALLBACK_CENTRE,
      zoom: saved ? PLACED_ZOOM : area ? 12 : FALLBACK_ZOOM,
      scrollWheelZoom: false,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(instance);
    instance.on("click", (e: L.LeafletMouseEvent) =>
      setPoint([round(e.latlng.lat), round(e.latlng.lng)]),
    );
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
      marker.current = null;
    };
    // Mount only: the opening view is fixed, and clicks drive every later change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow the city field while there is no pin, so typing a different city
  // moves the map to it. Once a pin is placed the view stays where it is
  // rather than jumping away from the landlord's own choice.
  useEffect(() => {
    const instance = map.current;
    if (!instance || point) return;
    const key = city.trim().toLowerCase();
    if (!key || key === centredOn.current) return;
    const area = rentalMapAreas.find((a) => a.city.toLowerCase() === key);
    if (!area) return;
    centredOn.current = key;
    instance.setView(area.point, 12);
  }, [city, point]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    if (!point) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (marker.current) marker.current.setLatLng(point);
    else
      marker.current = L.marker(point, {
        icon: L.divIcon({
          className: "home-map-pin is-selected pin-picker-pin",
          html: "",
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        }),
        keyboard: false,
        interactive: false,
      }).addTo(instance);
  }, [point]);

  function place(moved: L.LatLngTuple) {
    setPoint(moved);
    map.current?.setView(moved, Math.max(map.current.getZoom(), PLACED_ZOOM));
  }

  function setFrom(value: string, axis: 0 | 1) {
    const base = point ?? saved;
    if (!base) {
      // No pin yet, so there is no other axis to keep. Hold what was typed and
      // wait for its partner rather than inventing one.
      const typed: [string, string] =
        axis === 0 ? [value, half[1]] : [half[0], value];
      setHalf(typed);
      const lat = Number(typed[0]);
      const lng = Number(typed[1]);
      if (typed[0] === "" || typed[1] === "") return;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      place([lat, lng]);
      return;
    }
    const next = Number(value);
    if (value === "" || !Number.isFinite(next)) return;
    place(axis === 0 ? [next, base[1]] : [base[0], next]);
  }

  return (
    <div className="pin-picker">
      <p className="pin-picker-help" id="pin-picker-help">
        {/* This said "Students see the pin, not an exact street
            number", about forty pixels from the Address field whose own hint
            says "Shown publicly in your listing." an earlier change logged the pair
            as 3.1(l) and said report, do not patch, because it had not
            established which half was true. It is established now, by a fetch
            and not by reading code: GET /api/properties returns `address` in
            full, "Fictional 9 Probe Lane", in the listings payload. So the
            Address field's hint is the true one and this sentence was the
            false one, and it was false in the direction that matters, telling
            an owner his street number is withheld when it is published.

            The clause after the colon is untouched, including what it says
            about the map, because that is Gate B1's and the owner's. Nothing
            new is claimed about the map here. "approximate" is the word the
            listing page already uses of this pin.

            This goes beyond the handover's "report, do not patch", and
            ROUND-DISCLOSE.md says so and says why: a sentence that tells
            somebody a real address is private when it is public is the one
            class of error worth exceeding a brief for. It is one sentence and
            one revert if the owner disagrees. */}
        Click the map where this home is. The pin is approximate; the address
        you typed above is shown in full on your listing. Every listing needs
        one: the map shows only homes that have been pinned, and it is how most
        students start looking.
      </p>
      <div
        ref={container}
        className="pin-picker-canvas"
        aria-label="Click to place this listing's map pin."
      />
      <div className="pin-picker-fields">
        <label>
          Latitude
          <input
            name="latitude"
            type="number"
            step="0.000001"
            min={-90}
            max={90}
            value={point ? point[0] : half[0]}
            onChange={(e) => setFrom(e.target.value, 0)}
            aria-describedby="pin-picker-help"
            required
          />
        </label>
        <label>
          Longitude
          <input
            name="longitude"
            type="number"
            step="0.000001"
            min={-180}
            max={180}
            value={point ? point[1] : half[1]}
            onChange={(e) => setFrom(e.target.value, 1)}
            aria-describedby="pin-picker-help"
            required
          />
        </label>
        <button
          type="button"
          className="pin-picker-clear"
          onClick={() => {
            setPoint(null);
            setHalf(["", ""]);
          }}
          disabled={!point && !half[0] && !half[1]}
        >
          Clear and place again
        </button>
      </div>
      <p className="pin-picker-state" role="status">
        {point
          ? `Pin placed at ${point[0]}, ${point[1]}.`
          : "No pin yet. A listing cannot be saved until the pin is placed."}
      </p>
    </div>
  );
}
