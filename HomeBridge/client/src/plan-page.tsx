// /u/:uni — My plan. One calm page: the campus headline over a real photo with
// three sourced facts, then three stages with only the current one open.
// Every figure is quoted from a dated source; estimates say they are estimates.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { PropertyImage } from "./components";
import { photos } from "../../shared/demo";
import { Source, mapLinkFor, unknownCampus } from "./plan-shared";
import {
  feeIncludesMealPlan,
  formatAmount,
  periodLabel,
  residenceSummary,
} from "./features/myplan/fees";
import { usePlanProgress } from "./features/myplan/plan-progress";
import { factDate, loadUniversity } from "./uni/data";
import {
  WALK_DETOUR,
  WALK_KMH,
  collectStops,
  haversineKm,
  nearestStops,
} from "./uni/geo";
import {
  currentStage,
  monthLabel,
  nextIntake,
  readPlanContext,
  savePlanContext,
  type StageId,
} from "./uni/plan-context";
import {
  LEVELS,
  isLevel,
  levelLabel,
  uniById,
  type UniversityIndexEntry,
} from "./uni/universities";
import type {
  GuidePlace,
  Level,
  Sourced,
  UniId,
  UniversityData,
} from "./uni/types";
import "./landing-v7.css";
import "./plan-page.css";

/** General guidance, from official pages only. Checked on this date. */
const GUIDES_CHECKED = "2026-11-26";
/** IRCC's "Study permit: prepare for arrival" page, checked on this date. */
const ARRIVAL_PAPERS =
  "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/prepare-arrival.html";
const ARRIVAL_PAPERS_CHECKED = "2026-11-27";

/**
 * The transit step for each campus, said shortly in our words. The source and date
 * come from the matching arrival tip in the campus's dated file (found by its title).
 */
const TRANSIT: Record<UniId, { tip: RegExp; text: string }> = {
  york: {
    tip: /PRESTO/,
    text: "Take your TTC Post-Secondary Photo ID and your PRESTO card to a Shoppers Drug Mart (one is in York Lanes) to add the student fare.",
  },
  uoft: {
    tip: /TTC/,
    text: "A PRESTO card costs $4 at subway fare machines or Shoppers Drug Mart. You can also tap a credit or debit card.",
  },
  tmu: {
    tip: /PRESTO/,
    text: "A PRESTO card costs $4 at fare machines or Shoppers Drug Mart. It starts at the adult fare, so bring your TTC Post-Secondary Photo ID to change it.",
  },
  mcmaster: {
    tip: /HSR/,
    text: "If you are an eligible undergrad, load the HSR U-Pass onto a PRESTO card with the voucher code from Mosaic. It covers HSR buses only.",
  },
  waterloo: {
    tip: /WatCard/,
    text: "Full-time students get a U-Pass on the WatCard each term for GRT buses and ION trains. It can take up to two business days to start working.",
  },
};

/** The campus's arrival tip whose title matches, if its file has one. */
function tipFor(data: UniversityData | null, title: RegExp) {
  return data?.arrival_tips?.find((t) => title.test(t.title));
}
const UHIP: Partial<Record<UniId, string>> = {
  york: "https://www.yorku.ca/international/international-students/health-insurance-health-care/uhip/",
  uoft: "https://internationalexperience.utoronto.ca/international-student-services/university-health-insurance-plan-uhip",
  mcmaster:
    "https://studentsuccess.mcmaster.ca/international-students/health-insurance/",
  tmu: "https://www.torontomu.ca/international/student-support/health/",
};

function nearestPlace(
  data: UniversityData,
  ...categories: string[]
): GuidePlace | undefined {
  const far = (p: GuidePlace) =>
    typeof p.lat === "number" && typeof p.lng === "number"
      ? haversineKm({ lat: p.lat, lng: p.lng }, data.centroid)
      : 99;
  return data.campus_guide
    .filter((p) => categories.includes(p.category))
    .sort((a, b) => far(a) - far(b))[0];
}

function Place({
  data,
  categories,
}: {
  data: UniversityData | null;
  categories: string[];
}) {
  const place = data ? nearestPlace(data, ...categories) : undefined;
  if (!place || !data) return null;
  return (
    <p>
      Near campus: {place.name}.{" "}
      <Source url={place.source_url} date={factDate(place, data)} />
    </p>
  );
}

interface Station {
  name: string;
  line: string;
  /** "station" for rail, "bus stop" for a bus stop. */
  kind: string;
  metres: number;
  walkMin: number;
  source: Sourced;
}

function campusStation(data: UniversityData | null): Station | null {
  if (!data) return null;
  const stop = nearestStops(data.centroid, collectStops(data.transit), 1)[0];
  if (!stop) return null;
  const rapid = stop.lines.find((l) => /^Line |ION/.test(l));
  const line =
    rapid ??
    (stop.lines[0] ? `${stop.mode} route ${stop.lines[0]}` : stop.mode);
  return {
    name: stop.name.replace(/\s*\(.*\)$/, ""),
    line,
    kind: /bus/i.test(stop.mode) ? "bus stop" : "station",
    metres: Math.round((stop.km * 1000) / 10) * 10,
    walkMin: Math.max(1, Math.round(((stop.km * WALK_DETOUR) / WALK_KMH) * 60)),
    source: stop,
  };
}

interface Task {
  id: string;
  title: string;
  more: ReactNode;
}

interface Stage {
  id: StageId;
  title: string;
  tasks: Task[];
}

const GUIDE = (url: string) => (
  <Source
    url={url}
    date={GUIDES_CHECKED}
    note="General information, not advice"
  />
);

function stagesFor(
  uni: UniversityIndexEntry,
  level: Level,
  data: UniversityData | null,
  station: Station | null,
): Stage[] {
  const summary = data ? residenceSummary(data, level) : null;
  const anchor = summary?.anchor ?? null;
  const levelLong = LEVELS.find((l) => l.id === level)?.long ?? "";
  const mapLink = mapLinkFor(uni);
  const intl = data?.official.international_office_url;
  const transit = tipFor(data, TRANSIT[uni.id].tip);
  // Only the TMU file quotes the ride from Pearson; elsewhere we point to the office.
  const airport = uni.id === "tmu" ? tipFor(data, /^Airport/) : undefined;
  return [
    {
      id: "before",
      title: "Before you fly",
      tasks: [
        {
          id: "live",
          title: "Choose where you will live",
          more: (
            <>
              {!data ? (
                <p>Loading the {uni.short} residence fees…</p>
              ) : anchor ? (
                <p>
                  {summary!.forLevel.length} {uni.short}{" "}
                  {summary!.forLevel.length === 1
                    ? "residence takes"
                    : "residences take"}{" "}
                  {levelLong} students. The lowest fee on the official page is{" "}
                  {formatAmount(anchor.amount)} {periodLabel(anchor.period)}, at{" "}
                  {anchor.residence.name}
                  {anchor.residence.meal_plan === "required" &&
                  !feeIncludesMealPlan(anchor.residence.fee_text)
                    ? ", plus a required meal plan"
                    : ""}
                  .{" "}
                  <Source
                    url={anchor.residence.source_url}
                    date={factDate(anchor.residence, data)}
                  />
                </p>
              ) : summary!.forLevel.length ? (
                <p>
                  {uni.short} sets its residence fees per term or instalment, so
                  we do not quote one figure.{" "}
                  <Source
                    url={summary!.forLevel[0]!.source_url}
                    date={factDate(summary!.forLevel[0]!, data)}
                  />
                </p>
              ) : (
                <p>
                  {uni.short} lists no residence for {levelLong} students on the
                  pages we checked, so a room near campus is your next stop.{" "}
                  <Source
                    url={data.official.housing_url}
                    date={factDate({}, data)}
                  />
                </p>
              )}
              <p>
                <Link to={`/u/${uni.id}/housing`}>See housing near campus</Link>
              </p>
            </>
          ),
        },
        {
          id: "ride",
          title: "See how you will get to class",
          more: station ? (
            <p>
              {station.name} ({station.line}) is about {station.metres} m from
              the middle of campus, about {station.walkMin} min on foot.{" "}
              <Source
                url={station.source.source_url}
                date={data ? factDate(station.source, data) : null}
                note="The walking time is our estimate"
              />
            </p>
          ) : (
            <p>Loading the stations near {uni.short}…</p>
          ),
        },
        {
          id: "scam",
          title: "Check a landlord’s message before you pay",
          more: (
            <p>
              RabbitNest does not check landlords or listings. Slow down if the
              rent is far below similar rooms, or if someone wants money before
              a viewing.{" "}
              <Link to={`/u/${uni.id}/scam-check`}>
                Paste a message into the scam check
              </Link>
            </p>
          ),
        },
        {
          id: "papers",
          title: "Keep your study permit papers with you",
          more: (
            <p>
              At the border, have your passport, the port of entry letter of
              introduction from the visa office, and your letter of acceptance.{" "}
              <Source url={ARRIVAL_PAPERS} date={ARRIVAL_PAPERS_CHECKED} />
            </p>
          ),
        },
        {
          id: "viewing",
          title: "Book a viewing in your own time zone",
          more: (
            <p>
              Virtual or in person, with times shown in your time zone. No money
              goes through RabbitNest. In this preview the homes are samples and
              bookings are not saved. <Link to={mapLink}>Open the map</Link>
            </p>
          ),
        },
      ],
    },
    {
      id: "landing",
      title: "Landing week",
      tasks: [
        {
          id: "airport",
          title: "Get from the airport to your room",
          more: airport ? (
            <p>
              From Toronto Pearson, the UP Express reaches Union Station in
              about 25 minutes, then take the subway, walk or a taxi to campus.
              A taxi all the way is about $55.{" "}
              <Source
                url={airport.source_url}
                date={data ? factDate(airport, data) : null}
              />
            </p>
          ) : (
            <p>
              Plan this ride before you fly, so you are not choosing it tired
              and cold. If you are unsure, ask {uni.short}&rsquo;s international
              office.{" "}
              {intl && (
                <Source url={intl} date={data ? factDate({}, data) : null} />
              )}
            </p>
          ),
        },
        {
          id: "transit",
          title: "Set up your transit card",
          more: (
            <>
              <p>
                {transit && data ? (
                  <>
                    {TRANSIT[uni.id].text}{" "}
                    <Source
                      url={transit.source_url}
                      date={factDate(transit, data)}
                    />
                  </>
                ) : (
                  <>
                    Ask at the international office which student fare or U-Pass
                    you get, and set it up before your first trip.{" "}
                    {intl && (
                      <Source
                        url={intl}
                        date={data ? factDate({}, data) : null}
                      />
                    )}
                  </>
                )}
              </p>
              <Place data={data} categories={["transit card"]} />
            </>
          ),
        },
        {
          id: "phone",
          title: "Get a Canadian phone number",
          more: (
            <>
              <p>
                Landlords, the bank and sign-in codes all need one. Prepaid or
                monthly, the Wireless Code covers you either way.{" "}
                {GUIDE("https://crtc.gc.ca/eng/phone/mobile/codesimpl.htm")}
              </p>
              <Place data={data} categories={["phone/SIM"]} />
            </>
          ),
        },
        {
          id: "bank",
          title: "Open a bank account",
          more: (
            <>
              <p>
                You can open one as a newcomer with the right ID. Then you can
                keep a record of every rent payment.{" "}
                {GUIDE(
                  "https://www.canada.ca/en/financial-consumer-agency/services/banking/opening-bank-account.html",
                )}
              </p>
              <Place data={data} categories={["bank"]} />
            </>
          ),
        },
        {
          id: "intl",
          title: "Visit the international office",
          more: (
            <>
              <p>
                Your first stop on campus for study-permit questions.{" "}
                {intl && (
                  <Source url={intl} date={data ? factDate({}, data) : null} />
                )}
              </p>
              <Place data={data} categories={["international office"]} />
            </>
          ),
        },
      ],
    },
    {
      id: "month",
      title: "First month",
      tasks: [
        {
          id: "sin",
          title: "Apply for your SIN, if you plan to work",
          more: (
            <p>
              A Social Insurance Number is the 9-digit number you need to work
              in Canada. Apply only if your study permit lets you work, and keep
              it private.{" "}
              {GUIDE(
                "https://www.canada.ca/en/employment-social-development/services/sin/temporary-residents.html",
              )}
            </p>
          ),
        },
        {
          id: "uhip",
          title: "Check when your health cover starts",
          more: (
            <p>
              International students here are covered by UHIP, not OHIP. Check
              when your cover starts and how to get your card.{" "}
              {GUIDE(UHIP[uni.id] ?? intl ?? uni.housingUrl)}
            </p>
          ),
        },
        {
          id: "lease",
          title: "Read the standard lease before you sign",
          more: (
            <p>
              Most private rentals in Ontario must use the government’s standard
              lease, and a landlord can only ask for certain deposits.{" "}
              {GUIDE(
                "https://www.ontario.ca/page/guide-ontarios-standard-lease",
              )}
            </p>
          ),
        },
      ],
    },
  ];
}

/** The room photo the homepage already uses for each campus's city. */
const PHOTO: Record<UniId, string> = {
  york: photos[4],
  uoft: photos[1],
  tmu: photos[2],
  mcmaster: photos[5],
  waterloo: photos[3],
};
export function PlanPage() {
  const { uni: uniParam } = useParams();
  const [params] = useSearchParams();
  const uni = uniById(uniParam);
  const saved = useMemo(() => readPlanContext(), []);
  const queryLevel = params.get("level");
  const sameUni = saved.uniId === uni?.id;
  const chosenLevel: Level | null = isLevel(queryLevel)
    ? queryLevel
    : sameUni
      ? saved.level
      : null;
  const chosenMonth = sameUni ? saved.month : null;
  const level: Level = chosenLevel ?? "undergrad";
  const month = chosenMonth ?? nextIntake();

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
    // A plan opened from a link becomes this browser's plan.
    const now = readPlanContext();
    if (now.uniId !== uniId || (chosenLevel && now.level !== chosenLevel))
      savePlanContext({
        uniId,
        level: chosenLevel,
        month: now.uniId === uniId ? now.month : null,
      });
    document.title = `Your plan for ${uniById(uniId)!.short} · RabbitNest`;
    return () => {
      live = false;
    };
  }, [uniId, chosenLevel]);

  const station = useMemo(() => campusStation(data), [data]);
  const stageNow = currentStage(month);
  const [open, setOpen] = useState<StageId>(stageNow);
  const progress = usePlanProgress(uni?.id ?? "york");

  if (!uni) return <Navigate to={unknownCampus(uniParam)} replace />;

  const stages = stagesFor(uni, level, data, station);
  const total = stages.reduce((n, s) => n + s.tasks.length, 0);
  const doneCount = stages.reduce(
    (n, s) => n + s.tasks.filter((t) => progress.done[t.id]).length,
    0,
  );
  const summary = data ? residenceSummary(data, level) : null;
  const anchor = summary?.anchor ?? null;
  const change = `/start?uni=${uni.id}`;
  // TMU quotes rent "per installment (4 installments)": say how many, not a sum.
  const instalments = summary?.forLevel
    .map((r) => r.fee_text?.match(/\((\d) installments?\)/i)?.[1])
    .find(Boolean);
  const mealAlwaysExtra = Boolean(
    summary?.forLevel.length &&
    summary.forLevel.every(
      (r) => r.meal_plan === "required" && !feeIncludesMealPlan(r.fee_text),
    ),
  );

  return (
    <div className="v7-landing v7-plan">
      <section className="v7-hero v7-plan-hero" aria-labelledby="v7-plan-title">
        <div className="v7-plan-head">
          <div className="v7-hero-images" aria-hidden="true">
            <PropertyImage src={PHOTO[uni.id]} alt="" fetchPriority="high" />
          </div>
          <div className="v7-wrap v7-hero-content">
            <p className="v7-label">Your plan · {uni.campus}</p>
            <h1
              id="v7-plan-title"
              data-long={uni.name.length > 22 || undefined}
            >
              {uni.name}, <em>before you land.</em>
            </h1>
            <div className="v7-hero-actions">
              <a className="v7-button" href="#v7-plan-stages">
                {doneCount ? "Go to your next step" : "Start with step one"}
                <ArrowDown size={18} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
        <div className="v7-wrap v7-plan-facts-wrap">
          <ul className="v7-plan-facts">
            <li>
              <span className="v7-label">Residence</span>
              {!data ? (
                <strong>{failed ? "Not loaded" : "…"}</strong>
              ) : anchor ? (
                <>
                  <strong>
                    From {formatAmount(anchor.amount)}{" "}
                    <small>{periodLabel(anchor.period)}</small>
                  </strong>
                  <p>
                    {anchor.residence.name}
                    {anchor.residence.meal_plan === "required" &&
                    !feeIncludesMealPlan(anchor.residence.fee_text)
                      ? ", meal plan extra"
                      : ""}
                    .{" "}
                    <Source
                      url={anchor.residence.source_url}
                      date={factDate(anchor.residence, data)}
                    />
                  </p>
                </>
              ) : summary!.forLevel.length ? (
                <>
                  <strong>
                    {instalments ? `${instalments} payments` : "Per term"}{" "}
                    <small>
                      a year{mealAlwaysExtra ? ", meal plan extra" : ""}
                    </small>
                  </strong>
                  <p>
                    Each amount is on the official page.{" "}
                    <Source
                      url={summary!.forLevel[0]!.source_url}
                      date={factDate(summary!.forLevel[0]!, data)}
                    />
                  </p>
                </>
              ) : (
                <>
                  <strong>None listed</strong>
                  <p>
                    For {levelLabel(level)} students.{" "}
                    <Source
                      url={data.official.housing_url}
                      date={factDate({}, data)}
                    />
                  </p>
                </>
              )}
            </li>
            <li>
              <span className="v7-label">To class</span>
              {station ? (
                <>
                  <strong>
                    {station.walkMin} min{" "}
                    <small>on foot from the {station.kind}</small>
                  </strong>
                  <p>
                    {station.name}. Walk time is our estimate.{" "}
                    <Source
                      url={station.source.source_url}
                      date={data ? factDate(station.source, data) : null}
                    />
                  </p>
                </>
              ) : (
                <strong>{failed ? "Not loaded" : "…"}</strong>
              )}
            </li>
            <li>
              <span className="v7-label">You arrive</span>
              <strong>{monthLabel(month)}</strong>
              <p>
                {levelLabel(level)}.{" "}
                {chosenMonth && chosenLevel
                  ? "Your answers, saved in this browser."
                  : "Our guess until you tell us."}{" "}
                <Link to={change}>
                  {chosenMonth && chosenLevel ? "Change" : "Set yours"}
                </Link>
              </p>
            </li>
          </ul>
        </div>
      </section>

      <section
        id="v7-plan-stages"
        className="v7-walkthrough v7-plan-stages"
        aria-labelledby="v7-plan-stages-title"
      >
        <div className="v7-wrap v7-plan-grid">
          <div className="v7-plan-intro">
            <p className="v7-label">Your steps</p>
            <h2 id="v7-plan-stages-title">One stage at a time.</h2>
            <p className="v7-plan-progress">
              {doneCount} of {total} done.{" "}
              {progress.saved
                ? "Saved in this browser only."
                : "Your browser is not saving, so this lasts for this visit only."}
            </p>
          </div>
          <ol className="v7-steps v7-plan-steps">
            {stages.map((stage, index) => {
              const isOpen = open === stage.id;
              return (
                <li key={stage.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(stage.id)}
                    aria-expanded={isOpen}
                    aria-controls={`v7-plan-${stage.id}`}
                  >
                    <span className="v7-step-number">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span>
                      {stage.title}
                      {stage.id === stageNow && (
                        <span className="v7-label v7-plan-now">
                          You are here
                        </span>
                      )}
                    </span>
                  </button>
                  <div
                    id={`v7-plan-${stage.id}`}
                    className="motion-collapse"
                    data-open={isOpen}
                    aria-hidden={!isOpen}
                    inert={!isOpen}
                  >
                    <div className="motion-collapse-clip">
                      <ul className="v7-plan-tasks">
                        {stage.tasks.map((task) => (
                          <li key={task.id}>
                            <input
                              id={`v7-task-${task.id}`}
                              type="checkbox"
                              checked={Boolean(progress.done[task.id])}
                              onChange={(event) =>
                                progress.toggle(task.id, event.target.checked)
                              }
                            />
                            <div>
                              <label htmlFor={`v7-task-${task.id}`}>
                                {task.title}
                              </label>
                              <details>
                                <summary>
                                  More
                                  <span className="v7-plan-sr">
                                    {" "}
                                    about: {task.title}
                                  </span>
                                </summary>
                                {task.more}
                              </details>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <nav
        className="v7-wrap v7-plan-next"
        aria-labelledby="v7-plan-next-title"
      >
        <p className="v7-label" id="v7-plan-next-title">
          When you are ready
        </p>
        <ul className="v7-plan-links">
          <li>
            <Link to={`/u/${uni.id}/housing`}>
              <strong>Housing near campus</strong>
              <span>Residences, then sample homes nearby.</span>
              <ArrowRight size={22} aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link to={`/u/${uni.id}/scam-check`}>
              <strong>The scam check</strong>
              <span>Paste a listing or a message before you pay anyone.</span>
              <ArrowRight size={22} aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link to={`/u/${uni.id}/housemates`}>
              <strong>Housemates</strong>
              <span>Sample profiles, and a place to add your own.</span>
              <ArrowRight size={22} aria-hidden="true" />
            </Link>
          </li>
        </ul>
      </nav>
    </div>
  );
}
