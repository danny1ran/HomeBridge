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
// because an account cannot be erased and this page says so. There is no
// report channel, because there is none, and the page says that too.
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
              <Kept file="007_contact_retention.sql and 008_contact_window.sql">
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
              <Kept file="009_landlord_identity.sql">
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
              <Kept file="009_landlord_identity.sql">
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
              <Kept file="010_account_log.sql">
                The table has no column that could hold a name, an email or a
                message.
              </Kept>
            </div>
          </li>
          <li>
            <div>
              <h2>You cannot delete your account yet</h2>
              <p>
                This is the honest part. RabbitNest has no delete button, and if
                it had one it could not do what the word promises. Your bookings
                are tied to other people&rsquo;s records, and the sign-in system
                underneath RabbitNest keeps a copy of your email address that
                the product cannot reach.
              </p>
              <p>
                What is planned instead is to replace your name and email with
                placeholders and leave the rest of the row in place, so the
                viewings still add up for the other person. That is not erasing
                you and it will not be called erasing you. It is not built yet.
              </p>
              <p>
                You can change your name at any time on your profile, and that
                change reaches everyone who can see it.
              </p>
              <Kept file="001_homebridge.sql and 007_contact_retention.sql">
                The first sets up the links between accounts and bookings. The
                second explains why deleting cannot work here.
              </Kept>
            </div>
          </li>
          <li>
            <div>
              <h2>Notices are kept, and carry no contact details</h2>
              <p>
                When a viewing is booked, cancelled or completed, or a home you
                are due to visit comes off the site, RabbitNest writes you a
                notice. Notices are kept so that you have a record of what you
                were told at the time. You can mark one read. There is no way to
                delete one, for you or for anyone else.
              </p>
              <p>
                A notice says what happened and which home it was about. It does
                not carry a name or an email address, with one exception: if the
                owner cancels your viewing, the notice names them, because
                otherwise you would be told a viewing is off by a person you can
                no longer look up.
              </p>
              <Kept file="005_notifications.sql and 007_contact_retention.sql">
                The second took a student&rsquo;s name back out of the notices
                the first had already written.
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
                  There is no way to report a person through RabbitNest. If
                  something happens, the people who can act are outside this
                  site: the police, your university housing office, or the
                  Landlord and Tenant Board. The{" "}
                  <Link to="/safety">rental safety guide</Link> links to them.
                </li>
                <li>
                  RabbitNest never asks your age and cannot tell how old anyone
                  is.
                </li>
                <li>
                  There is no messaging inside RabbitNest. Once you and the
                  owner have each other&rsquo;s email, any conversation happens
                  outside this site, where none of the rules above apply.
                </li>
                <li>
                  Nothing limits how many viewings one person can book. An owner
                  cannot refuse a booking either.
                </li>
              </ul>
              <Kept file="010_account_log.sql">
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
