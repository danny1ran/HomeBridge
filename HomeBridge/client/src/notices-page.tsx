import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell,
  CalendarX2,
  CalendarCheck,
  CalendarPlus,
  House,
} from "lucide-react";
import { dateTime, Loading, message, Notice, useAuth } from "./lib";
import { DashboardNav, Empty } from "./components";
import { useNotices } from "./notifications";
import type { Notice as NoticeRow } from "../../shared/types";

const icons = {
  booking_confirmed: CalendarPlus,
  booking_cancelled: CalendarX2,
  booking_completed: CalendarCheck,
  listing_retired: House,
};

export function NoticesPage() {
  const { profile } = useAuth();
  const { notices, error, loading, markRead, markAllRead } = useNotices();
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const zone = profile?.preferred_timezone || "America/Toronto";
  async function run(id: string, action: () => Promise<void>) {
    setBusy(id);
    setActionError("");
    try {
      await action();
    } catch (e) {
      setActionError(message(e));
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="page">
      <DashboardNav />
      <div className="section-heading notice-feed-heading">
        <div>
          <p className="eyebrow">WHAT CHANGED</p>
          <h1>Notifications.</h1>
          {/* RN-DISCLOSE. This said "When a viewing is booked, cancelled,
              completed [...] it is recorded here" and the database is built
              never to record any of those for the person who did them:
              005_notifications.sql's add_notice() returns before the insert
              when the recipient is the actor, which is deliberate and good and
              is staying. Measured rather than inferred: a probe had a student
              book a viewing and counted the rows afterwards. Notices addressed
              to her, 0. Notices addressed to the owner, 1. Rows in her own
              record, 1. So the page promised her a feed of her own actions and
              the walk before this round found it saying "Nothing to report."
              four minutes after a booking, correctly.

              The page is what changes, not the rule. Both sentences now say
              whose actions arrive here, and both now name the same events, so
              the four-then-three mismatch between this sentence and the empty
              state goes with it. "your record" is the name /record already
              carries in main.tsx and in the sidebar. */}
          <p className="subtitle">
            When the other person books, cancels or completes a viewing, or a
            home you are due to visit comes off the site, it is recorded here.
            What you do yourself is in your record, not here.
          </p>
        </div>
        {notices.unread > 0 && (
          <button
            className="button secondary"
            disabled={busy !== ""}
            onClick={() => run("all", markAllRead)}
          >
            Mark all read
          </button>
        )}
      </div>
      {actionError && <Notice error>{actionError}</Notice>}
      {loading && !notices.items.length ? (
        <Loading />
      ) : error ? (
        <Notice error>{error}</Notice>
      ) : notices.items.length ? (
        <ul className="notice-list notice-feed">
          {notices.items.map((n: NoticeRow) => {
            const Icon = icons[n.kind] || Bell;
            return (
              <li
                key={n.id}
                className={n.read_at ? "notice-item" : "notice-item unread"}
              >
                <span className="notice-item-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <div>
                  <h2>
                    {n.title}
                    {!n.read_at && <span className="tag">New</span>}
                  </h2>
                  <p>{n.body}</p>
                  {/* The owner's half of the same disclosure, and the only
                      moment the product has with him: he presses nothing when
                      a viewing is booked, so there is no step of his to put it
                      in. 005's body already tells him he is being shown her
                      name and email; it has never told him she is being shown
                      his. This is the sentence that says so, at the event
                      rather than on a page he has to go and find.

                      Written here and not in the notification row, because the
                      row is 005's text in the database and rewriting it would
                      mean a migration, and because it is the same for every
                      booking and so is not news that belongs in a record. No
                      role test: book_viewing() addresses this kind to the
                      landlord and to nobody else, and a test asserts that, so
                      a role test here would be a second opinion about a fact
                      the migration already settles. */}
                  {n.kind === "booking_confirmed" && (
                    <p>
                      They can see your full name and email address on their
                      appointments page, as you can see theirs. RabbitNest shows
                      both until 30 days after the viewing ends, and stops
                      sooner if either of you cancels.
                    </p>
                  )}
                  <p className="muted">{dateTime(n.created_at, zone)}</p>
                  <div className="notice-item-actions">
                    {n.booking_id && (
                      <Link className="text-link" to="/bookings">
                        Open appointments
                      </Link>
                    )}
                    {!n.read_at && (
                      <button
                        className="text-button"
                        disabled={busy !== ""}
                        onClick={() => run(n.id, () => markRead(n.id))}
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty
          title="Nothing to report."
          link="/bookings"
          label="Your appointments"
        >
          You will be told here when the other person books, cancels or
          completes a viewing, or a home you are due to visit comes off the
          site. What you do yourself is in your record, not here.
        </Empty>
      )}
    </div>
  );
}
