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
    // point: see 012_pseudonymise.sql.
    case "account_pseudonymised":
      return "Your name and email address were replaced with placeholders.";
    case "contact_withdrawn":
      return event.reason === "cancelled"
        ? "Contact details stopped being shown, because the viewing was cancelled."
        : "Contact details stopped being shown, 30 days after the viewing ended.";
  }
}

export function RecordPage() {
  const { profile } = useAuth();
  const { data, error, loading } = useLoad(
    () => api<AccountEvent[]>("/account-events"),
    [],
  );
  const zone = profile?.preferred_timezone || "America/Toronto";
  const events = data ?? [];
  return (
    <div className="page">
      <DashboardNav />
      <div className="section-heading">
        <div>
          <p className="eyebrow">YOUR RECORD</p>
          <h1>What happened on your account.</h1>
          <p className="subtitle">
            Bookings, cancellations, completed viewings and the moments contact
            details stopped being shown. Only you can read this, and nobody,
            including you, can change or remove an entry. It holds no names and
            no email addresses.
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
                  <p className="muted">
                    {dateTime(event.occurred_at, zone)}
                    {". "}
                    {event.recorded
                      ? "Written down when it happened."
                      : "Worked out from the viewing time, because nothing runs at the moment a window closes."}
                  </p>
                  {event.booking_id && (
                    <div className="notice-item-actions">
                      <Link className="text-link" to="/bookings">
                        Open appointments
                      </Link>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty
          title="Nothing has happened yet."
          link="/map"
          label="Explore homes"
        >
          When you book a viewing, cancel one, or contact details stop being
          shown, it will be listed here.
        </Empty>
      )}
    </div>
  );
}
