// /u/:uni/housemates: a few sample profiles and a short form to add your own.
// Every person shown is fictional and labelled Sample. The student's own profile is
// kept only in this browser, under one key (PROFILE_STORAGE_KEY); nothing is sent.
// RabbitNest does not check who anyone is, and the page says so.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { Navigate, useParams } from "react-router-dom";
import { PlanBand, unknownCampus } from "../../plan-shared";
import {
  arrivalMonths,
  monthLabel,
  nextIntake,
  readPlanContext,
} from "../../uni/plan-context";
import { uniById } from "../../uni/universities";
import {
  EMPTY_STORE,
  OPTIONS,
  PROFILE_STORAGE_KEY,
  rankMatches,
  sanitizeProfile,
  sanitizeStore,
  type HousemateProfile,
  type HousemateStore,
} from "./compatibility";
import { samplesFor } from "./sample-profiles";
import "../../landing-v7.css";
import "../../plan-page.css";

const SHOWN = 3;

function readStore(): HousemateStore {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    return raw ? sanitizeStore(JSON.parse(raw)) : { ...EMPTY_STORE, hi: {} };
  } catch {
    return { ...EMPTY_STORE, hi: {} };
  }
}

function writeStore(store: HousemateStore): boolean {
  try {
    if (store.profile)
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(store));
    else localStorage.removeItem(PROFILE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** "2027-08" → "August 2027". */
const arrivalText = (month: string | null) =>
  month ? monthLabel(`${month}-01`) : "Not sure yet";
const budgetText = (min: number, max: number) =>
  `$${min.toLocaleString("en-CA")} to $${max.toLocaleString("en-CA")} a month`;

export function HousematesPage() {
  const { uni: uniParam } = useParams();
  const uni = uniById(uniParam);
  const plan = useMemo(() => readPlanContext(), []);
  const [store, setStore] = useState<HousemateStore>(() => readStore());
  const [editing, setEditing] = useState(false);
  const [notSaved, setNotSaved] = useState(false);
  const formTop = useRef<HTMLHeadingElement>(null);
  const listTop = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (uni) document.title = `Housemates · ${uni.short} · RabbitNest`;
  }, [uni]);
  // Move focus with the view, but not on the first render.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    (editing ? formTop : listTop).current?.focus({ preventScroll: false });
  }, [editing]);

  if (!uni) return <Navigate to={unknownCampus(uniParam)} replace />;

  const samePlan = plan.uniId === uni.id;
  // Without a profile, order the samples against what the plan already knows.
  const me: HousemateProfile =
    store.profile ??
    sanitizeProfile({
      level: samePlan ? plan.level : null,
      arrival: ((samePlan && plan.month) || nextIntake()).slice(0, 7),
    })!;
  const shown = rankMatches(
    me,
    samplesFor(uni.id),
    new Set(store.blocked),
  ).slice(0, SHOWN);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const low = Number(form.get("budgetMin"));
    const high = Number(form.get("budgetMax"));
    const profile = sanitizeProfile({
      ...(store.profile ?? {}),
      name: String(form.get("name") ?? ""),
      level: store.profile?.level ?? (samePlan ? plan.level : null),
      arrival: String(form.get("arrival") ?? "") || null,
      budgetMin: Math.min(low, high),
      budgetMax: Math.max(low, high),
      sleep: form.get("sleep"),
      clean: form.get("clean"),
    });
    if (!profile?.name) return;
    const next = { ...store, profile };
    setNotSaved(!writeStore(next));
    setStore(next);
    setEditing(false);
  }

  function remove() {
    const next = { ...store, profile: null };
    writeStore(next);
    setStore(next);
  }

  const months = arrivalMonths(new Date(), 12).map((m) => m.slice(0, 7));
  const p = store.profile;

  return (
    <div className="v7-landing v7-plan">
      <PlanBand
        uni={uni}
        page="Housemates"
        title="Someone to share with,"
        accent={`at ${uni.short}.`}
      />

      {editing ? (
        <section
          className="v7-walkthrough v7-plan-sub"
          aria-labelledby="v7-mates-form-title"
        >
          <div className="v7-wrap v7-plan-grid">
            <div className="v7-plan-intro">
              <p className="v7-label">Your profile</p>
              <h2 id="v7-mates-form-title" ref={formTop} tabIndex={-1}>
                A few lines about you.
              </h2>
              <p className="v7-plan-progress">
                Saved in this browser only. Nobody else sees it.
              </p>
            </div>
            <form className="v7-plan-form v7-plan-fields" onSubmit={save}>
              <label>
                First name
                <input
                  name="name"
                  required
                  maxLength={40}
                  autoComplete="given-name"
                  defaultValue={p?.name ?? ""}
                />
              </label>
              <label>
                Arrival month
                <select
                  name="arrival"
                  defaultValue={
                    p?.arrival ??
                    (samePlan && plan.month ? plan.month.slice(0, 7) : "")
                  }
                >
                  <option value="">Not sure yet</option>
                  {months.map((m) => (
                    <option key={m} value={m}>
                      {arrivalText(m)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Budget a month, from ($)
                <input
                  name="budgetMin"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={10000}
                  step={50}
                  required
                  defaultValue={p?.budgetMin ?? 800}
                />
              </label>
              <label>
                Up to ($)
                <input
                  name="budgetMax"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={10000}
                  step={50}
                  required
                  defaultValue={p?.budgetMax ?? 1200}
                />
              </label>
              <label>
                Bedtime
                <select name="sleep" defaultValue={p?.sleep ?? "middle"}>
                  {OPTIONS.sleep.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tidiness
                <select name="clean" defaultValue={p?.clean ?? "in-between"}>
                  {OPTIONS.clean.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="v7-plan-form-row">
                <button type="submit" className="v7-button v7-plan-button">
                  Save my profile
                </button>
                <button
                  type="button"
                  className="v7-plan-text-button"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </section>
      ) : (
        <section
          className="v7-wrap v7-plan-near v7-plan-sub"
          aria-labelledby="v7-mates-title"
        >
          <div className="v7-plan-near-head">
            <div>
              <p className="v7-label">
                {p ? "Closest to you" : "Sample profiles"}
              </p>
              <h2 id="v7-mates-title" ref={listTop} tabIndex={-1}>
                {p ? `Hello, ${p.name}.` : "How a profile looks."}
              </h2>
            </div>
            {!p && (
              <button
                type="button"
                className="v7-button v7-plan-button"
                onClick={() => setEditing(true)}
              >
                Add yourself
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          <ul className="v7-plan-people">
            {p && (
              <li className="v7-plan-me">
                <div className="v7-plan-person-head">
                  <h3>{p.name}</h3>
                  <p className="v7-label">You · this browser only</p>
                </div>
                <p>
                  {p.arrival
                    ? `Arrives ${arrivalText(p.arrival)}`
                    : "Arrival month not set"}
                </p>
                <p>
                  <span className="v7-plan-nowrap">
                    {budgetText(p.budgetMin, p.budgetMax)}
                  </span>
                </p>
                <p className="v7-plan-person-actions">
                  <button
                    type="button"
                    className="v7-plan-text-button"
                    onClick={() => setEditing(true)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="v7-plan-text-button"
                    onClick={remove}
                  >
                    Remove
                  </button>
                </p>
                {notSaved && (
                  <p role="status">
                    Your browser blocked saving, so this lasts for this visit
                    only.
                  </p>
                )}
              </li>
            )}
            {shown.map(({ sample, match }) => (
              <li key={sample.id}>
                <div className="v7-plan-person-head">
                  <h3>{sample.name}</h3>
                  <p className="v7-label">
                    Sample{p ? ` · ${match.label}` : ""}
                  </p>
                </div>
                <p>{sample.studies}</p>
                <p>Arrives {arrivalText(sample.arrival)}</p>
                <p>
                  <span className="v7-plan-nowrap">
                    {budgetText(sample.budgetMin, sample.budgetMax)}
                  </span>
                </p>
                <p className="v7-plan-person-about">“{sample.about}”</p>
              </li>
            ))}
          </ul>
          <p className="v7-plan-quiet">
            These are made-up people, to show how it will work. RabbitNest does
            not check who anyone is.
          </p>
        </section>
      )}
    </div>
  );
}
