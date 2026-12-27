// /u/:uni/scam-check (and /scam-check without a campus): paste a listing or a
// landlord's message, see the usual warning signs it contains. The rules run in
// this browser (rules.ts); nothing is sent or stored. It is guidance, never a
// verdict: no result says a listing or a landlord is safe or real.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { MAP_CITY, PlanBand, Source } from "../../plan-shared";
import { readPlanContext } from "../../uni/plan-context";
import { uniById } from "../../uni/universities";
import { SOURCES_CHECKED, checkListing, type ScamResult } from "./rules";
import "../../landing-v7.css";
import "../../plan-page.css";

/** A made-up message for trying the check. Not from a real listing. */
const SAMPLE_MESSAGE =
  "Hi! The room is still free. I am out of the country for work, so I will courier the keys. Send the deposit by Western Union today to hold it.";

/** /scam-check: the saved plan's campus when there is one, else the check without a campus. */
export function ScamCheckRedirect() {
  const saved = useMemo(() => readPlanContext(), []);
  return saved.uniId ? (
    <Navigate to={`/u/${saved.uniId}/scam-check`} replace />
  ) : (
    <ScamCheckPage />
  );
}

export function ScamCheckPage() {
  const { uni: uniParam } = useParams();
  const uni = uniById(uniParam);
  const [text, setText] = useState("");
  const [result, setResult] = useState<ScamResult | null>(null);
  const results = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = `Scam check${uni ? ` · ${uni.short}` : ""} · RabbitNest`;
  }, [uni]);

  if (uniParam && !uni) return <Navigate to="/scam-check" replace />;

  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim()) {
      document.getElementById("v7-scam-text")?.focus();
      return;
    }
    setResult(checkListing({ text, city: uni ? MAP_CITY[uni.id] : undefined }));
    requestAnimationFrame(() =>
      results.current?.focus({ preventScroll: false }),
    );
  }

  const n = result?.hits.length ?? 0;
  const unread = result && !n && result.readability === "unread";

  return (
    <div className="v7-landing v7-plan">
      <PlanBand
        uni={uni}
        page="Scam check"
        title="Before you pay,"
        accent="paste it here."
        card
      >
        We look for the usual warning signs. It runs in this browser; nothing is
        sent or saved.
      </PlanBand>

      <div className="v7-wrap v7-plan-card-wrap">
        <section className="v7-plan-card" aria-label="The scam check">
          <form className="v7-plan-form" onSubmit={check}>
            <label htmlFor="v7-scam-text">
              Paste the listing or the message
            </label>
            <textarea
              id="v7-scam-text"
              rows={6}
              maxLength={20000}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setResult(null);
              }}
            />
            <div className="v7-plan-form-row">
              <button type="submit" className="v7-button v7-plan-button">
                Check it
              </button>
              <button
                type="button"
                className="v7-plan-text-button"
                onClick={() => {
                  setText(SAMPLE_MESSAGE);
                  setResult(null);
                }}
              >
                Try a made-up message
              </button>
            </div>
          </form>

          <div
            ref={results}
            tabIndex={-1}
            className="v7-plan-result"
            aria-live="polite"
          >
            {result && (
              <>
                <h3>
                  {unread
                    ? "We could not read most of this."
                    : n
                      ? `${n} warning sign${n === 1 ? "" : "s"} found.`
                      : "We found none of the usual warning signs."}
                </h3>
                {n > 0 && (
                  <ul className="v7-plan-tasks v7-plan-signs">
                    {result.hits.map((hit, index) => (
                      <li key={hit.id}>
                        <span aria-hidden="true" className="v7-step-number">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <div>
                          <p className="v7-plan-sign">{hit.label}</p>
                          <details>
                            <summary>
                              More
                              <span className="v7-plan-sr">
                                {" "}
                                about: {hit.label}
                              </span>
                            </summary>
                            <p>
                              {hit.why} {hit.next}
                            </p>
                            <p>
                              <Source
                                url={hit.source.url}
                                date={SOURCES_CHECKED}
                              />
                            </p>
                          </details>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="v7-plan-progress">
                  {unread
                    ? "The check reads English and some Vietnamese. Nothing matched, which tells you nothing about this message. "
                    : !n
                      ? "That does not mean it is safe. "
                      : ""}
                  See it in person or by live video before you pay anything.
                </p>
              </>
            )}
          </div>
          <p className="v7-plan-quiet">
            RabbitNest does not check landlords or listings.{" "}
            <Link to="/safety">Read the rental safety guide</Link>
          </p>
        </section>
      </div>
    </div>
  );
}
