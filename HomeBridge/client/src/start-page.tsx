import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { demoProperties, photos } from "../../shared/demo";
import { rentalMapAreas } from "./rental-areas";
import "./start-page.css";

const countries = [["Vietnam", "Hà Nội", "Asia/Ho_Chi_Minh"], ["India", "New Delhi", "Asia/Kolkata"], ["China", "Beijing", "Asia/Shanghai"], ["Philippines", "Manila", "Asia/Manila"], ["Nigeria", "Lagos", "Africa/Lagos"], ["Already in Canada", "Ontario time", "America/Toronto"], ["Somewhere else", "We use your device time", Intl.DateTimeFormat().resolvedOptions().timeZone]];
const campuses = rentalMapAreas.flatMap(area => area.campuses.split(" · ").map(name => [name, area.city])).sort((a,b) => ["North York", "Toronto", "Mississauga", "Hamilton", "Waterloo"].indexOf(a[1]) - ["North York", "Toronto", "Mississauga", "Hamilton", "Waterloo"].indexOf(b[1]));
const types = ["Private room", "Shared room", "Studio", "Entire apartment"];
const questions = ["Where are you moving from?", "Which campus will you attend?", "When do you want to move in?", "What is your monthly budget?", "What kind of place would suit you?", "How would you like to see homes?"];
const hints = ["Choose your home time zone for planning viewings.", "We look for homes in your campus city.", "Homes available by then will show first.", "In Canadian dollars, rent only.", "Pick any that work. Leave all off to see everything.", "Your preference is saved for planning. Confirm availability with the landlord."];
type Answers = { country: string; campus: string; month: string; budget: number; rooms: string[]; viewing: string };
const empty: Answers = { country: "", campus: "", month: "", budget: 1500, rooms: [], viewing: "Either is fine" };
function restore(): Answers {
  try { const a = JSON.parse(localStorage.getItem("rabbitnest-onboarding") || "null");
    if (a && typeof a.country === "string" && typeof a.campus === "string" && typeof a.month === "string" && typeof a.budget === "number" && a.budget >= 600 && a.budget <= 3000 && Array.isArray(a.rooms) && a.rooms.every((r: string) => types.includes(r)) && typeof a.viewing === "string") return a;
  } catch { /* Browser storage may be disabled. */ }
  return empty;
}
export function StartPage() {
  const [answers, setAnswers] = useState<Answers>(restore);
  const [step, setStep] = useState(0);
  const [storageError, setStorageError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const navigate = useNavigate();
  const months = Array.from({length: 8}, (_, i) => { const date = new Date(); date.setDate(1); date.setMonth(date.getMonth() + i + 1); return { value: `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-01`, label: date.toLocaleString("en", {month:"long"}), year: String(date.getFullYear()) }; });
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (previousStep.current !== step) {
      heading.current?.scrollIntoView({
        block: "nearest",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    }
    previousStep.current = step;
  }, [step]);
  const valid = step === 0 ? countries.some(c => c[0] === answers.country) : step === 1 ? campuses.some(c => c[0] === answers.campus) : step === 2 ? months.some(m => m.value === answers.month) : true;
  function update(key: keyof Answers, value: string | number | string[]) { setAnswers(a => ({...a, [key]: value})); }
  function next(event: FormEvent) {
    event.preventDefault(); if (!valid) return;
    try { localStorage.setItem("rabbitnest-onboarding", JSON.stringify(answers)); } catch { setStorageError(true); }
    if (step < 5) { setStep(step + 1); return; }
    const city = campuses.find(c => c[0] === answers.campus)?.[1] || "";
    const query = new URLSearchParams({city, max: String(answers.budget), campus: answers.campus, move: answers.month, viewing: answers.viewing, timezone: countries.find(c => c[0] === answers.country)?.[2] || "", tab: "for-you"});
    answers.rooms.forEach(room => query.append("room_type", room));
    navigate(`/map?${query}`);
  }
  function option(label: string, detail: string, selected: boolean, choose: () => void) {
    return <button type="button" key={label} className="start-option" aria-pressed={selected} onClick={choose}><span><strong>{label}</strong>{detail && <small>{detail}</small>}</span><span className="start-check" aria-hidden="true">{selected && <Check size={14}/>}</span></button>;
  }
  return <div className="v7-page start-page"><aside className="start-photo" style={{backgroundImage: `linear-gradient(0deg, #102538d9, #10253808), url(${photos[5]})`}}><div><span className="start-eyebrow">Two minutes</span><h2>Six questions, then your map.</h2><p>Where you are coming from, your campus, your budget<br/>and the kind of place you like.</p></div></aside><section className="start-form-panel"><form onSubmit={next}><div className="start-meta">{step > 0 ? <button type="button" onClick={() => setStep(step-1)}><ArrowLeft size={15}/> Back</button> : <span/>}<span>Question {step+1} of 6</span></div><progress aria-label="Onboarding progress" value={step+1} max={6}/><div key={step} className="start-question" data-direction={step < previousStep.current ? "back" : "forward"}><h1 ref={heading} tabIndex={-1}>{questions[step]}</h1><p className="start-hint">{hints[step]}</p>
    <div className={`start-options ${step === 1 || step === 5 ? "single" : ""}`} role="group" aria-label={questions[step]}>
    {step === 0 && countries.map(([name, detail]) => option(name, detail, answers.country === name, () => update("country", name)))}
    {step === 1 && campuses.map(([name, city]) => option(name, city, answers.campus === name, () => update("campus", name)))}
    {step === 2 && months.map(m => option(m.label, m.year, answers.month === m.value, () => update("month", m.value)))}
    {step === 4 && types.map(type => option(type, "", answers.rooms.includes(type), () => update("rooms", answers.rooms.includes(type) ? answers.rooms.filter(r => r !== type) : [...answers.rooms, type])))}
    {step === 5 && [["Virtual viewing", "A live video call with the landlord"], ["In person", "Visit once you are in Ontario"], ["Either is fine", "Show me both"]].map(([name, detail]) => option(name, detail, answers.viewing === name, () => update("viewing", name)))}
    </div>
    {step === 3 && <div className="start-budget"><output htmlFor="rent-budget">${answers.budget.toLocaleString("en-CA")}</output><p>per month</p><input id="rent-budget" aria-label="Maximum monthly rent in Canadian dollars" type="range" min="600" max="3000" step="50" value={answers.budget} onChange={e => update("budget", Number(e.target.value))}/><div className="start-range-labels"><span>$600</span><span>$3,000</span></div><p className="start-budget-note">{demoProperties.filter(p => p.monthly_rent <= answers.budget).length} of {demoProperties.length} sample homes are within this budget.</p></div>}
    </div>
    <div className="start-actions"><button className={`start-next ${step === 5 ? "finish" : ""}`} disabled={!valid} type="submit">{step === 5 ? "Show my map" : "Continue"}<ArrowRight size={16}/></button></div><p className="start-privacy">{storageError ? "Browser storage is unavailable. You can still continue to your map." : "Your answers stay in this browser. Nothing is sent to an account."}</p>
  </form></section></div>;
}
