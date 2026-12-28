import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { photos } from "../../shared/demo";
import { campusesWithoutAPlan, noPlanSentence } from "./uni/campuses";
import { arrivalMonths, monthLabel, savePlanContext } from "./uni/plan-context";
import { LEVELS, UNIVERSITIES, isLevel, isUniId } from "./uni/universities";
import type { Level, UniId } from "./uni/types";
import "./start-page.css";

const questions = [
  "Where will you study?",
  "What level are you?",
  "When do you arrive?",
];
const hints = [
  "Your plan is built around this campus.",
  "Residences differ by level, so we show the ones that take you.",
  "Choose the month you land. You can change it later.",
];
// Campuses the product names but has no researched plan for. The first question
// says so, instead of letting a Mohawk College student take the McMaster plan and
// never learn it was not theirs.
const otherCampuses = campusesWithoutAPlan();
type Answers = { uni: UniId | null; level: Level | null; month: string | null };
export function StartPage() {
  // A new plan starts blank, or from what the homepage picker already asked.
  const [params] = useSearchParams();
  const [answers, setAnswers] = useState<Answers>(() => {
    const uni = params.get("uni");
    const level = params.get("level");
    return { uni: isUniId(uni) ? uni : null, level: isLevel(level) ? level : null, month: null };
  });
  const [step, setStep] = useState(() => (!answers.uni ? 0 : !answers.level ? 1 : 2));
  const [firstStep] = useState(step);
  // Set when a /u/… link named a campus we do not have (see unknownCampus).
  const missing = params.get("missing")?.slice(0, 40) ?? null;
  const remaining = 3 - firstStep;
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
  const months = arrivalMonths().map((value) => {
    const [label, year] = monthLabel(value).split(" ");
    return { value, label: label!, year: year! };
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
  function openPlan(next: Answers) {
    if (!next.uni || !next.level || !next.month) return;
    if (!savePlanContext({ uniId: next.uni, level: next.level, month: next.month })) setStorageError(true);
    navigate(`/u/${next.uni}?level=${next.level}`);
  }
  function choose<K extends keyof Answers>(key: K, value: Answers[K]) {
    if (advancing.current) return;
    const next = { ...answers, [key]: value };
    setAnswers(next);
    advancing.current = true;
    setPending(true);
    timer.current = setTimeout(
      () => {
        timer.current = null;
        if (step === 2) openPlan(next);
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
          <span className="start-eyebrow">One minute</span>
          <h2>{remaining === 1 ? "One more question" : remaining === 2 ? "Two questions" : "Three questions"}, then your plan.</h2>
          <p>
            {remaining === 1 ? "The month you arrive." : <>Your campus, your level<br />and the month you arrive.</>}
          </p>
        </div>
      </aside>
      <section className="start-form-panel">
        <form onSubmit={next} aria-busy={pending}>
          <div className="start-meta">
            <span aria-hidden="true" />
            <span>{remaining === 1 && step === 2 ? "Last question" : `Question ${step + 1} of 3`}</span>
          </div>
          <progress aria-label="Onboarding progress" value={step + 1} max={3} />
          <div
            key={step}
            className="start-question"
            data-direction={step < previousStep.current ? "back" : "forward"}
          >
            <h1 ref={heading} tabIndex={-1}>
              {questions[step]}
            </h1>
            <p className="start-hint" role={missing && step === 0 ? "status" : undefined}>
              {missing && step === 0
                ? `We do not have a plan for “${missing}” yet. These five are ready.`
                : hints[step]}
            </p>
            <div className="start-options" role="group" aria-label={questions[step]}>
              {step === 0 &&
                UNIVERSITIES.map((u) =>
                  option(u.name, u.city, answers.uni === u.id, () => choose("uni", u.id)),
                )}
              {step === 1 &&
                LEVELS.map((l) =>
                  option(l.label, "", answers.level === l.id, () => choose("level", l.id)),
                )}
              {step === 2 &&
                months.map((m) =>
                  option(m.label, m.year, answers.month === m.value, () => choose("month", m.value)),
                )}
            </div>
            {step === 0 && otherCampuses.length > 0 && (
              <p className="start-privacy">
                {/* The same string the homepage picker shows, from
                    uni/campuses.ts, so a student reads one sentence and not two
                    that drifted. */}
                {noPlanSentence()}{" "}
                <Link className="text-link" to="/map">
                  See the homes on the map
                </Link>
              </p>
            )}
          </div>
          <div className="start-actions">
            <button type="button" className="start-next start-back" onClick={back}>
              <ArrowLeft size={16} aria-hidden="true" /> Back
            </button>
          </div>
          <p className="start-privacy">
            {storageError
              ? "Browser storage is unavailable. Your plan still opens, but it will not be remembered."
              : "Your answers stay in this browser. Nothing is sent to an account."}
          </p>
        </form>
      </section>
    </div>
  );
}
