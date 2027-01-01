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
  const landlord = profile?.role === "landlord";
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
          {/* This said "When a viewing is booked, cancelled,
              completed [...] it is recorded here" and the database is built
              never to record any of those for the person who did them:
              006_notifications.sql's add_notice() returns before the insert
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
          {/* THE SECOND HALF OF THE SAME QUESTION, and the comment at
              privacy-page.tsx:230 had already written the answer out four
              lines above the sentence that flattened it. The round before
              this one corrected WHOSE action arrives here and left WHICH
              events unbranched, and the four it names do not all reach
              either role. Read off 006 and 011 rather than guessed:
              book_viewing() addresses booking_confirmed to the landlord and
              to nobody else, so a student is never told that somebody
              booked; complete_booking() addresses booking_completed to the
              student and only the landlord may call it, so an owner is never
              told that a viewing was completed; notify_listing_retired()
              selects b.student_id and skips the owner who retired the home,
              and an owner is not due to visit anything. Only a cancellation
              reaches both, because cancel_booking() takes either party and
              addresses whichever of them did not click.

              So each role was promised two kinds of notice the database
              cannot address to it, in the subtitle and again in the empty
              state. Branched on the same `profile?.role === "landlord"` the
              dashboard, the record and the appointments page already use,
              which defaults to the student arm when the profile has not
              loaded. No new words: the owner's arm is book_viewing()'s own
              notice body, "A student booked a viewing of ...", and the
              student's arm is complete_booking()'s "The owner marked your
              viewing ... as completed" and the retirement notice's own
              title. */}
          <p className="subtitle">
            {landlord
              ? "When a student books a viewing at one of your listings, or cancels one, it is recorded here."
              : "When the owner cancels your viewing, marks one completed, or takes a home you are due to visit off the site, it is recorded here."}{" "}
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
                      the migration already settles.

                      FALSE ON BOTH HALVES AFTER A WITHDRAWAL, corrected by
                      RN-RESIDUES, and it is the mutual case a third time. The
                      sentence was "They can see your full name and email
                      address on their appointments page, as you can see
                      theirs." It is one claim about TWO people's visibility,
                      so each half breaks on a different person's withdrawal,
                      and neither half is weakened by the other being true:

                        * "They can see your full name and email address" is
                          about the READER's own profile. 013 replaces his name
                          and his address with placeholders and 001's update
                          grant is column-scoped to (full_name,
                          preferred_timezone), so the address cannot be typed
                          back. After he withdraws she sees the placeholders,
                          and the thread page resolves sender names at read
                          time out of profiles, so that is what she sees there
                          too.
                        * "as you can see theirs" is about HERS. 013 does not
                          stop the second party running it either, which is the
                          same fact RN-WHOACTED keyed the appointment card on.

                      WHY stillSeesYou(profile) DOES NOT SERVE HERE, asked
                      because the helper was built for this exact shape one
                      round ago. It answers the first half and cannot answer
                      the second: it is keyed on profile.withdrawn_at, and the
                      only thing this page holds about the other party is the
                      Notice row, which carries id, kind, title, body,
                      booking_id, property_id, actor_id, read_at and
                      created_at, and no profile of anybody. There is no field
                      here to key her half on, and adding one would be a new
                      request. Its words do not fit either: it is a trailing
                      clause of a row that is already about the other person's
                      withdrawal ("and they still see your name and email
                      address."), while this is the whole disclosure and
                      carries "on their appointments page". And moving it would
                      redden section 16 of promises-guarded.test.ts, which
                      slices account-pages.tsx from stillSeesYou to
                      contactRows and asserts both arms live in that slice, for
                      a reason that has nothing to do with this page.

                      So the CONDITION is shared and the sentence is not. The
                      first half is branched on profile?.withdrawn_at, the same
                      field, the same meaning and the same absence behaviour
                      the helper and the withdrawal panel already read: on a
                      server that has not run 012 the field is absent, the
                      condition is false, and the reader is told what he was
                      told before. The second half stops being asserted at all
                      and points at the appointments card, which is the one
                      surface holding her withdrawn_at and which already says
                      which of the two she is showing him. */}
                  {n.kind === "booking_confirmed" && (
                    <p>
                      {profile?.withdrawn_at
                        ? "They see the placeholders that stand in place of your full name and email address, because you took yours off RabbitNest."
                        : "They can see your full name and email address on their appointments page."}{" "}
                      What you can see of theirs is on your own appointments
                      page. RabbitNest shows a name and an email address until
                      30 days after the viewing ends, and stops sooner if either
                      of you cancels.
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
          {landlord
            ? "You will be told here when a student books a viewing at one of your listings, or cancels one."
            : "You will be told here when the owner cancels your viewing, marks one completed, or takes a home you are due to visit off the site."}{" "}
          What you do yourself is in your record, not here.
        </Empty>
      )}
    </div>
  );
}
