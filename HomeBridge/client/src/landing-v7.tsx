import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowDown, ArrowRight, Pause, Play } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { photos } from "../../shared/demo";
import type { Property } from "../../shared/types";
import { DemoBanner, PropertyImage } from "./components";
import { money } from "./lib";
import { campusesIn, noPlanSentence } from "./uni/campuses";
import { readPlanContext, savePlanContext } from "./uni/plan-context";
import { LEVELS, UNIVERSITIES, isLevel, isUniId } from "./uni/universities";
import "./landing-v7.css";

// The campus names come from uni/campuses.ts, the one list the whole product reads,
// so the homepage can no longer advertise a campus the plan quiz does not know about.
const cities = [
  { name: "North York", photo: photos[4] },
  { name: "Toronto", photo: photos[1] },
  { name: "Mississauga", photo: photos[0] },
  { name: "Hamilton", photo: photos[5] },
  { name: "Waterloo", photo: photos[3] },
].map((city) => ({ ...city, campuses: campusesIn(city.name).map((campus) => campus.name) }));

const planParts = [
  { title: "The real residence cost", description: "Quoted from your university’s own fee page, with the date we checked it." },
  { title: "The way to class", description: "The station beside campus and the walk from it." },
  { title: "Your first-week steps", description: "Transit card, phone, bank. In order, one at a time." },
];

/** One quiet picker: the university first, then the level. */
function PlanPicker() {
  const navigate = useNavigate();
  const [uni, setUni] = useState("");
  const [level, setLevel] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isUniId(uni) || !isLevel(level)) return;
    const saved = readPlanContext();
    savePlanContext({ uniId: uni, level, month: saved.uniId === uni ? saved.month : null });
    navigate(`/start?uni=${uni}&level=${level}`);
  }
  return (
    <form className="v7-plan-picker" onSubmit={submit}>
      <label>
        <span className="v7-label">Where will you study?</span>
        <select value={uni} onChange={(event) => setUni(event.target.value)} required>
          <option value="" disabled>Choose your university</option>
          {UNIVERSITIES.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </label>
      {uni && (
        <label>
          <span className="v7-label">Your level</span>
          <select value={level} onChange={(event) => setLevel(event.target.value)} required>
            <option value="" disabled>Choose your level</option>
            {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
      )}
      <button className="v7-button" type="submit">Build my plan <ArrowRight size={17} /></button>
    </form>
  );
}

function WhatYouGet() {
  return (
    <section id="how" className="v7-walkthrough" aria-labelledby="v7-how-title">
      <div className="v7-wrap v7-walkthrough-grid">
        <div>
          <p className="v7-label">What you get</p>
          <h2 id="v7-how-title">One plan, made for your campus.</h2>
          <ol className="v7-steps v7-plan-parts">
            {planParts.map((item, index) => (
              <li key={item.title}>
                <h3>
                  <span className="v7-step-number">{String(index + 1).padStart(2, "0")}</span>
                  <span>{item.title}</span>
                </h3>
                <p>{item.description}</p>
              </li>
            ))}
          </ol>
        </div>
        <PropertyImage className="v7-plan-photo" src={photos[0]} alt="A sunlit living room with seating and plants" />
      </div>
    </section>
  );
}

export function LandingV7({ homes, demo, support }: {
  homes: Property[];
  demo: boolean;
  support?: ReactNode;
}) {
  const [paused, setPaused] = useState(false);
  return (
    <div className="v7-landing" data-paused={paused}>
      <section className="v7-hero" aria-labelledby="v7-hero-title">
        <div className="v7-hero-images" aria-hidden="true">
          {[photos[2], photos[0], photos[5]].map((photo, index) => <PropertyImage key={photo} src={photo} alt="" fetchPriority={index === 0 ? "high" : "low"} />)}
        </div>
        <div className="v7-wrap v7-hero-content">
          <p className="v7-label">Student homes · Ontario, Canada</p>
          <h1 id="v7-hero-title">Your room in Ontario, <em>before you land.</em></h1>
          <div className="v7-hero-row">
            <PlanPicker />
            {/* This link was "Open the map", and the word cost more than it
                looks. The page it opens holds every active listing as a
                filterable list beside the map, and the map pane itself can
                draw only the ones whose owner has placed a pin: measured on
                the served build, /map listed 151 homes and drew 2 markers,
                and /map?city=Hamilton listed 137 and drew 30. The page says
                so in its own words further down ("The other N have no pin from
                their owner yet, so they are in this list only."). So the only
                control above the fold that reaches a searchable list of every
                home was named for the one part of that page which cannot show
                most of them. A round reading this page concluded from the word
                alone that the front door pointed at a dead surface, and a
                student has less to go on than a round did. The destination is
                unchanged: nothing here re-points a link, and the map stays
                exactly where it was. Only the name of it changed, to the thing
                the page is for. */}
            <Link className="v7-underlined" to="/map">Search every home</Link>
            {/* The picker offers the campuses that have a plan and requires a
                choice. A student from one of the others used to get no answer
                here at all: five names, none of them hers, and nothing saying
                why. The sentence is the one the first question of the quiz
                shows, from uni/campuses.ts, so the two surfaces say one thing. */}
            <p>{noPlanSentence()}</p>
          </div>
        </div>
        <a className="v7-hero-scroll" href="#how" aria-label="Scroll to what you get"><ArrowDown size={15} /> Scroll</a>
        <button className="v7-motion-toggle" type="button" aria-label={paused ? "Play homepage animation" : "Pause homepage animation"} onClick={() => setPaused(!paused)}>
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
      </section>

      <div className="v7-campus-band" role="group" aria-label="Campuses">
        <div className="v7-campus-track">
          {[false, true].map(copy => (
            <ul key={String(copy)} aria-hidden={copy || undefined}>
              {cities.flatMap(city => city.campuses).map(campus => <li key={campus}>{campus}</li>)}
            </ul>
          ))}
        </div>
      </div>
      <DemoBanner />
      <WhatYouGet />

      <section className="v7-cities v7-wrap" aria-labelledby="v7-cities-title">
        <p className="v7-label">Where students are moving</p>
        <h2 id="v7-cities-title">Five cities. Ten campuses.</h2>
        <div className="v7-city-stack">
          {cities.map(city => {
            const rentals = homes.filter(home => home.city.trim().toLowerCase() === city.name.toLowerCase());
            const lowestRent = rentals.length ? Math.min(...rentals.map(home => home.monthly_rent)) : undefined;
            return (
              <Link className="v7-city-card" to={`/map?city=${encodeURIComponent(city.name)}`} key={city.name}>
                <PropertyImage src={city.photo} alt="" />
                <div className="v7-city-content">
                  <div>
                    <p className="v7-label">{city.campuses.join(" · ")}</p>
                    <h3>{city.name}</h3>
                    {lowestRent !== undefined && <p>{rentals.length} {demo ? "sample " : ""}{rentals.length === 1 ? "home" : "homes"} · From {money(lowestRent)} / month</p>}
                  </div>
                  <span className="v7-city-action">Explore {city.name} <ArrowRight size={16} /></span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {support}
      <section className="v7-end v7-wrap" aria-labelledby="v7-end-title">
        <h2 id="v7-end-title">Find your room.</h2>
        <p>Start with your campus. Three questions, then your plan.</p>
        <Link className="v7-button v7-end-button" to="/start">
          Build my plan
          <span className="v7-end-arrow" aria-hidden="true"><ArrowRight size={18} /></span>
        </Link>
      </section>
    </div>
  );
}
