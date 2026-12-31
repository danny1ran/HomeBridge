// Your record: the audit trail, read by the one person it concerns.
//
// The wording here is the only place in the product that has to turn a row
// with no names in it into a sentence a person can read. Each line is built
// from three enumerated values and a timestamp, which is all the log holds:
// what kind of event, whether you caused it or the other person did or the
// product did, and when.
//
// Two things this page is careful about.
//
//   It never fills the blank. A row says a withdrawal happened; it does not
//   say whose details, because the log does not know and the whole point of
//   not knowing is that writing it down would have undone the withdrawal.
//
//   It distinguishes a recorded event from a derived one, in the reader's own
//   words rather than with a flag. A booking is written down when it happens.
//   A withdrawal by the clock is not: nothing runs at that instant, so the
//   product works it out from the viewing time. The reader is told which kind
//   they are looking at, because a record that quietly mixes the two is
//   claiming more than it has.
//
// No new CSS: this uses the notice list's own classes, which already exist.
//
// ROUND FOURTEEN LINKS TO ONE PLACE. Measured at
// 375px against the real local stack, on a record of thirteen rows: every row
// carrying a booking rendered its own "Open appointments" link, thirteen of
// them, every one with the identical href="/bookings" and the identical
// accessible name, and DashboardNav at the top of this same page already
// carries "Appointments" to the same route. They were never per-row links: the
// log holds a booking id and the link never used it. So the fourteenth copy is
// the one that was already there and the thirteen are gone; nothing is added,
// and the destination a reader needs is still one tap away at the top of the
// page. 234px of a 3365px page, and in a screen reader's links list thirteen
// indistinguishable entries.
import { Link } from "react-router-dom";
import {
  CalendarPlus,
  CalendarX2,
  CalendarCheck,
  House,
  EyeOff,
  UserMinus,
} from "lucide-react";
import { dateTime, Loading, Notice, useAuth, useLoad, api } from "./lib";
import { DashboardNav, Empty } from "./components";
import type { AccountEvent } from "../../shared/types";

const icons = {
  booking_created: CalendarPlus,
  booking_cancelled: CalendarX2,
  booking_completed: CalendarCheck,
  contact_withdrawn: EyeOff,
  listing_retired: House,
  account_pseudonymised: UserMinus,
};

/** Who caused it, without saying who they are. The log holds no second name. */
const cause: Record<AccountEvent["actor_role"], string> = {
  subject: "You did this.",
  counterparty: "The other person did this.",
  rabbitnest: "RabbitNest did this on its own.",
};

function line(event: AccountEvent) {
  switch (event.kind) {
    case "booking_created":
      return "A viewing was booked.";
    case "booking_cancelled":
      return "A viewing was cancelled.";
    case "booking_completed":
      return "A viewing was marked completed.";
    case "listing_retired":
      return "A home came off RabbitNest.";
    // The only entry here that is not about a booking, and the only one about
    // something that was genuinely overwritten rather than stopped being
    // shown. Said in that word, because the rest of this page is careful to
    // say the opposite about contact details and the difference is the whole
    // point: see 013_pseudonymise.sql.
    case "account_pseudonymised":
      return "Your name and email address were replaced with placeholders.";
    case "contact_withdrawn":
      return event.reason === "cancelled"
        ? "Contact details stopped being shown, because the viewing was cancelled."
        : "Contact details stopped being shown, 30 days after the viewing ended.";
  }
}

/* THE SAME HALF-ROLE BRANCH THE APPOINTMENTS PAGE ALREADY FIXED, on
    another page DashboardNav shows to both roles. THIS COMMENT SAID
    "the one other page" AND THAT WAS WRONG, corrected by RN-BOTHROLES
    after enumerating them: the strip carries Overview, Appointments,
    Notifications, Your record and Profile settings on both branches,
    and the route table has seven <Protected> pages with no role prop.
    /record was one of five in the strip, not the second of two, and
    believing otherwise is why two of the others were still carrying
    the same fault. /record is
    <Protected> with no role and the strip carries "Your record" on
    both branches, so an owner reaches this state, and until now all
    three parts of it were written for a student: "Explore homes" to
    /map, and a sentence beginning "When you book a viewing", which
    book_viewing() in 011 refuses him outright with "Student account
    required", errcode 42501. account-pages.tsx says this in its own
    words about its own Empty: half a role branch is how a slice
    leaves a contradiction behind.

    The owner's sentence names what actually fills HIS record, read off
    011 part D rather than guessed: a booking at one of his listings is
    logged to him as 'counterparty' by book_viewing(), a cancellation
    by either party reaches both rows, complete_booking() logs him as
    'subject', and the properties trigger logs listing_retired. The
    events are the same four the intro above already lists; what
    changes is whose hand is on them. The link and the label are not
    new words either: they are the pair this same Empty already shows
    an owner on the dashboard and on the appointments page.

    AND BOTH ARMS WERE SHORT, corrected by RN-RESIDUES, which is the residue
    RN-BOTHROLES named after correcting the intro two paragraphs down and
    which is a different sentence from it. Counted against the six kinds
    AccountEvent carries and against line() above, rather than against either
    report: THE OWNER'S ARM NAMED FOUR (a booking at his listing, a
    cancellation, a completion, contact details stopping) and THE STUDENT'S
    NAMED THREE (her booking, her cancellation, contact details stopping).
    The brief says three each; it is four and three. What each was missing,
    read off 011 part D and 013 part B:

      * listing_retired reaches BOTH. The properties trigger logs it to
        new.landlord_id on every retirement and to b.student_id for every
        live future booking at it.
      * account_pseudonymised reaches both, because 013 logs it to whoever
        ran it and either role may run it.
      * booking_completed was missing from HER arm only. complete_booking()
        logs the landlord as 'subject' and the student as 'counterparty', so
        it is in her record too, and the owner's arm already said it.

    A correction of two sentences that enumerate, in line()'s own words for
    the same kinds and in the grammar the intro already uses. The link and the
    labels are untouched. This page has now been changed in three consecutive
    rounds, so both arms were read off the file as it stands rather than off
    what any report says they say. */
export function RecordPage() {
  const { profile } = useAuth();
  const { data, error, loading } = useLoad(
    () => api<AccountEvent[]>("/account-events"),
    [],
  );
  const landlord = profile?.role === "landlord";
  const zone = profile?.preferred_timezone || "America/Toronto";
  const events = data ?? [];
  return (
    <div className="page">
      <DashboardNav />
      <div className="section-heading record-heading">
        <div>
          <p className="eyebrow">YOUR RECORD</p>
          <h1>What happened on your account.</h1>
          {/* THE LIST WAS SHORT BY TWO, not by one. RN-WHOACTED found that
              this sentence does not name listing_retired and left it as a
              residue; counted against the six kinds AccountEvent actually
              carries and against line() below, it also does not name
              account_pseudonymised, which is the one entry this page calls
              the strongest word it uses. Both reach both roles: 011's
              properties trigger logs the retirement to the owner and to every
              student with a live booking at it, and 013 part B logs the
              withdrawal to the person who ran it.

              This is a correction of a sentence and not a new one. The two
              items are line()'s own words for the same two kinds, "A home came
              off RabbitNest." and "Your name and email address were replaced
              with placeholders.", turned into the list's grammar; nothing is
              said here that the rows below do not already say. */}
          <p className="subtitle">
            Bookings, cancellations, completed viewings, homes coming off
            RabbitNest, the moments contact details stopped being shown, and the
            day a name and email address were replaced with placeholders. Only
            you can read this, and nobody, including you, can change or remove
            an entry. It holds no names and no email addresses.
          </p>
          {/* The link used to sit at the end of the sentence above, with one
              space before it, so it read as a continuation of "It holds no
              names and no email addresses" rather than as somewhere to go. Its
              own line now. The one class it needs exists because
              `.section-heading p:not(.eyebrow)` sets margin-bottom: 0 and the
              reset sets margin-top: 0, so measured, the link's box began at the
              exact pixel the paragraph's ended: 427.47 to 427.47. The rule is a
              single margin, and 13px is the value the owner already uses under
              .section-heading .eyebrow. */}
          {/* The sentence that was on twelve of thirteen rows. It is true of
              every entry the log records, which is why it was on all of them,
              and that is exactly why it belongs here and not there. An entry
              that was NOT written down when it happened still says so on its
              own line, which is the only distinction this page has ever had to
              make. */}
          <p className="subtitle">
            Each entry is written down when it happens, unless the entry itself
            says otherwise.
          </p>
          <p className="record-intro-link">
            <Link className="text-link" to="/privacy">
              What RabbitNest shows about you
            </Link>
          </p>
        </div>
      </div>
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <Notice error>{error}</Notice>
      ) : events.length ? (
        <ul className="notice-list">
          {events.map((event) => {
            const Icon = icons[event.kind] || CalendarPlus;
            return (
              <li
                key={`${event.kind}-${event.reason ?? ""}-${event.booking_id ?? event.property_id}-${event.occurred_at}`}
                className="notice-item"
              >
                <span className="notice-item-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <div>
                  <h2>{line(event)}</h2>
                  <p>{cause[event.actor_role]}</p>
                  {/* THE DEFAULT IS SAID ONCE, ABOVE. Measured at 375px on 28
                      December 2026 against the real local stack, on a record
                      of thirteen rows: "Written down when it happened." was
                      printed TWELVE times, once per recorded row, and cost
                      266px of a 3365px page. It is a property of the log and
                      not of the row, so it now sits in the intro, where the
                      reader meets the list.

                      The distinction this page exists to make is not softened
                      by that, it is louder: the derived row's sentence is now
                      the only sentence of its kind on the page instead of one
                      of thirteen, and a reader who skims still learns which
                      kind they are looking at. No disclosure left the page;
                      one sentence stopped being repeated. */}
                  <p className="muted">
                    {dateTime(event.occurred_at, zone)}
                    {event.recorded
                      ? "."
                      : ". Worked out from the viewing time, because nothing runs at the moment a window closes."}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty
          title="Nothing has happened yet."
          link={landlord ? "/listings" : "/map"}
          label={landlord ? "Manage listings" : "Explore homes"}
        >
          {landlord
            ? "When a student books a viewing at one of your listings, when one is cancelled or completed, when a home of yours comes off RabbitNest, when contact details stop being shown, or the day you replace your name and email address with placeholders, it will be listed here."
            : "When you book a viewing, cancel one, when the owner marks one completed, when a home you are due to visit comes off RabbitNest, when contact details stop being shown, or the day you replace your name and email address with placeholders, it will be listed here."}
        </Empty>
      )}
    </div>
  );
}
