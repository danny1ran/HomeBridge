import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowRight, CalendarDays, Globe, MapPin, Pause, Play, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { demoProperties, photos } from "../../shared/demo";
import type { Property } from "../../shared/types";
import { DemoBanner, PropertyImage } from "./components";
import { money } from "./lib";
import "./landing-v7.css";

const cities = [
  { name: "North York", campuses: ["York University", "Seneca Polytechnic"], photo: photos[4] },
  { name: "Toronto", campuses: ["University of Toronto", "Toronto Metropolitan University"], photo: photos[1] },
  { name: "Mississauga", campuses: ["University of Toronto Mississauga", "Sheridan College"], photo: photos[0] },
  { name: "Hamilton", campuses: ["McMaster University", "Mohawk College"], photo: photos[5] },
  { name: "Waterloo", campuses: ["University of Waterloo", "Wilfrid Laurier University"], photo: photos[3] },
];

const steps = [
  { title: "Tell us about your move", description: "Choose a city, set a budget, and narrow down the type of room you need." },
  { title: "See Ontario on a map", description: "Compare monthly prices by neighbourhood and see which homes are near your campus." },
  { title: "Open any home", description: "See the photos, amenities, and location before deciding whether to request a viewing." },
  { title: "Book a viewing in your time", description: "Choose a virtual or in-person viewing and check the time in your own time zone." },
];

function Walkthrough({ homes, demo }: { homes: Property[]; demo: boolean }) {
  const [step, setStep] = useState(0);
  const home = homes[0] ?? (demo ? demoProperties[0] : undefined);
  const homePath = home ? `/properties/${home.id}` : "/browse";

  return (
    <section id="how" className="v7-walkthrough" aria-labelledby="v7-how-title">
      <div className="v7-wrap v7-walkthrough-grid">
        <div>
          <p className="v7-label">How it works</p>
          <h2 id="v7-how-title">Four steps, from anywhere.</h2>
          <ol className="v7-steps">
            {steps.map((item, index) => (
              <li key={item.title}>
                <button type="button" onClick={() => setStep(index)} aria-expanded={step === index} aria-controls={`v7-step-${index}`}>
                  <span className="v7-step-number">{String(index + 1).padStart(2, "0")}</span>
                  <span>{item.title}</span>
                </button>
                <div id={`v7-step-${index}`} className="motion-collapse" data-open={step === index} aria-hidden={step !== index} inert={step !== index}>
                  <div className="motion-collapse-clip"><p>{item.description}</p></div>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <figure className="v7-phone-wrap">
          <div className="v7-phone">
            <div className="v7-phone-screen">
              <div className="v7-phone-brand">Rabbit<strong>Nest</strong></div>
              <div className="v7-phone-content" key={step}>
                {step === 0 && <>
                  <p className="v7-label">Find a home</p>
                  <h3>Where are you moving?</h3>
                  <div className="v7-phone-field"><MapPin size={16} /> Ontario</div>
                  <div className="v7-phone-field"><Search size={16} /> City, budget, and room type</div>
                  <Link className="v7-button v7-phone-action" to="/start">Start your search <ArrowRight size={15} /></Link>
                </>}
                {step === 1 && <>
                  <p className="v7-label">Explore the map</p>
                  <h3>Find a place near campus.</h3>
                  <div className="v7-map-mini" aria-hidden="true"><MapPin /><span>{home ? money(home.monthly_rent) : "Rentals"}</span></div>
                  <Link className="v7-button v7-phone-action" to="/map">Open the map <ArrowRight size={15} /></Link>
                </>}
                {step === 2 && <>
                  <p className="v7-label">Property details</p>
                  <h3>{home?.title ?? "Tour a student home."}</h3>
                  {home && <PropertyImage className="v7-phone-photo" src={home.property_images[0]?.image_url} alt={`${home.room_type} interior`} />}
                  {home && <p>{home.city} · {money(home.monthly_rent)} / month</p>}
                  <Link className="v7-button v7-phone-action" to={homePath}>View {home ? "listing" : "rentals"} <ArrowRight size={15} /></Link>
                </>}
                {step === 3 && <>
                  <p className="v7-label">Viewing times</p>
                  <h3>Meet the landlord before you move.</h3>
                  <div className="v7-phone-field"><CalendarDays size={16} /> Virtual or in person</div>
                  <div className="v7-phone-field"><Globe size={16} /> Times in your time zone</div>
                  <Link className="v7-button v7-phone-action" to={home ? `${homePath}#viewing-times` : homePath}>{home ? "Find a viewing time" : "Browse rentals"} <ArrowRight size={15} /></Link>
                </>}
              </div>
            </div>
          </div>
          <figcaption>RabbitNest walkthrough{demo ? " · Sample homes" : ""}</figcaption>
        </figure>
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
            <p>{demo ? "Explore sample rooms near your campus on an interactive map and try booking a viewing in your time zone." : "See rooms near your campus on an interactive map and book a viewing in your time zone."}</p>
            <div className="v7-hero-actions">
              <Link className="v7-button" to="/start">Find homes for me <ArrowRight size={17} /></Link>
              <Link className="v7-underlined" to="/map">Open the map</Link>
            </div>
          </div>
        </div>
        <a className="v7-hero-scroll" href="#how" aria-label="Scroll to how it works"><ArrowDown size={15} /> Scroll</a>
        <button className="v7-motion-toggle" type="button" aria-label={paused ? "Play homepage animation" : "Pause homepage animation"} onClick={() => setPaused(!paused)}>
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
      </section>

      <div className="v7-campus-band" aria-label="Campuses">
        <div className="v7-campus-track">
          {[false, true].map(copy => (
            <ul key={String(copy)} aria-hidden={copy || undefined}>
              {cities.flatMap(city => city.campuses).map(campus => <li key={campus}>{campus}</li>)}
            </ul>
          ))}
        </div>
      </div>
      <DemoBanner />
      <Walkthrough homes={homes} demo={demo} />

      <section className="v7-statement v7-wrap" aria-label="Why RabbitNest">
        <p>Finding a home should be one less unknown when you move to a new country. See the room and meet the landlord before you arrive.</p>
        <ul>
          <li><Globe size={19} /> Viewings in your time zone</li>
          <li><CalendarDays size={19} /> Virtual and in-person viewings</li>
          <li><MapPin size={19} /> Compare homes near your campus</li>
        </ul>
      </section>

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
        <p>Compare rentals near campus and find a viewing time that works for you.</p>
        <Link className="v7-button v7-end-button" to="/start">
          Explore student rentals
          <span className="v7-end-arrow" aria-hidden="true"><ArrowRight size={18} /></span>
        </Link>
      </section>
    </div>
  );
}
