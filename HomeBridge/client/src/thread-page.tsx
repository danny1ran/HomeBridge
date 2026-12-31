// The two people a booking puts together, talking about it.
//
// THE ABSENCE THIS CLOSES. A student and a stranger agree to meet at a private
// address at a fixed hour and, until this page, neither could tell the other
// anything: not that she is ten minutes late, not that the door is round the
// back, not that he has to move it by an hour. Her only lever was Cancel
// viewing, which destroys the booking and withdraws both identities in order
// to say "something came up".
//
// WHAT IS NOT ON THIS PAGE, and why each absence is said out loud rather than
// discovered:
//
//   NO FILTER. The body is free text and the product does not read, check,
//   translate or scan it. A filter that half works is worse than none,
//   because it teaches a person that the box is watched and then misses the
//   message that mattered. So the page says what the product does and does
//   not do with the text, ABOVE the box, before anybody types, exactly as
//   report-page.tsx does.
//
//   NO MAILBOX. Nothing is emailed. The other person sees a notice in
//   RabbitNest and nothing leaves the product.
//
//   NO EDIT, NO DELETE, FOR EITHER PARTY. 013 grants neither, to anybody, so
//   neither person can change the other's words or their own. Said before the
//   box, because it is a cost.
//
//   NO FOREVER. The thread lives and dies with the viewing's contact details:
//   the same clause, from the same function, 30 days after the slot ends and
//   at once on cancellation. 013 part B.
//
// NOT IN DashboardNav. The strip already overflows its box at 375px with seven
// items, measured at 619px of links inside 331px, and an eighth would make a
// defect a previous round half-closed worse. This is reached from the
// appointment card, which is where a person is when they need it.
//
// ART DIRECTION: PROPOSED NOTHING, REPLACED NOTHING. Every class here already
// exists and is the owner's: page, narrow left, eyebrow, subtitle, panel,
// form-stack, button, text-link, muted, notice-list, notice-item, tag.
// styles.css is untouched by this file.
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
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
import type { Appointment, BookingThread } from "../../shared/types";

export function ThreadPage() {
  const { profile } = useAuth();
  const { id = "" } = useParams();
  const zone = profile?.preferred_timezone || "America/Toronto";
  const { data, error, loading, reload } = useLoad(
    async () =>
      configured
        ? {
            thread: await api<BookingThread>(`/bookings/${id}/messages`),
            // The viewing itself, so the page can say which one this is about
            // without storing a second copy of the title. my_appointments()
            // already answers both parties and nothing else here needs it.
            appointments: await api<Appointment[]>("/bookings"),
          }
        : { thread: { open: false, messages: [], swept: 0 }, appointments: [] },
    [id],
  );
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(""),
    [draft, setDraft] = useState("");
  const thread = data?.thread;
  const viewing = data?.appointments.find((a) => a.id === id);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft.trim()) return;
    setBusy(true);
    setFailed("");
    try {
      await api(`/bookings/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: draft }),
      });
      setDraft("");
      reload();
    } catch (e) {
      setFailed(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <DashboardNav />
      <div className="narrow left desk-split">
        <div className="desk-split-head">
          <p className="eyebrow">ABOUT ONE VIEWING</p>
          <h1>Messages</h1>
          <p className="subtitle">
            {viewing
              ? `${viewing.title}, ${dateTime(viewing.start_time, zone)}.`
              : "A conversation between the two people this viewing is between."}
          </p>
          <Link className="text-link" to="/bookings">
            Back to your appointments <ArrowRight size={15} />
          </Link>
        </div>
        {/* THE HONEST BLOCK, before the box and not after it. Nothing here is
            hedged and nothing here is a promise. */}
        <section
          className="panel desk-split-aside"
          aria-labelledby="thread-truth"
        >
          <h2 id="thread-truth">What this is, and what it is not</h2>
          <ul>
            <li>
              Only the two people this viewing is between can read it. Nobody
              else, including anybody running RabbitNest.
            </li>
            <li>
              <strong id="thread-no-filter">
                RabbitNest does not read, check or filter what you write.
              </strong>{" "}
              Whatever you type, including a phone number, an address or
              somebody&rsquo;s name, is stored the way you typed it and shown to
              the other person. Nothing is translated and nothing is scanned.
            </li>
            <li>
              Nothing is emailed. The other person sees a notice in RabbitNest
              saying a message exists.{" "}
              <strong>The notice does not contain the message.</strong>
            </li>
            {/* an earlier change: three words, "on its own". This bullet said
                "Nobody can, including RabbitNest" and the bullet eleven lines
                below says cancelling removes every message, and both cannot be
                read in order without one of them being wrong. Which is wrong
                was settled against the database, not argued: booking_messages
                grants SELECT and INSERT to authenticated and nothing else, with
                a SELECT policy and an INSERT policy and no others, so no single
                message can be edited or retracted by anybody, and THAT bullet
                is accurate. What was not accurate was its reach. A probe had
                the student cancel a thread holding one message from each of
                them and counted zero rows afterwards: a cancelling party does
                take back the other person's words, all of them at once. The
                bullet below was already true and is untouched. */}
            <li>
              <strong>
                Neither of you can edit or take back a message on its own.
              </strong>{" "}
              Not your own, and not the other person&rsquo;s. Nobody can,
              including RabbitNest.
            </li>
            {/* CORRECTED BY RN-TWELVE, 30 December 2026, with the privacy
                page's copy of the same claim. This bullet said "Then they are
                removed", flatly. 014_booking_messages.sql's own head says the
                promise is weaker and asks for it to be stated: nothing in the
                product runs at the 30 day mark, and the removal is
                sweep_my_closed_threads(), whose only caller in the product is
                booking_thread(). So the rows stop being readable on the
                instant and go when one of the two people next opens a
                conversation; a thread neither of them returns to stays in the
                table. Cancellation is the half that was already exact, and it
                is kept apart from the other half here so that the difference
                is readable. */}
            <li>
              These messages are kept while the viewing stands and for 30 days
              after it ends.{" "}
              <strong>
                After that neither of you can read them any more, and they are
                removed the next time either of you opens a conversation.
              </strong>{" "}
              If the viewing is cancelled they are removed straight away, by
              whichever of you cancels. Nothing in RabbitNest runs at the 30 day
              mark itself, so a conversation neither of you comes back to stays
              in the database after that, where nobody using this site can read
              it, until one of you does.
            </li>
          </ul>
          <p className="muted">
            That is the same 30 days after which RabbitNest stops showing each
            of you the other&rsquo;s name and email. Copy anything you need to
            keep somewhere of your own before then.
          </p>
          <p className="muted">
            This is not a way to report anybody, and nobody at RabbitNest is
            reading it.
          </p>
          {/* FOUND BY MEASURING THIS PAGE, AND IT WAS MY OWN DEFECT. Both of
              these started as inline links inside the two <p className="muted">
              above. Measured at 375px against the real local stack: the link
              computed rgb(82,93,115) 16px weight 400 text-decoration none, and
              so did the paragraph around it, to the character. They were
              invisible as links, which is exactly the defect an earlier change
              measured on /privacy and /safety and reported rather than fixed,
              because that is the owner's chrome. This page is not the owner's
              chrome, it is mine, so it is fixed here rather than reported.
              text-link is the owner's own class, measured by an earlier change at
              rgb(24,48,75) on rgb(255,250,242), 12.93:1. No stylesheet rule is
              added. */}
          <p>
            <Link className="text-link" to="/privacy">
              What RabbitNest shows about you
            </Link>
          </p>
          <p>
            <Link className="text-link" to={`/report?booking=${id}`}>
              Write down what happened at this viewing
            </Link>
          </p>
        </section>
        <div className="desk-split-main">
          {failed && <Notice error>{failed}</Notice>}
          {loading && !data ? (
            <Loading />
          ) : error ? (
            <Notice error>{error}</Notice>
          ) : !thread?.open ? (
            /* The gate, said as the reason it is shut rather than as an empty
             list. A cancelled viewing and one whose 30 days have run out are
             both closed, and the page does not guess which: booking_thread()
             answers one boolean and the appointment card beside it already
             says what happened to the viewing. */
            <section className="panel">
              <h2>This conversation is closed</h2>
              <p>
                RabbitNest keeps a viewing&rsquo;s messages while it stands and
                for 30 days after it ends, and removes them when it is
                cancelled. There is nothing here to read and nothing more can be
                written.
              </p>
              <p className="muted">
                The viewing itself, and your record of it, are untouched.{" "}
                <Link to="/record">Your record</Link>
              </p>
            </section>
          ) : (
            <>
              <h2>
                {thread.messages.length
                  ? `${thread.messages.length} message${thread.messages.length === 1 ? "" : "s"}`
                  : "Nothing yet"}
              </h2>
              {thread.messages.length ? (
                <ul className="notice-list">
                  {thread.messages.map((m) => (
                    <li
                      className="notice-item"
                      data-mine={m.mine ? "true" : "false"}
                      key={m.id}
                    >
                      <div>
                        <h2>
                          {m.mine ? "You" : m.sender_name}{" "}
                          {m.mine || <span className="tag">them</span>}
                        </h2>
                        <p>{m.body}</p>
                        <p className="muted">{dateTime(m.created_at, zone)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  Neither of you has written anything about this viewing.
                </p>
              )}
              <form className="form-stack panel" onSubmit={submit}>
                {/* an earlier change, the same hole as /report and the same close.
                  This box is the only control in this form, so a reader
                  jumping by form control lands here having heard none of the
                  block above it. The description points at the bullet's own
                  bold sentence, the one an earlier change made the single voice for
                  this guarantee, so the three verbs here are that sentence and
                  not a fourth copy of it. No new words on this page. */}
                <label>
                  Write to the other person
                  <textarea
                    name="body"
                    rows={4}
                    required
                    maxLength={1000}
                    aria-describedby="thread-no-filter"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Running ten minutes late, sorry."
                  />
                  {/* ROUND This said "Nothing here is translated,
                    checked or read by anything", which is the fact the bullet
                    above states in bold and at length, before the box, where
                    the product promised to state it: "RabbitNest does not read,
                    check or filter what you write ... Nothing is translated and
                    nothing is scanned."

                    TWO VOICES FOR ONE GUARANTEE, which is the defect rather
                    than the pixels: the bullet named three verbs and this named
                    four, for the same promise, so a reader who noticed would
                    have had to work out which list was the authoritative one.
                    The bullet is the one with a test on it and the one that
                    comes first, so it keeps the fact. This keeps only what
                    nothing else says, the length limit. "Any language" stays
                    because it is an invitation, not a restatement.

                    Measured, and the figure is the honest argument AGAINST this
                    as well as for it: at 375px the two sat 1041px apart, more
                    than a screen, so the reader at the box had long left the
                    bullet. That is why the one sentence kept is the one before
                    the box and in bold. If the owner wants the reminder back at
                    the point of typing it costs 18px and must use the bullet's
                    own three verbs, not a fourth. */}
                  <small>Up to 1000 characters. Any language.</small>
                </label>
                <button className="button" disabled={busy || !draft.trim()}>
                  {busy ? "Sending…" : "Send"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
