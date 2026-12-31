// Write down what happened. The report channel, and the page that refuses to
// pretend it is one.
//
// THE PROBLEM THIS PAGE EXISTS FOR. RabbitNest sends a student, often newly
// arrived, alone to a private address to meet a person it has just told her it
// has not checked. Until this page, if something went wrong she had nothing:
// no form, no address, no flow, nowhere in the product to say it.
//
// THE PROBLEM THIS PAGE REFUSES TO CREATE. There is nobody to tell. No
// monitored mailbox, no moderation queue, no staff, no scheduler. A report
// channel that silently goes nowhere is worse than none at all, because it
// invites somebody in danger to rely on it. So every sentence that is bad news
// is ABOVE the box, not under it and not after sending, and none of it is
// softened:
//
//   nobody reads this, nothing is sent, the owner is not told, nothing happens
//   to the listing, there is no reply and no response time.
//
// WHAT IS HONESTLY ON OFFER, and it is not nothing. A note written at the
// time, with the time on it, that the author cannot have edited afterwards and
// that only she can read. The people who can act are outside this product and
// all three of them ask what happened and when. The /safety page links to
// them; this page does not try to replace them.
//
// NO ADDRESS IS INVENTED. There is no mailto: here, no "support@", no "we aim
// to respond", no "within 24 hours". A test asserts the first and the last.
//
// ART DIRECTION: PROPOSED NOTHING, REPLACED NOTHING. Every class here already
// exists and is the owner's: page, narrow left, eyebrow, subtitle, panel,
// form-stack, button, text-button, text-link, muted, notice-list, notice-item.
// styles.css is untouched by this file.
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import {
  api,
  configured,
  dateTime,
  Loading,
  message,
  Notice,
  useAuth,
  useLoad,
} from "./lib";
import { DashboardNav } from "./components";
import type { SafetyReport } from "../../shared/types";

/** The five the product can actually put somebody in front of, in the words a
    person would use. The values are 012's enumeration, in
    012_safety_reports.sql line 129; a sixth would have to be added to the
    CHECK constraint first.

    THE MIGRATION NUMBER WAS WRONG and said 011, corrected by RN-RESIDUES
    after checking rather than inheriting the claim: grep for
    'not_as_described' across supabase/migrations matches exactly one file and
    it is 012. 011 is the account log, which holds no free text and no kind of
    this sort at all.

    AND THE RESIDUE RN-BOTHROLES NAMED HERE IS NARROWER THAN IT SAID. It
    reported that all five are written from a visitor's viewpoint and an owner
    reaches this page, which is true of ONE of them: "The home was not the home
    in the listing" cannot be his complaint. "The person frightened or
    pressured me" and "Nobody came to the viewing" are both his complaints as
    written, a student who does not come to a viewing being a real one, "I was
    asked for money or a deposit" is first-person and role-neutral, and
    "Something else" is the catch-all. So an owner is not shut out of the box,
    which is what the word "widening" implied. Widening it anyway WOULD be a
    migration, which is 012's CHECK plus the shared type plus this list, and
    that claim holds; it is written up as a proposal for the owner in
    make-it-work/FOR-THE-OWNER.md rather than fixed here, because choosing a
    sixth category is a product decision and not a correction. */
const kinds: [SafetyReport["kind"], string][] = [
  ["not_as_described", "The home was not the home in the listing"],
  ["asked_for_money", "I was asked for money or a deposit"],
  ["frightened_or_pressured", "The person frightened or pressured me"],
  ["did_not_turn_up", "Nobody came to the viewing"],
  ["other", "Something else"],
];
const label = (kind: SafetyReport["kind"]) =>
  kinds.find(([value]) => value === kind)?.[1] ?? "Something else";

export function ReportPage() {
  const { profile } = useAuth();
  const [params] = useSearchParams();
  const booking = params.get("booking");
  const property = params.get("property");
  const { data, error, loading, reload } = useLoad(
    () =>
      configured
        ? api<SafetyReport[]>("/reports")
        : Promise.resolve([] as SafetyReport[]),
    [],
  );
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(""),
    [saved, setSaved] = useState(false);
  const zone = profile?.preferred_timezone || "America/Toronto";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFailed("");
    setSaved(false);
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await api("/reports", {
        method: "POST",
        body: JSON.stringify({
          kind: f.get("kind"),
          body: f.get("body"),
          booking_id: booking,
          property_id: property,
        }),
      });
      form.reset();
      // Said in the past tense and about the one thing that happened. Not
      // "thank you", not "we have received it", not "someone will be in
      // touch": nobody received it and nobody will be in touch.
      setSaved(true);
      reload();
    } catch (e) {
      setFailed(message(e));
    } finally {
      setBusy(false);
    }
  }
  const reports = data ?? [];
  return (
    <div className="page">
      <DashboardNav />
      <div className="narrow left desk-split">
        <div className="desk-split-head">
          <p className="eyebrow">WRITE IT DOWN</p>
          <h1>Something went wrong at a viewing.</h1>
          <p className="subtitle">
            Write down what happened while you remember it. RabbitNest keeps
            your note with the time you wrote it, and only you can read it.
          </p>
        </div>
        {/* THE HONEST BLOCK, before the box and not after it. Nothing here is
            hedged and nothing here is a promise. */}
        <section
          className="panel desk-split-aside"
          aria-labelledby="report-truth"
        >
          <h2 id="report-truth">What happens to this, and what does not</h2>
          <ul>
            <li>
              It is saved in RabbitNest&rsquo;s database with the date and time
              you wrote it.
            </li>
            <li>
              Only you can read it. Not the owner of the home, not the other
              person at the viewing, not anybody running RabbitNest.
            </li>
            <li>
              <strong id="report-nobody-reads">Nobody reads it.</strong> There
              is no mailbox being watched, no queue and no staff. Nothing is
              sent to anyone.{" "}
              <strong id="report-no-reply">You will not get a reply.</strong> Do
              not wait for one.
            </li>
            <li>
              Nothing happens to the home, to the viewing or to anyone&rsquo;s
              account. The listing stays up. The owner is not told that you
              wrote this.
            </li>
            <li>
              You cannot change it or take it back afterwards. Nobody can,
              including RabbitNest.
            </li>
            {/* Added by round Until 013 there was one box in this
                product and no way to mistake it for a message. There are now
                two, and a person in distress should not have to work out which
                one she is in: the difference is that one of them is read by
                the person she is writing about. It is in the list and not in a
                footnote, for the same reason everything else in this list is. */}
            <li>
              <strong>This is not a message to anybody.</strong> If you want to
              tell the other person something about the viewing itself, there
              are messages on the viewing, and they read those.
            </li>
          </ul>
          <h2>Then why write it</h2>
          <p>
            Because the people who can act are not here, and all of them will
            ask you what happened and when. A note you wrote on the day, that
            nobody has edited since, is worth more than remembering it in four
            months. You can open this page and read it back at any time, and
            copy it into an email or a form yourself.
          </p>
          <p>
            Those people are the police, your university housing office, and the
            Landlord and Tenant Board.{" "}
            <Link to="/safety">The rental safety guide</Link> has all three.{" "}
            <strong>If you are in danger now, call 911.</strong>
          </p>
          {/* THE THIRD HALF-ROLE BRANCH, found by enumerating the surfaces
              both roles reach rather than by reading this page. /report is
              <Protected> with no role, and the link to it is on every
              appointment card and in the thread page's own aside, neither of
              which is branched, so an owner arrives here from his own viewing.
              This sentence told him RabbitNest stops showing him "the owner's
              name and email", which is his own name, and named the one party
              whose details he is not shown. 019's my_appointments() withdraws
              the two sides under one gate, so for him the sentence is about
              the student. Branched on the role the page already reads for the
              time zone four lines up; the student's wording is unchanged, and
              the owner's is the appointments card's own noun for the same
              person. */}
          <p className="muted">
            Write the person&rsquo;s name and the address in the box yourself if
            you want to keep them. RabbitNest stops showing you{" "}
            {profile?.role === "landlord"
              ? "the student’s name and email"
              : "the owner’s name and email"}{" "}
            30 days after the viewing ends, and your note is not changed when
            that happens.{" "}
            <Link to="/privacy">What RabbitNest shows about you</Link>
          </p>
        </section>
        <div className="desk-split-main">
          <form className="form-stack panel" onSubmit={submit}>
            {/* an earlier change proved linear reading hears the
              honest block first, and the two pinned-order tests still pass,
              but a reader jumping by form control skips every word of it: the
              first control in this form is this one, and measured in Chrome
              its accessible name is "What happened" and its description was
              empty. A heading on the form would not have closed that, because
              a control jump does not stop at headings. A description does, and
              it points at the two settled sentences THEMSELVES rather than
              restating them, so there is not a second copy of "Nobody reads
              it" anywhere to drift from the first. No new words on this page. */}
            <label>
              What happened
              <select
                name="kind"
                defaultValue="frightened_or_pressured"
                aria-describedby="report-nobody-reads report-no-reply"
              >
                {kinds.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <label>
              In your own words
              <textarea
                name="body"
                rows={8}
                required
                maxLength={4000}
                placeholder="What happened, where, and when. Write the name and address if you want to keep them."
              />
              <small>
                Up to 4000 characters. Any language. Nothing here is translated
                or read by anything.
              </small>
            </label>
            {failed && <Notice error>{failed}</Notice>}
            {saved && (
              <Notice>
                Your note is saved, with the time you wrote it. It is below. It
                has not been sent anywhere and nobody has been told.
              </Notice>
            )}
            <button className="button" disabled={busy}>
              {busy ? "Saving…" : "Save this note"}
            </button>
            {booking && (
              <p className="muted">
                This note will be kept beside the viewing you came here from.{" "}
                <Link to="/bookings">
                  Your appointments <ArrowRight size={15} />
                </Link>
              </p>
            )}
          </form>
          <h2>Your notes</h2>
          {loading && !data ? (
            <Loading />
          ) : error ? (
            <Notice error>{error}</Notice>
          ) : reports.length ? (
            <ul className="notice-list">
              {reports.map((r) => (
                <li className="notice-item" key={r.id}>
                  <div>
                    <h2>{label(r.kind)}</h2>
                    <p>{r.body}</p>
                    <p className="muted">
                      Written {dateTime(r.created_at, zone)}. Read by nobody.
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              You have not written anything here. Nothing is stored about you on
              this page until you do.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
