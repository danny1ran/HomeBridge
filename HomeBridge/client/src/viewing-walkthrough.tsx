import { useState } from "react";
import { ArrowRight, Check, RotateCcw } from "lucide-react";

// A fictional winter day at 10:00 AM, 2:00 PM and 4:30 PM in Toronto.
const sampleSlots = [
  "2027-01-15T15:00:00Z",
  "2027-01-15T19:00:00Z",
  "2027-01-15T21:30:00Z",
];

/** Demonstrates the workflow without calling the booking API or storing data. */
export function ViewingWalkthrough({
  title,
  viewing,
  timezone,
}: {
  title: string;
  viewing: string;
  timezone: string;
}) {
  const [time, setTime] = useState("");
  const [step, setStep] = useState(0);
  const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, month: "short", day: "numeric" });
  const torontoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", month: "short", day: "numeric" });
  const baseDay = torontoDay.format(new Date(sampleSlots[0]));
  const hours = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  function formatSlot(instant: string) {
    const date = new Date(instant);
    const day = localDay.format(date);
    return `${hours.format(date).toUpperCase()}${day === baseDay ? "" : ` (${day})`}`;
  }
  return (
    <section className="viewing-demo" aria-labelledby="viewing-demo-title">
      <h4 id="viewing-demo-title">Try the viewing journey</h4>
      <ol className="viewing-demo-steps" aria-label="Walkthrough progress">
        {["Choose", "Review", "Landlord"].map((label, index) => (
          <li
            key={label}
            aria-current={step === index ? "step" : undefined}
            className={step >= index ? "reached" : ""}
          >
            <span>{index + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <div className="viewing-demo-stage" aria-live="polite"><div className="motion-content" key={step}>
        {step === 0 ? (
          <>
            <h5>1. Choose an example time</h5>
            <p>Example day in Toronto: {baseDay} · times shown in {timezone}</p>
            <div className="slots">
              {sampleSlots.map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={time === value}
                  className={time === value ? "selected" : ""}
                  onClick={() => setTime(value)}
                >
                  {formatSlot(value)}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="button full"
              disabled={!time}
              onClick={() => setStep(1)}
            >
              Preview confirmation <ArrowRight size={15} />
            </button>
          </>
        ) : step === 1 ? (
          <>
            <h5>2. Review your example selection</h5>
            <dl>
              <div>
                <dt>Home</dt>
                <dd>{title}</dd>
              </div>
              <div>
                <dt>Viewing</dt>
                <dd>{viewing === "virtual" ? "Virtual" : "In person"}</dd>
              </div>
              <div>
                <dt>Example time</dt>
                <dd>
                  {formatSlot(time)} · {timezone}
                </dd>
              </div>
            </dl>
            <p>
              In the connected app, confirming an available time creates the
              appointment for both participants.
            </p>
            <button
              type="button"
              className="button full"
              onClick={() => setStep(2)}
            >
              Preview landlord view <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setStep(0)}
            >
              Change example time
            </button>
          </>
        ) : (
          <>
            <h5>3. What the landlord would see</h5>
            <div className="viewing-demo-receipt">
              <Check size={19} />
              <div>
                <strong>Example appointment card</strong>
                <span>{title}</span>
                <span>
                  {viewing === "virtual" ? "Virtual" : "In person"} · {formatSlot(time)}
                </span>
                <small>Preview only — not saved or confirmed</small>
              </div>
            </div>
            <p>
              The connected landlord dashboard shows upcoming appointments.
              After a viewing ends, the landlord can mark it completed; students
              can cancel upcoming viewings.
            </p>
            <button
              type="button"
              className="button secondary full"
              onClick={() => {
                setTime("");
                setStep(0);
              }}
            >
              <RotateCcw size={15} />
              Restart walkthrough
            </button>
          </>
        )}
      </div></div>
    </section>
  );
}
