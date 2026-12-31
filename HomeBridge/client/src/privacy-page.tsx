// What RabbitNest does with people's details, written out.
//
// Five migrations built rules about who may read whose name, and until this
// page the product stated none of them anywhere a reader could check. This is
// description, not invention: every sentence below is a sentence about a
// clause that already exists, and each section names the migration file that
// keeps it so that a reader who wants to can go and look.
//
// THE VOICE. Short sentences, ordinary words, "you" and "the owner". This is a
// product for students reading English as a second language and a privacy page
// written in legal English is a privacy page nobody reads. No borrowed
// boilerplate, and nothing here says a word about any statute: the argument
// about the law belongs in the migrations, where it is, and a student needs to
// know what happens to her name.
//
// NO PROMISE THE CODE DOES NOT KEEP. There is no contact address on this page,
// because the product has no monitored one and printing an address nobody
// reads would be the worst sentence here. There is no "right to erasure",
// because an account cannot be erased and this page says so.
//
// RE-READ AND MADE TRUE AGAIN, 28 December 2026. When this page was written
// two of its sentences were true and are now false, and leaving them would
// have been worse than never having written them: it said there is no way to
// report a person, and it said pseudonymisation "is not built yet".
// 012_safety_reports.sql and 013_pseudonymise.sql built both. The two sections
// below are rewritten against what the code now does, and they are written
// with the same refusal: the report section says in the page's own voice that
// nobody reads a report and that no reply will come, because a report channel
// a reader trusts more than it deserves is the one thing worse than none.
//
// THE ART DIRECTION IS NOT TOUCHED. This page reuses the Safety page's own
// classes exactly, so it adds no colour, no variable and no rule to
// styles.css. Nothing here is a proposal about how the product should look.
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { EditorialHero } from "./v7-pages";

/** The file a claim can be checked against, in the reader's own words. */
function Kept({ file, children }: { file: string; children: React.ReactNode }) {
  return (
    <p className="muted">
      Written in the code in {file}. {children}
    </p>
  );
}

export function Privacy() {
  return (
    <div className="v7-page v7-safety">
      <EditorialHero
        label="Your details"
        title="What RabbitNest shows about you, and for how long."
      >
        RabbitNest sends you to meet a stranger at a private address. This page
        says exactly what that person learns about you, what you learn about
        them, and when each of those stops. It is short because the product does
        few things.
      </EditorialHero>
      <div className="v7-editorial-content v7-safety-content">
        <ol className="v7-safety-steps">
          <li>
            <div>
              <h2>What the owner sees about you</h2>
              <p>
                When you book a viewing, the owner of that home sees your full
                name and your email address. Nothing else. Not your phone
                number, because RabbitNest never asks for one. Not the other
                homes you looked at or saved.
              </p>
              <p>It stops in two ways, and the earlier one wins.</p>
              <ul>
                <li>
                  If you cancel the viewing, it stops at that moment. The owner
                  can no longer see your name or your email, and it does not
                  matter whether you cancelled or they did.
                </li>
                <li>
                  Otherwise it stops 30 days after the viewing time ends. That
                  is counted from the time on the booking, not from anything the
                  owner presses. If the owner never marks the viewing complete,
                  it still stops.
                </li>
              </ul>
              <p>
                RabbitNest cannot make the owner forget a name they have already
                read, or unwrite one they copied down. What RabbitNest controls
                is what it shows them, and it stops showing them.
              </p>
              <Kept file="008_contact_retention.sql and 009_contact_window.sql">
                The first takes your details back when a viewing is cancelled.
                The second is the 30 day clock.
              </Kept>
            </div>
          </li>
          <li>
            <div>
              <h2>What you see about the owner</h2>
              <p>
                Before you book, on any listing: the first word of the name the
                owner typed, the month they opened their account, and how many
                homes they have listed right now. Anyone can see that, whether
                they have an account or not.
              </p>
              <p>
                After you book: the owner&rsquo;s full name and email address.
                This is the same clause, read the other way round, so it stops
                when yours stops. If the viewing is cancelled, you stop seeing
                it at that moment. Otherwise you stop seeing it 30 days after
                the viewing time ends.
              </p>
              <Kept file="010_landlord_identity.sql">
                The same function holds both sides, so the two cannot drift
                apart.
              </Kept>
            </div>
          </li>
          <li>
            <div>
              <h2>RabbitNest does not check who anyone is</h2>
              <p>
                No identity document, no phone check, no background check, for
                owners or for students. A name on this site is the name that
                person typed when they signed up. RabbitNest has no way to know
                whether it is true, and does not claim to.
              </p>
              <p>
                So treat a name here as a starting point and not as proof. The{" "}
                <Link to="/safety">rental safety guide</Link> has the questions
                worth asking before you go anywhere.
              </p>
              <Kept file="010_landlord_identity.sql">
                The listing page and the appointments page say the same thing
                where a name appears.
              </Kept>
            </div>
          </li>
          <li>
            <div>
              <h2>Your own record of all this</h2>
              <p>
                Every booking, cancellation, completed viewing and withdrawal on
                your account is listed on <Link to="/record">your record</Link>.
                It is yours alone: nobody else can read it, and nobody,
                including you, can change or delete an entry.
              </p>
              <p>
                The record holds no names and no email addresses, on purpose. It
                says what happened and when. A record of a withdrawal that wrote
                down what was withdrawn would undo the withdrawal.
              </p>
              <Kept file="011_account_log.sql">
                The table has no column that could hold a name, an email or a
                message.
              </Kept>
            </div>
          </li>
          <li>
            <div>
              <h2>You cannot delete your account, and here is what you can</h2>
              <p>
                This is the honest part. RabbitNest has no delete button, and if
                it had one it could not do what the word promises. Your bookings
                are tied to other people&rsquo;s records, and the sign-in system
                underneath RabbitNest keeps a copy of your email address that
                the product cannot reach.
              </p>
              <p>
                What you can do, on <Link to="/profile">your profile page</Link>
                , is replace the two things RabbitNest holds about you: your
                name becomes &ldquo;Withdrawn account&rdquo; and your email
                address becomes a placeholder nobody can write to. Those two are
                overwritten, and this is the only thing in RabbitNest that
                overwrites anything. You press it yourself and it happens at
                once.
              </p>
              <p>
                It is not erasing you and it will not be called erasing you.
                What stays, and why:
              </p>
              <ul>
                <li>
                  Your bookings, the viewings on them and the notices you were
                  sent. They are the other person&rsquo;s record of those
                  viewings as well as yours.
                </li>
                <li>
                  Your record, every entry. It is the proof of what RabbitNest
                  did with your details, and it holds no name to replace.
                </li>
                <li>
                  Your own notes about what went wrong at a viewing, word for
                  word. RabbitNest cannot read what is in them.
                </li>
                <li>
                  The email address you sign in with, in the sign-in system
                  underneath RabbitNest. You can still sign in. Nothing in
                  RabbitNest can reach that copy, and only whoever runs this
                  site can change it.
                </li>
                <li>
                  If you are an owner: your listings, with their addresses.
                  Taking your name back is not taking your homes off the site.
                </li>
                <li>
                  If you are an owner: the photographs on any listing of yours
                  that is still on the site. A photograph&rsquo;s file can be
                  opened by anyone who kept its address, and that address does
                  not expire. When you take your name back, RabbitNest removes
                  the photographs of the listings you have already taken off the
                  site and tells you how many it could not remove. The ones on a
                  listing that is still up stay there until you remove them
                  yourself, one at a time, on the listing.
                </li>
                <li>
                  If you are an owner and you cancelled a viewing, the notice
                  that told the student names you, and it stays in her notices.
                  RabbitNest does not go back and edit what somebody was told at
                  the time.
                </li>
              </ul>
              <p>
                You can also just change your name at any time on your profile,
                and that change reaches everyone who can see it. Nothing stops
                you typing a new name after replacing it either.
              </p>
              <Kept file="013_pseudonymise.sql and 001_homebridge.sql">
                The first is the procedure and the list of what survives. The
                second sets up the links between accounts and bookings that are
                the reason deleting cannot work here.
              </Kept>
            </div>
          </li>
          <li>
            <div>
              <h2>Notices are kept, and carry no contact details</h2>
              {/* CORRECTED BY RN-OVERSTATED, 30 December 2026. This said
                  "When a viewing is booked, cancelled or completed [...]
                  RabbitNest writes you a notice", with nothing on it about
                  whose action it was, and the database is built so that it can
                  never be true of your own: 006_notifications.sql's
                  add_notice() opens with "if p_recipient is null or
                  p_recipient = p_actor then return; end if;" and the comment
                  above that line says why. So book_viewing() writes to the
                  landlord and not to the student who booked;
                  complete_booking() writes to the student and not to the owner
                  who pressed it; cancel_booking() writes to whichever of them
                  did not click; and notify_listing_retired() skips the owner
                  with "b.student_id is distinct from auth.uid()". A student
                  reading this booked her first viewing, was promised a notice
                  of it, and found "Nothing to report." notices-page.tsx was
                  corrected to say "the other person" in both its subtitle and
                  its empty state by an earlier round; this page was the last
                  surface still promising more notice than the product sends,
                  and the wording here was made the wording there.

                  AND THE LIST ITSELF WAS STILL WRONG FOR BOTH OF THEM, which
                  the four clauses above this paragraph had already proved and
                  nobody read back. Only a cancellation reaches both parties.
                  A student is never told that somebody booked, because
                  book_viewing() addresses that notice to the landlord alone.
                  An owner is never told that a viewing was completed, because
                  complete_booking() addresses that one to the student and only
                  he may call it, and he is never told that a home came off the
                  site, because the trigger selects b.student_id and he is not
                  due to visit anything. So the one sentence promised each of
                  them two kinds the database cannot address to them. This page
                  has no useAuth and is read signed out as well, so it says
                  both roles rather than branching; notices-page.tsx, which is
                  behind Protected, branches. */}
              <p>
                RabbitNest writes you a notice when the other person acts, and
                which events those are depends on which of you is reading. A
                student is told when the owner cancels her viewing, marks one
                completed, or takes a home she is due to visit off the site. An
                owner is told when a student books a viewing at one of his
                listings, or cancels one. What you do yourself is in your record
                and not in your notices: the one function that writes a notice
                returns without writing when the person it would tell is the
                person who acted. Notices are kept so that you have a record of
                what you were told at the time. You can mark one read. There is
                no way to delete one, for you or for anyone else.
              </p>
              <p>
                A notice says what happened and which home it was about. It does
                not carry a name or an email address, with one exception: if the
                owner cancels your viewing, the notice names them, because
                otherwise you would be told a viewing is off by a person you can
                no longer look up.
              </p>
              <Kept file="006_notifications.sql and 008_contact_retention.sql">
                The second took a student&rsquo;s name back out of the notices
                the first had already written.
              </Kept>
            </div>
          </li>
          <li>
            <div>
              <h2>If something goes wrong, you can write it down</h2>
              <p>
                There is a box for it, reachable from every viewing on your
                appointments and from the link at the end of this section. It is
                worth saying exactly what that box is, because a place to report
                things that quietly goes nowhere is worse than no place at all.
              </p>
              <p>
                <strong>Nobody reads it.</strong> There is no mailbox being
                watched here, no queue and no staff. Nothing is sent to anyone.
                The owner of the home is not told that you wrote anything.
                Nothing happens to the listing, to the viewing or to
                anybody&rsquo;s account. <strong>No reply will come.</strong>
              </p>
              <p>
                What it is, is your own note, saved with the time you wrote it,
                which only you can read and which nobody can change afterwards,
                including you and including RabbitNest. The people who can act
                are outside this site: the police, your university housing
                office, or the Landlord and Tenant Board. The{" "}
                <Link to="/safety">rental safety guide</Link> links to all
                three, and every one of them will ask you what happened and
                when. A note written on the day answers that better than
                remembering it later.
              </p>
              <p>
                It is the one place in RabbitNest where a name can be written
                down and kept, because you are the one writing it. Nothing puts
                a clock on it.
              </p>
              {/* Its own line and its own class, deliberately. Measured on
                  this page at 375px: every inline link inside
                  .v7-safety-steps renders rgb(73,91,106) at 16px weight 400
                  with text-decoration none, which is exactly the paragraph
                  around it, so an inline link here is invisible as a link.
                  That is the owner's chrome and this round does not change it;
                  it is reported in ROUND-WITHDRAW.md with the measurement. The
                  one way in that matters is not left depending on it. */}
              <p>
                <Link className="text-link" to="/report">
                  Write down what happened at a viewing
                </Link>
              </p>
              <Kept file="012_safety_reports.sql">
                Only the person who wrote a note can read it, and there is no
                way for anybody, including you, to change or remove one.
              </Kept>
            </div>
          </li>
          {/* Added by round an earlier change, and placed here rather than higher up on
              purpose: the three sections above say what RabbitNest shows about
              each of you, and this one says what the two of you can show each
              other, which is a different and much less controlled thing. It is
              the only place in this product where either person can put
              whatever they like in front of the other, and the page says so
              before it says anything reassuring. */}
          <li>
            <div>
              <h2>You and the owner can write to each other about a viewing</h2>
              <p>
                When you book a viewing, a conversation opens on it, and the two
                of you are the only people who can read it. Not other students,
                not other owners, not anybody running RabbitNest.
              </p>
              <p>
                <strong>
                  RabbitNest does not read, check or filter what either of you
                  writes there.
                </strong>{" "}
                Whatever is typed, including a phone number, an address or
                somebody&rsquo;s name, is stored the way it was typed and shown
                to the other person. Nothing is translated and nothing is
                scanned for anything. Neither of you can edit or take back a
                message afterwards, and nor can RabbitNest.
              </p>
              <p>
                Nothing is emailed. The other person sees a notice inside
                RabbitNest saying a message exists, and{" "}
                <strong>the notice does not contain the message.</strong>
              </p>
              {/* CORRECTED BY RN-TWELVE, 30 December 2026. This paragraph
                  said "After that it is removed, and so is everything either
                  of you wrote in it", with no condition on it, and
                  014_booking_messages.sql says in its own head that the
                  promise is weaker than that and must be stated rather than
                  implied: "NOTHING IN THIS PRODUCT EXECUTES AT THAT INSTANT
                  ... A quiet account's closed threads sit in the table,
                  readable by nobody, until somebody comes back." The removal
                  is sweep_my_closed_threads(), and grep finds exactly one
                  caller of it in the product, booking_thread(), so nothing
                  removes a thread until one of the two people opens a
                  conversation after the window has shut. There is no pg_cron
                  line in this project; 014 part G hands the owner the
                  statement that would make the clock exact and does not run
                  it. A student who found a flat and never came back has her
                  messages, with whatever she typed in them, still in the
                  table. The clause below says what shuts at 30 days, what
                  removes the rows, and what happens if nobody returns. */}
              <p>
                The conversation is kept while the viewing stands and for 30
                days after it ends, which is the same clock as the two names
                above, read from the same rule.{" "}
                <strong>
                  After that neither of you can read it any more, and it is
                  removed the next time either of you opens a conversation.
                </strong>{" "}
                Nothing in RabbitNest runs at the 30 day mark itself, so if
                neither of you comes back the messages stay in the database,
                where nobody using this site can read them, until one of you
                does. If the viewing is cancelled it is removed straight away,
                in the same moment as the two names, and nothing waits on either
                of you. If you take your name back, your messages still read as
                you wrote them until that clock runs out, with &ldquo;Withdrawn
                account&rdquo; where your name was; RabbitNest does not go back
                and rewrite what somebody was told at the time.
              </p>
              <Kept file="014_booking_messages.sql">
                One clause decides who may read a conversation and when it ends,
                and it is the same clause that decides the two names above.
              </Kept>
            </div>
          </li>
          <li>
            <div>
              <h2>What RabbitNest does not have</h2>
              <p>
                Said plainly, because a gap you know about is safer than one you
                find out about later.
              </p>
              <ul>
                <li>
                  RabbitNest never asks your age and cannot tell how old anyone
                  is.
                </li>
                {/* Corrected by round This bullet said "There is no
                    messaging inside RabbitNest", which stopped being true the
                    moment 014_booking_messages.sql existed, exactly as "there
                    is no way to report a person" stopped being true when 011
                    existed. The half of it that is still true, and is the
                    reason the section above exists, is kept and sharpened. */}
                {/* CORRECTED BY RN-UNGUARDED, 30 December 2026, because it
                    had become false and nothing was watching it. This bullet
                    said "RabbitNest sends nothing to your email address". Two
                    things in the shipped product send to it: the sign-in
                    system's confirmation and password-reset links, which have
                    always done so and which account-pages.tsx offers a Resend
                    button for, and server/src/mail, which posts a copy of the
                    booking and cancellation notice once a transport is
                    configured. A reader was told the one thing the product
                    could not do. What is written here is what the two paths
                    actually carry, checked against compose.ts, which refuses a
                    body holding an email address or a telephone number, and
                    against cancel_booking(), whose body carries the home's
                    address and the owner's name when the owner is the one who
                    cancelled.

                    CORRECTED AGAIN BY RN-RESIDUES, and it is the residue
                    RN-BOTHROLES named and declined. The bullet said "a short
                    note when the other person books or cancels a viewing you
                    are part of". The mail follows the notice, the notice for a
                    booking is addressed to the landlord alone, and 011's
                    book_viewing() raises "Student account required" for any
                    other role, so THE OTHER PERSON CANNOT BOOK unless the
                    reader is an owner. A student was promised mail for an
                    event no one can address to her, which is the same shape as
                    the four-event sentence two sections up and was left
                    standing by the same reading. This page has no useAuth and
                    is read signed out, so the booking half names the role that
                    does the booking rather than branching, exactly as the
                    notices section on this page does. The cancellation half is
                    unchanged and still says "the other person", because
                    cancel_booking() does take either party.

                    It was declined last round because section 13's guard
                    turned on that phrase, so changing the sentence risked
                    reddening a guard for a reason unrelated to its claim. The
                    guard was changed FIRST, to ask whether a clause promising
                    mail about a booking says who books, and was proved red
                    against this sentence before a word of it moved. */}
                <li>
                  There is no phone and no chat outside a viewing. RabbitNest
                  writes to your email address in two cases. The first is the
                  link that confirms your account or resets your password. The
                  second is a short note when a student books a viewing at one
                  of your listings, or when the other person cancels a viewing
                  you are part of, and that one is sent only if whoever runs
                  this site has set up sending at all. It follows the notice, so
                  it reaches whoever the notice reached and never you about
                  something you did yourself. The note is a copy of the notice
                  you can read here, so it can carry the home&rsquo;s address,
                  and the owner&rsquo;s name if the owner is the one who
                  cancelled. It never carries an email address or a telephone
                  number, and it never carries anything either of you wrote to
                  the other. Once you and the owner have each other&rsquo;s
                  email, anything you send each other that way is outside this
                  site, where none of the rules on this page apply.
                </li>
                <li>
                  Nothing limits how many viewings one person can book. An owner
                  cannot refuse a booking either.
                </li>
              </ul>
              <Kept file="011_account_log.sql">
                Each of these is on the written list of what the product still
                does not do.
              </Kept>
            </div>
          </li>
        </ol>
        <section
          className="v7-safety-sources"
          aria-labelledby="privacy-record-title"
        >
          <h2 id="privacy-record-title">Check it against your own account</h2>
          <p>
            Everything above is a rule in the database, not a promise in prose.
            Your record shows you the rules running on your own bookings.
          </p>
          <Link className="button" to="/record">
            Open your record <ArrowRight size={17} />
          </Link>
          <p className="muted">
            Page written 28 December 2026. If the product changes and this page
            does not, the page is wrong: the files named above are what runs.
          </p>
        </section>
      </div>
    </div>
  );
}
