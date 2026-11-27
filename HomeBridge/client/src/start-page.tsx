import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { demoProperties, photos } from "../../shared/demo";
import { rentalMapAreas } from "./rental-areas";
import "./start-page.css";

const countries = [
  ["Vietnam", "Hà Nội", "Asia/Ho_Chi_Minh"],
  ["India", "New Delhi", "Asia/Kolkata"],
  ["China", "Beijing", "Asia/Shanghai"],
  ["Philippines", "Manila", "Asia/Manila"],
  ["Nigeria", "Lagos", "Africa/Lagos"],
  ["Already in Canada", "Ontario time", "America/Toronto"],
  [
    "Somewhere else",
    "We use your device time",
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  ],
];
const campuses = rentalMapAreas
  .flatMap((area) =>
    area.campuses.split(" · ").map((name) => [name, area.city]),
  )
  .sort(
    (a, b) =>
      ["North York", "Toronto", "Mississauga", "Hamilton", "Waterloo"].indexOf(
        a[1],
      ) -
      ["North York", "Toronto", "Mississauga", "Hamilton", "Waterloo"].indexOf(
        b[1],
      ),
  );
const types = ["Private room", "Shared room", "Studio", "Entire apartment"];
const questions = [
  "Where are you moving from?",
  "Which campus will you attend?",
  "When do you want to move in?",
  "What is your monthly budget?",
  "What kind of place would suit you?",
  "How would you like to see homes?",
];
const hints = [
  "Choose your home time zone for planning viewings.",
  "We look for homes near the campus you choose.",
  "Homes available by then will show first.",
  "Choose an amount, or release the slider to use your budget. Prices are in CAD.",
  "Choose a room type, or select any room type to keep your options open.",
  "Choose a viewing option to open your matching homes.",
];
type Answers = {
  country: string;
  campus: string;
  month: string;
  budget: number | null;
  rooms: string[] | null;
  viewing: string;
};
const empty: Answers = {
  country: "",
  campus: "",
  month: "",
  budget: null,
  rooms: null,
  viewing: "",
};
export function StartPage() {
  // Every new questionnaire starts blank; Back keeps this session's choices.
  const [answers, setAnswers] = useState<Answers>(() => ({ ...empty }));
  const [step, setStep] = useState(0);
  const [storageError, setStorageError] = useState(false);
  const [pending, setPending] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const advancing = useRef(false);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const navigate = useNavigate();
  const months = Array.from({ length: 8 }, (_, i) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() + i + 1);
    return {
      value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`,
      label: date.toLocaleString("en", { month: "long" }),
      year: String(date.getFullYear()),
    };
  });
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (previousStep.current !== step) {
      heading.current?.scrollIntoView({
        block: "nearest",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    }
    previousStep.current = step;
  }, [step]);
  function save(next: Answers) {
    try {
      localStorage.setItem("rabbitnest-onboarding", JSON.stringify(next));
    } catch {
      setStorageError(true);
    }
  }
  function showMatches(next: Answers) {
    if (
      !next.country || !next.campus || !next.month || next.budget === null ||
      next.rooms === null || !next.viewing
    ) return;
    const city = campuses.find((c) => c[0] === next.campus)?.[1] || "";
    const query = new URLSearchParams({
      city,
      max: String(next.budget),
      campus: next.campus,
      move: next.month,
      viewing: next.viewing,
      timezone: countries.find((c) => c[0] === next.country)?.[2] || "",
      tab: "for-you",
    });
    next.rooms.forEach((room) => query.append("room_type", room));
    navigate(`/map?${query}`);
  }
  function choose<K extends keyof Answers>(key: K, value: Answers[K]) {
    if (advancing.current) return;
    const next = { ...answers, [key]: value };
    setAnswers(next);
    save(next);
    advancing.current = true;
    setPending(true);
    timer.current = setTimeout(
      () => {
        timer.current = null;
        if (step === 5) showMatches(next);
        else setStep(step + 1);
        advancing.current = false;
        setPending(false);
      },
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240,
    );
  }
  function back() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    advancing.current = false;
    setPending(false);
    if (step === 0) navigate("/");
    else setStep(step - 1);
  }
  function next(event: FormEvent) {
    event.preventDefault();
    if (step === 3 && answers.budget !== null) choose("budget", answers.budget);
  }
  function option(
    label: string,
    detail: string,
    selected: boolean,
    choose: () => void,
  ) {
    return (
      <button
        type="button"
        key={label}
        className="start-option"
        aria-pressed={selected}
        disabled={pending}
        onClick={choose}
      >
        <span>
          <strong>{label}</strong>
          {detail && <small>{detail}</small>}
        </span>
        <span className="start-check" aria-hidden="true">
          {selected && <Check size={14} />}
        </span>
      </button>
    );
  }
  return (
    <div className="v7-page start-page">
      <aside
        className="start-photo"
        style={{
          backgroundImage: `linear-gradient(0deg, #102538d9, #10253808), url(${photos[5]})`,
        }}
      >
        <div>
          <span className="start-eyebrow">Two minutes</span>
          <h2>Six questions, then your map.</h2>
          <p>
            Where you are coming from, your campus, your budget
            <br />
            and the kind of place you like.
          </p>
        </div>
      </aside>
      <section className="start-form-panel">
        <form onSubmit={next} aria-busy={pending}>
          <div className="start-meta">
            <span aria-hidden="true" />
            <span>Question {step + 1} of 6</span>
          </div>
          <progress aria-label="Onboarding progress" value={step + 1} max={6} />
          <div
            key={step}
            className="start-question"
            data-direction={step < previousStep.current ? "back" : "forward"}
          >
            <h1 ref={heading} tabIndex={-1}>
              {questions[step]}
            </h1>
            <p className="start-hint">{hints[step]}</p>
            <div
              className={`start-options ${step === 1 || step === 5 ? "single" : ""}`}
              role="group"
              aria-label={questions[step]}
              hidden={step === 3}
            >
              {step === 0 &&
                countries.map(([name, detail]) =>
                  option(name, detail, answers.country === name, () =>
                    choose("country", name),
                  ),
                )}
              {step === 1 &&
                campuses.map(([name, city]) =>
                  option(name, city, answers.campus === name, () =>
                    choose("campus", name),
                  ),
                )}
              {step === 2 &&
                months.map((m) =>
                  option(m.label, m.year, answers.month === m.value, () =>
                    choose("month", m.value),
                  ),
                )}
              {step === 4 &&
                [...types, "Any room type"].map((type) =>
                  option(
                    type,
                    "",
                    type === "Any room type"
                      ? answers.rooms !== null && answers.rooms.length === 0
                      : answers.rooms?.includes(type) === true,
                    () =>
                      choose("rooms", type === "Any room type" ? [] : [type]),
                  ),
                )}
              {step === 5 &&
                [
                  ["Virtual viewing", "A live video call with the landlord"],
                  ["In person", "Visit once you are in Ontario"],
                  ["Either is fine", "Show me both"],
                ].map(([name, detail]) =>
                  option(name, detail, answers.viewing === name, () =>
                    choose("viewing", name),
                  ),
                )}
            </div>
            {step === 3 && (
              <div className="start-budget">
                <output htmlFor="rent-budget" data-unanswered={answers.budget === null}>
                  {answers.budget === null
                    ? "Choose a budget"
                    : `$${answers.budget.toLocaleString("en-CA")}`}
                </output>
                <p>per month · CAD</p>
                <div
                  className="start-budget-presets"
                  role="group"
                  aria-label="Choose monthly budget"
                >
                  {[800, 1200, 1500, 2000, 2500, 3000].map((amount) =>
                    option(
                      `$${amount.toLocaleString("en-CA")}`,
                      "",
                      answers.budget === amount,
                      () => choose("budget", amount),
                    ),
                  )}
                </div>
                <label className="start-slider-label" htmlFor="rent-budget">
                  Or choose a custom amount
                </label>
                <input
                  id="rent-budget"
                  aria-describedby="budget-keyboard"
                  type="range"
                  min="600"
                  max="3000"
                  step="50"
                  value={answers.budget ?? 1500}
                  aria-valuetext={answers.budget === null
                    ? "No budget selected. Adjust the slider to choose an amount."
                    : `$${answers.budget.toLocaleString("en-CA")} CAD per month`}
                  disabled={pending}
                  onChange={(e) =>
                    setAnswers((a) => ({
                      ...a,
                      budget: Number(e.target.value),
                    }))
                  }
                  onPointerUp={(e) =>
                    choose("budget", Number(e.currentTarget.value))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      choose("budget", Number(e.currentTarget.value));
                    }
                  }}
                />
                <p id="budget-keyboard" className="start-keyboard-hint">
                  Using a keyboard? Adjust with the arrow keys, then press Enter
                  to select.
                </p>
                <div className="start-range-labels">
                  <span>$600</span>
                  <span>$3,000</span>
                </div>
                <p className="start-budget-note">
                  {answers.budget === null
                    ? "Choose an amount above or adjust the slider to see homes within your budget."
                    : `${demoProperties.filter((p) => p.monthly_rent <= answers.budget!).length} of ${demoProperties.length} sample homes are within this budget.`}
                </p>
              </div>
            )}
          </div>
          <div className="start-actions">
            <button type="button" className="start-next start-back" onClick={back}>
              <ArrowLeft size={16} aria-hidden="true" /> Back
            </button>
          </div>
          <p className="start-privacy">
            {storageError
              ? "Browser storage is unavailable. You can still continue to your map."
              : "Your answers stay in this browser. Nothing is sent to an account."}
          </p>
        </form>
      </section>
    </div>
  );
}
