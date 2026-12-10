// /u/:uni/housing: somewhere to live near campus. Two parts only: the university's
// own residences (fees as the official page quotes them, with source and date), then
// the nearest homes from the app's listings, which in this preview are samples.
// "Choose budget and room type" brings back the client's budget and room-type questions: optional,
// behind a disclosure, saved with the plan in this browser only.
import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { demoProperties } from "../../../../shared/demo";
import type { Property } from "../../../../shared/types";
import { PropertyCard } from "../../components";
import { api, configured, useLoad } from "../../lib";
import { PlanBand, Source, mapLinkFor, unknownCampus } from "../../plan-shared";
import { factDate, loadUniversity } from "../../uni/data";
import {
  ROOM_TYPES,
  readPlanContext,
  savePlanContext,
  type RoomType,
} from "../../uni/plan-context";
import type { Level, UniversityData } from "../../uni/types";
import { LEVELS, uniById } from "../../uni/universities";
import { feeIncludesMealPlan, formatAmount, periodLabel } from "../myplan/fees";
import {
  filterHomes,
  filterText,
  kmText,
  NEAR_KM,
  nearestHomes,
  residenceRows,
  type HomeFilter,
  type ResidenceRow,
} from "./campus-housing";
import "../../landing-v7.css";
import "../../plan-page.css";

/** How many residences show before "More". */
const SHOWN = 3;
/** Monthly budgets offered by "Choose budget and room type", in CAD. */
const BUDGETS = [800, 1000, 1200, 1500, 2000, 2500];

function Residence({ row, data }: { row: ResidenceRow; data: UniversityData }) {
  const { residence, fee, walkMin } = row;
  const mealExtra =
    residence.meal_plan === "required" &&
    !feeIncludesMealPlan(residence.fee_text);
  return (
    <li>
      <strong>{residence.name}</strong>
      <span>
        {fee
          ? `From ${formatAmount(fee.amount)} ${periodLabel(fee.period)}${mealExtra ? ", meal plan extra" : ""}`
          : "Fees on the official page"}
      </span>
      <span className="v7-plan-source">
        {fee?.period === "year8" && (
          <>
            About {formatAmount(Math.round(fee.amount / 8))} a month (our
            calculation).{" "}
          </>
        )}
        {walkMin !== null && <>{walkMin} min walk to class, our estimate. </>}
        <Source url={residence.source_url} date={factDate(residence, data)} />
      </span>
    </li>
  );
}

export function HousingPage() {
  const { uni: uniParam } = useParams();
  const uni = uniById(uniParam);
  const [saved] = useState(() => readPlanContext());
  const level: Level = (saved.uniId === uni?.id && saved.level) || "undergrad";
  const [filter, setFilter] = useState<HomeFilter>({
    budget: saved.budget ?? null,
    room: saved.room ?? null,
  });
  const [notSaved, setNotSaved] = useState(false);
  function narrow(next: HomeFilter) {
    setFilter(next);
    setNotSaved(
      !savePlanContext({
        budget: next.budget ?? null,
        room: next.room ?? null,
      }),
    );
  }

  const [data, setData] = useState<UniversityData | null>(null);
  const [failed, setFailed] = useState(false);
  const uniId = uni?.id;
  useEffect(() => {
    if (!uniId) return;
    let live = true;
    setData(null);
    setFailed(false);
    loadUniversity(uniId)
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    document.title = `Housing near ${uniById(uniId)!.short} · RabbitNest`;
    return () => {
      live = false;
    };
  }, [uniId]);

  const homes = useLoad(
    () =>
      configured
        ? api<Property[]>("/properties?sort=price-low")
        : Promise.resolve(demoProperties),
    [],
  );

  // Coming back from a home ("Back to housing near …") returns to the homes, not the top.
  const { hash } = useLocation();
  const ready = Boolean((data || failed) && homes.data);
  useEffect(() => {
    if (hash !== "#homes" || !ready) return;
    const frame = requestAnimationFrame(() =>
      document
        .getElementById("homes")
        ?.scrollIntoView({ behavior: "instant", block: "start" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [hash, ready]);

  if (!uni) return <Navigate to={unknownCampus(uniParam)} replace />;

  const levelWord = LEVELS.find((l) => l.id === level)?.long ?? "undergraduate";
  const rows = data ? residenceRows(data, level) : [];
  const narrowed = filterText(filter);
  const near = homes.data
    ? nearestHomes(uni, filterHomes(homes.data, filter))
    : [];

  return (
    <div className="v7-landing v7-plan">
      <PlanBand
        uni={uni}
        page="Housing"
        title="Somewhere to live,"
        accent={`close to ${uni.short}.`}
      >
        The university&rsquo;s residences first, then homes nearby.
      </PlanBand>

      <section
        className="v7-walkthrough v7-plan-sub"
        aria-labelledby="v7-res-title"
      >
        <div className="v7-wrap v7-plan-grid">
          <div className="v7-plan-intro">
            <p className="v7-label">On campus</p>
            <h2 id="v7-res-title">Residences.</h2>
            <p className="v7-plan-progress">
              For {levelWord} students, lowest price first.{" "}
              <Link to={`/start?uni=${uni.id}`}>Change</Link>
            </p>
          </div>
          <div>
            {!data ? (
              <p className="v7-plan-progress" role="status">
                {failed
                  ? "The residence list did not load. Try again later."
                  : "Loading the residences…"}
              </p>
            ) : rows.length ? (
              <>
                <ul className="v7-plan-res">
                  {rows.slice(0, SHOWN).map((row) => (
                    <Residence key={row.residence.name} row={row} data={data} />
                  ))}
                </ul>
                {rows.length > SHOWN && (
                  <details className="v7-plan-more">
                    <summary>More residences ({rows.length - SHOWN})</summary>
                    <ul className="v7-plan-res">
                      {rows.slice(SHOWN).map((row) => (
                        <Residence
                          key={row.residence.name}
                          row={row}
                          data={data}
                        />
                      ))}
                    </ul>
                  </details>
                )}
              </>
            ) : (
              <p className="v7-plan-progress">
                {uni.short} lists no residence for {levelWord} students on the
                pages we checked.{" "}
                <Source
                  url={data.official.housing_url}
                  date={factDate({}, data)}
                />
              </p>
            )}
          </div>
        </div>
      </section>

      <section
        id="homes"
        className="v7-plan-near v7-plan-sub"
        aria-labelledby="v7-near-title"
      >
        <div className="v7-wrap v7-plan-grid">
          <div className="v7-plan-intro">
            <p className="v7-label">Near campus</p>
            <h2 id="v7-near-title">Homes nearby.</h2>
            <p className="v7-plan-progress">
              Nearest first, in a straight line.{" "}
              <Link to={mapLinkFor(uni, filter)}>See them on the map</Link>
            </p>
            <details className="v7-plan-more v7-plan-narrow">
              <summary>
                {narrowed
                  ? `Showing: ${narrowed}`
                  : "Choose budget and room type"}
              </summary>
              <div className="v7-plan-form v7-plan-fields">
                <label>
                  Budget a month
                  <select
                    value={filter.budget ?? ""}
                    onChange={(event) =>
                      narrow({
                        ...filter,
                        budget: Number(event.target.value) || null,
                      })
                    }
                  >
                    <option value="">Any budget</option>
                    {BUDGETS.map((amount) => (
                      <option key={amount} value={amount}>
                        Up to ${amount.toLocaleString("en-CA")}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Room type
                  <select
                    value={filter.room ?? ""}
                    onChange={(event) =>
                      narrow({
                        ...filter,
                        room: (event.target.value as RoomType) || null,
                      })
                    }
                  >
                    <option value="">Any room</option>
                    {ROOM_TYPES.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                </label>
                <p className="v7-plan-progress">
                  {notSaved
                    ? "Your browser blocked saving, so this lasts for this visit."
                    : "Saved with your plan, in this browser only."}
                  {narrowed && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="v7-plan-text-button"
                        onClick={() => narrow({ budget: null, room: null })}
                      >
                        Clear
                      </button>
                    </>
                  )}
                </p>
              </div>
            </details>
          </div>
          <div>
            {homes.loading ? (
              <p className="v7-plan-progress" role="status">
                Loading homes…
              </p>
            ) : homes.error ? (
              <p className="v7-plan-progress" role="status">
                The homes did not load.{" "}
                <Link to={mapLinkFor(uni, filter)}>Try the map instead</Link>
              </p>
            ) : near.length ? (
              <ul className="v7-plan-homes">
                {near.map((home) => (
                  <li key={home.id}>
                    <PropertyCard property={home} />
                    <p>
                      {home.is_demo ? (
                        <span className="v7-label">Sample</span>
                      ) : null}
                      {kmText(home.km)} from campus
                    </p>
                  </li>
                ))}
              </ul>
            ) : narrowed ? (
              <p className="v7-plan-progress" role="status">
                No home within {NEAR_KM} km fits that.{" "}
                <button
                  type="button"
                  className="v7-plan-text-button"
                  onClick={() => narrow({ budget: null, room: null })}
                >
                  Show every home
                </button>
              </p>
            ) : (
              <p className="v7-plan-progress">
                No homes within {NEAR_KM} km yet.{" "}
                <Link to={mapLinkFor(uni)}>The map shows every city</Link>
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
