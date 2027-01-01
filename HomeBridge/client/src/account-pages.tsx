import { useEffect, useRef, useState, type FormEvent } from "react";
import { authMessage, fieldsAtFault, type AuthField } from "./auth-message";
import { signupEmailIssue } from "./signup-email";
import { peekPendingSave } from "./pending-save";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  Heart,
  House,
  Globe,
  Video,
  MapPin,
  Plus,
} from "lucide-react";
import {
  api,
  configured,
  dateOnly,
  dateTime,
  Loading,
  message,
  Notice,
  supabase,
  timeRange,
  useAskedInPlace,
  useAuth,
  useLanding,
  useLoad,
} from "./lib";
import { DashboardNav, Empty, PropertyCard } from "./components";
import type {
  Appointment,
  Property,
  Profile,
  Withdrawal,
} from "../../shared/types";
export function AuthPage({ register = false }: { register?: boolean }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { session, profile } = useAuth();
  const [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  /* Which boxes the refusal is about. The sentence above the form is a
     role="alert" and arrives once; this is what attaches it to the fields, so
     a reader who tabs back into the email box is told that it is the thing
     that failed. Empty for every refusal that is not about what was typed. */
  const [faulty, setFaulty] = useState<AuthField[]>([]);
  const errorId = "auth-error";
  const fieldProblem = (field: AuthField) =>
    error && faulty.includes(field)
      ? { "aria-invalid": true as const, "aria-describedby": errorId }
      : {};
  /* WHERE A REFUSED ATTEMPT LEAVES A KEYBOARD, AND IT WAS NOWHERE.
     Measured on the served build at 390x844, driven headless over the DevTools
     protocol: pressing Enter on "Create account" and getting the mail-quota
     refusal left `document.activeElement` at `<body>`, because the button the
     student had just pressed is disabled in the same render that starts the
     cooldown and a browser does not keep focus on a disabled control. The
     comment above `faulty` says a reader who tabs back into the email box is
     told that it is the thing that failed; with focus on `<body>` there is no
     box to tab back into, and the next Tab begins the document again at the
     skip link.

     So the refusal is given somewhere to land: the box the refusal is about
     when it names one, and the sentence itself when it does not, which is
     every quota and service refusal. `Notice` has carried a `landing` ref and
     a tabIndex of -1 since it was written and one caller already uses it.

     NOTHING IS ANNOUNCED TWICE BY THIS. The sentence is a role="alert" and is
     spoken once when it arrives; a reader speaks a focused element because
     focus reached it, not because a live region fired, and the field case
     speaks the box and its aria-describedby, which is the same sentence
     attached to the box it is about. */
  const refusal = useRef<HTMLDivElement>(null);
  const formEl = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!error) return;
    const field =
      faulty[0] &&
      formEl.current?.querySelector<HTMLElement>(`[name="${faulty[0]}"]`);
    (field || refusal.current)?.focus();
    // `error` alone: `faulty` is set in the same render and read here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);
  const [pendingEmail, setPendingEmail] = useState("");
  const [retryAt, setRetryAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const seconds = Math.max(0, Math.ceil((retryAt - now) / 1000));
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= retryAt) setRetryAt(0);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);
  function cooldown() {
    const time = Date.now();
    setNow(time);
    setRetryAt(time + 60000);
  }
  async function resend() {
    if (!supabase || !pendingEmail || busy || seconds) return;
    setBusy(true);
    setError("");
    setSuccess("");
    cooldown();
    try {
      const { error } = await supabase.auth.resend({
        type: "signup", email: pendingEmail,
        options: { emailRedirectTo: location.origin + "/dashboard" },
      });
      if (error) throw error;
      setSuccess("Request received. Check your inbox and spam folder for the latest link.");
    } catch (e) {
      setError(signupEmailIssue(e) ?? message(e));
    } finally {
      setBusy(false);
    }
  }
  const next = params.get("next");
  const landlord = register && params.get("role") === "landlord";
  const safeNext =
    next?.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  /* WHY THERE IS A SENTENCE HERE AT ALL. Pressing "Book a viewing" on a
     listing while signed out navigates here and, until this, said nothing: a
     student who had just chosen a time was dropped on a sign-in form with no
     word about why, at the one moment the product asks for commitment. The
     page already knows enough to say so, because `next` carries the room. It
     does not know the room's TITLE without another request, so the sentence
     names the intent and the return, which are the two things a person wants
     to be told, and claims nothing it cannot keep. The shape is the owner's
     own, from the `/bookings` arm he wrote on 29 December; this is one more
     arm beside it, not a different mechanism. */
  const askingForAViewing = safeNext.startsWith("/properties/");
  /* AND THE OTHER REASON A STUDENT IS SENT HERE. Pressing the save heart
     signed out lands on this page, and until this it was greeted with
     "Welcome back." on the first page of the product they had ever seen.
     Measured in Chromium against the served production build, h2 on
     /login?next=%2Fbrowse after the press: "Welcome back."

     "Welcome back." is the owner's sentence, from 17 November, and it stays:
     it is the right thing to say to somebody signing back in, which is what
     this page is mostly for. What is added is one more arm beside the one the
     viewing journey already has, in his own chain and his own shape. The page
     cannot learn this from `safeNext`, because a saver's `next` is the browse
     or map page they were standing on and is indistinguishable from an
     ordinary visit, and on the footer route there is no `next` at all. It
     reads the same pending press the save itself is claimed from, once, at
     mount, without consuming it: the claim is the provider's job and happens
     after the account exists.

     It yields to every arm he or we already wrote. A student who chose a
     viewing time is told about the viewing, and his own /bookings arm keeps
     its sentence: this one only ever displaces the generic greeting, which is
     the only case where the page had nothing better to say. */
  const [pressedSave] = useState(() => peekPendingSave() !== null);
  const keepingAHome =
    pressedSave && !askingForAViewing && !safeNext.startsWith("/bookings");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || (register && seconds)) return;
    if (!supabase) {
      // Not a typo in either box, so neither box is marked.
      setFaulty([]);
      setError(
        "Supabase setup is required before creating accounts. Follow README.md in the source project.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setFaulty([]);
    setSuccess("");
    const f = new FormData(e.currentTarget);
    try {
      if (register) {
        const { data, error } = await supabase.auth.signUp({
          email: String(f.get("email")).trim(),
          password: String(f.get("password")),
          options: {
            data: { full_name: f.get("full_name"), role: f.get("role") },
            emailRedirectTo: `${location.origin}/dashboard`,
          },
        });
        if (error) throw error;
        if (data.session) navigate(safeNext);
        else {
          setPendingEmail(String(f.get("email")).trim());
          cooldown();
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: String(f.get("email")).trim(),
          password: String(f.get("password")),
        });
        if (error?.code === "email_not_confirmed") {
          setPendingEmail(String(f.get("email")).trim());
          return;
        }
        if (error) throw error;
        navigate(safeNext);
      }
    } catch (e) {
      // His sign-up issue is the specific case and answers first, including
      // the 429 cooldown; our auth message handles the rest; message(e) last.
      const issue = register ? signupEmailIssue(e) : null;
      if (issue && (e as { status?: number })?.status === 429) cooldown();
      const surface = register ? "register" : "login";
      setFaulty(fieldsAtFault(e, surface));
      setError(issue ?? authMessage(e, surface) ?? message(e));
    } finally {
      setBusy(false);
    }
  }
  if (session && profile)
    return (
      <div className="page narrow">
        <h1>You’re already at home here.</h1>
        <Link className="button" to={safeNext}>
          Continue to your account <ArrowRight size={17} />
        </Link>
      </div>
    );
  return (
    <div className={landlord ? "v7-page auth-page v7-auth landlord-signup" : "v7-page auth-page v7-auth"}>
      <div className="auth-story">
        <p className="eyebrow">{landlord ? "FOR LANDLORDS" : "YOUR RABBITNEST ACCOUNT"}</p>
        <h1>
          {landlord ? "Meet students before they land." : "Your homes and viewings, in one place."}
        </h1>
        <p>{landlord ? "Add your rental and set viewing times that work for you." : "Save rentals near your campus and keep track of your viewing times."}</p>
        <div>
          <Globe size={18} /> {landlord ? "Viewings in your time zone." : "Built for students crossing borders."}
        </div>
      </div>
      <div className="auth-form-wrap">
        <p className="eyebrow">WELCOME {register ? "TO RABBITNEST" : "BACK"}</p>
        <h2>
          {pendingEmail ? "Confirm your email." : landlord ? "Create a landlord account." : register ? (askingForAViewing ? "Create an account to ask for this viewing." : keepingAHome ? "Create an account to keep this home." : "Create your RabbitNest account.") : askingForAViewing ? "Log in to ask for this viewing." : safeNext.startsWith("/bookings") ? "Sign in to manage your appointments." : keepingAHome ? "Log in to keep this home." : "Welcome back."}
        </h2>
        <p className="muted">
          {pendingEmail ? "Open the latest confirmation link to finish signing up." : landlord ? "Get ready to publish your listing and offer viewings." : askingForAViewing
            ? "RabbitNest asks who you are before it tells a landlord you are coming. It takes a moment, and then you land back on the viewing times you were reading."
            : keepingAHome
            ? "Saved homes live with your account. This one is waiting, and it will be in your saved list the moment you are in."
            : register
            ? "Your housing search starts with a connection."
            : "Log in to your homes, viewings, and next steps."}
        </p>
        {!configured && (
          <Notice>
            {register ? "Account registration" : "Account sign-in"} is unavailable in this preview.{" "}
            <Link to="/map">Browse student rentals</Link> to explore the homes.
          </Notice>
        )}
        {pendingEmail ? (
          <section className="form-stack" aria-label="Confirm your email">
            <Notice>Check {pendingEmail} for a link to confirm your account. Check your spam folder too.</Notice>
            {error && <Notice error>{error}</Notice>}
            {success && <Notice>{success}</Notice>}
            <button type="button" className="button full" disabled={busy || seconds > 0} onClick={resend}>
              {busy ? "Sending…" : seconds ? `Resend available in ${seconds}s` : "Resend confirmation email"}
            </button>
            <button type="button" disabled={busy} onClick={() => {
              setPendingEmail(""); setError(""); setSuccess("");
            }}>Use a different address</button>
          </section>
        ) : (
        <form className="form-stack" onSubmit={submit} ref={formEl}>
          {register && (
            <>
              <label>
                Full name
                <input
                  name="full_name"
                  autoComplete="name"
                  required
                  maxLength={100}
                />
              </label>
              <label>
                I’m joining as
                <select
                  name="role"
                  defaultValue={
                    params.get("role") === "landlord" ? "landlord" : "student"
                  }
                >
                  <option value="student">A student looking for a home</option>
                  <option value="landlord">
                    A landlord listing a property
                  </option>
                </select>
              </label>
            </>
          )}
          <label>
            Email address
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              {...fieldProblem("email")}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete={register ? "new-password" : "current-password"}
              minLength={8}
              maxLength={128}
              required
              {...fieldProblem("password")}
            />
            {register && <small>Use at least 8 characters.</small>}
          </label>
          {error && <Notice error id={errorId} landing={refusal}>{error}</Notice>}
          <button className="button full" disabled={busy || !configured || (register && seconds > 0)}>
            {busy ? "Please wait…" : register && seconds ? `Try again in ${seconds}s` : register ? "Create account" : "Log in"}
            <ArrowRight size={17} />
          </button>
        </form>)}
        {!register && <p className="auth-switch"><Link to="/forgot-password">Forgot your password?</Link></p>}
        <p className="auth-switch">
          {register ? "Already have an account?" : "New to RabbitNest?"}{" "}
          <Link
            to={`${register ? "/login" : "/register"}?next=${encodeURIComponent(safeNext)}`}
          >
            {register ? "Log in" : "Join us"}
          </Link>
        </p>
      </div>
    </div>
  );
}
export function Dashboard() {
  const { profile } = useAuth();
  const landlord = profile?.role === "landlord";
  const { data, error, loading } = useLoad(
    async () => ({
      appointments: await api<Appointment[]>("/bookings"),
      items: landlord
        ? await api<Property[]>("/listings")
        : await api<{ property_id: string }[]>("/saved"),
    }),
    [landlord],
  );
  const upcoming =
    data?.appointments.filter(
      (a) => a.status === "confirmed" && Date.parse(a.start_time) > Date.now(),
    ) || [];
  return (
    <div className="page">
      <DashboardNav />
      <p className="eyebrow">YOUR RABBITNEST</p>
      <div className="section-heading">
        <div>
          <h1>Welcome home, {profile?.full_name.split(" ")[0]}.</h1>
          <p className="subtitle">
            {landlord
              ? "Good connections start with a little planning."
              : "Your next chapter is taking shape."}
          </p>
        </div>
        <Link className="button" to={landlord ? "/listings/new" : "/browse"}>
          {landlord ? <Plus size={17} /> : <House size={17} />}{" "}
          {landlord ? "Create a listing" : "Explore homes"}
        </Link>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <Notice error>{error}</Notice>
      ) : (
        <>
          <div className="stats-grid">
            <Link to="/bookings">
              <CalendarDays />
              <strong>{upcoming.length}</strong>
              <span>Upcoming viewings</span>
            </Link>
            <Link to={landlord ? "/listings" : "/saved"}>
              {landlord ? <House /> : <Heart />}
              <strong>{data?.items.length || 0}</strong>
              <span>{landlord ? "Your properties" : "Saved homes"}</span>
            </Link>
            <Link to="/profile">
              <Globe />
              <strong className="stat-zone">
                {profile?.preferred_timezone
                  .split("/")
                  .pop()
                  ?.replaceAll("_", " ")}
              </strong>
              <span>Your selected time zone</span>
            </Link>
          </div>
          <h2>What’s coming up</h2>
          {upcoming.length ? (
            <div className="appointment-list">
              {upcoming.slice(0, 3).map((a) => (
                <div className="appointment-card" key={a.id}>
                  <CalendarDays />
                  <div>
                    <h3>{a.title}</h3>
                    <p>{dateTime(a.start_time, profile!.preferred_timezone)}</p>
                    <span className="muted">{a.viewing_type} viewing</span>
                  </div>
                  <Link className="text-link" to="/bookings">
                    View details <ArrowRight size={17} />
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <Empty
              title="A fresh calendar, full of possibilities."
              link={landlord ? "/listings" : "/browse"}
              label={
                landlord ? "Manage your listings" : "Find your first viewing"
              }
            >
              {landlord
                ? "Add viewing availability to your properties to let students reserve a time."
                : "Find a home you like and choose a time to take a look."}
            </Empty>
          )}
        </>
      )}
    </div>
  );
}
/* THREE TIERS ON THE APPOINTMENT CARD, and why the flat stack was wrong.

   Measured at 375px on 28 December 2026, against a local Supabase with 008,
   009 and 010 applied: the cancelled card was 7 blocks and 355px tall, and its
   last three paragraphs carried three different kinds of fact in identical
   type. "Identical" is not a figure of speech, and it is worse than the round
   that found it said. `.appointment-card p` in styles.css already paints EVERY
   paragraph in the card `var(--muted)` at 12px, and it outranks `.muted`, so
   the class marks nothing: the withdrawal notes, the times and the address all
   render rgb(73,91,106) 12px weight 400. Below the title the card had no quiet
   tier at all, so there was nowhere to demote anything to.

   The stack is therefore split by what a sentence is FOR, not by the round
   that added it. What happened goes beside the status pill, because it is what
   a person opens this page to find out and it was last. Who and when stay in
   the middle, unchanged. What the product is doing with the two people's
   details goes last, in one list, in a tier that is now visibly quieter.

   Every sentence below was re-checked against migrations 008, 009 and 010 and
   not against the wording it replaces. None of them promises more than the SQL
   does. "RabbitNest has not checked that this is who they say they are" is
   carried word for word out of a 48-word paragraph and given a row of its own,
   which makes it louder than it was, not friendlier. */

/** Has the slot been and gone? One expression, named once, because three
    things already asked it separately: the tab filter, the Complete control
    and now the pill. Two of them disagreeing is how a card ends up filed under
    "Past & cancelled" while calling itself confirmed. */
const hasEnded = (a: Appointment) => Date.parse(a.end_time) <= Date.now();

/** Tier 0: the pill, which is the loudest thing on the card and until now
    printed a database column.

    Measured at 375px on 28 December 2026, against a real local Supabase with
    008, 009 and 010 applied, on a fixture holding every combination the
    product can reach: a booking whose slot ended on 29 September 2026 and
    which nobody ever marked completed showed `confirmed`, in the same ink as
    a viewing happening on Friday, under a tab called "Past & cancelled".
    `confirmed` is true of the row and false of the world, and it sat above
    three careful sentences saying the viewing was over.

    Only one of the status column's three values can disagree with the clock,
    and this is the whole table:

      confirmed  slot still to come   -> confirmed   (the reservation stands)
      confirmed  slot ended           -> ended       (THE ONE THAT LIED)
      completed  slot ended           -> completed   (the owner recorded it)
      cancelled  slot still to come   -> cancelled
      cancelled  slot ended           -> cancelled

    There is no sixth row. `complete_booking()` in 010 will not mark a booking
    completed unless its slot has already ended, and refuses a cancelled one
    outright, so (completed, still to come) cannot be built: attacked through
    PostgREST as the owner against this fixture, both attempts answered 403
    `Only the landlord can complete an ended viewing`. A cancelled booking
    says cancelled whatever the clock says, because cancelling is a thing
    somebody did and the hour it was booked for does not undo it.

    The word is `ended` and it is the product's own: 010 uses it in the one
    sentence it says out loud about this state. This reads the two values
    already on the row and writes nothing: no migration, no new column, and in
    particular no new reason for anything to consult a booking's status, which
    is the dependency 008 took out of the retention rule. */
const pillState = (a: Appointment) =>
  a.status === "confirmed" && hasEnded(a) ? "ended" : a.status;

/** Tier 1: the thing a person opens the page to find out. Empty on a booking
    that is simply standing, because the pill beside it already says so and
    inventing a sentence for it would be writing copy nobody measured a need
    for. Two states do need one: a cancellation, which names who did it, and a
    viewing whose hour has passed with nothing recorded against it, where the
    pill can honestly say `ended` but cannot say that the one person who could
    close it has not. */
function whatHappened(a: Appointment, profile: Profile | null) {
  if (a.status === "confirmed" && hasEnded(a))
    return profile?.role === "landlord"
      ? "The time for this viewing has passed. You have not marked it completed."
      : "The time for this viewing has passed. The owner has not marked it completed.";
  if (a.status !== "cancelled" || !a.cancelled_by) return "";
  const who =
    a.cancelled_by === profile?.id
      ? "You called this viewing off"
      : profile?.role === "landlord"
        ? "The student called this viewing off"
        : "The owner called this viewing off";
  return a.cancelled_at
    ? `${who} on ${dateOnly(a.cancelled_at, profile!.preferred_timezone)}.`
    : `${who}.`;
}

/** The two controls the card can carry, named once so the wrapper that draws
    a border around them can ask whether there are any. */
const canCancel = (a: Appointment) =>
  a.status === "confirmed" && Date.parse(a.start_time) > Date.now();
const canComplete = (a: Appointment, profile: Profile | null) =>
  profile?.role === "landlord" && a.status === "confirmed" && hasEnded(a);

/** Tier 3: what RabbitNest is doing with the details, as term and detail pairs
    for one <dl>. Pulled out of the JSX so the wording can be asserted against
    the migrations in a test without a DOM. The guards are the ones that were
    already in the markup, to the character: the owner rows are keyed on the
    009 field being PRESENT rather than on its value, because a server that has
    not run 009 sends no landlord fields and must not be made to look like one
    that withdrew them. */
/* A WITHDRAWN ACCOUNT'S ADDRESS IS NOT A MAILBOX, and until this round the
   card presented it as one. Measured on the running stack: after the owner ran
   012's procedure, the student's card still carried "Owner: Withdrawn account"
   and "withdrawn-896d9b796117@withdrawn.invalid" above the row that says her
   contact details are "Shown here until" a date a month away, with
   landlord_contact_withdrawn still false. The mirror is exact: after the
   student ran it, the owner's card carried hers the same way. 012 derives the
   placeholder from the account's own id and ends it in @withdrawn.invalid,
   which RFC 2606 reserves so that nothing can ever be delivered there.

   008's fields are the wrong signal and were measured to be: a viewing's
   contact window has nothing to do with an account leaving, so both of them
   still said the details were current. The condition reads neither.

   THE CONDITION WAS THE FINGERPRINT OF 012'S VALUES AND IS NOW THE FACT.
   Until 018 this read the email against "@withdrawn.invalid" and the name
   against "Withdrawn account", both of them, and said in this comment that the
   sound signal was profiles.withdrawn_at and that my_appointments() did not
   return it. 018 returns it, under exactly the gate that already governs the
   name and the address beside it, with no new grant and no new policy. The
   fingerprint was wrong in both directions and both were measured against the
   schema rather than argued: 001 grants update(full_name) to authenticated and
   012 part A says in writing that a person may type a new name afterwards, so
   somebody who withdraws and then renames themselves keeps an undeliverable
   address and loses the row that says so; and somebody who simply types
   "Withdrawn account" into their own profile gets the row without having
   withdrawn anything. The address cannot be typed back by its owner, because
   001's update grant is column-scoped to (full_name, preferred_timezone),
   which is why withdrawn_at being set is enough to know the address is a
   placeholder for good.

   The row's wording does not change and must not: what changes is the
   evidence under it. On a server that has not run 018 the field is absent,
   the condition is false, and the card reads exactly what it read before. */
const placeholderContact = (withdrawnAt?: string | null) => !!withdrawnAt;
/* THE LAST CLAUSE OF THE PLACEHOLDER ROW, WHICH WAS WRITTEN AS THOUGH THE
   READER HAD NOT WITHDRAWN TOO. The row's job is to say what the OTHER
   person's withdrawal did and did not do, and its closing reassurance,
   "they still see your name and email address", is a statement about the
   READER's own profile. It is true of a reader who has not run the procedure
   and false of one who has, and nothing in the condition asked which.

   Reachable, and reachable on both branches at once, because the row is
   mirrored: both people on one booking can withdraw, 013 does not stop the
   second from running it, and `a.student_name` stays truthy afterwards
   because the procedure writes a placeholder name into full_name rather than
   emptying it. So each of the two was told, on their own card, that the other
   still sees a name and an address that both of them had replaced. The thread
   page resolves sender names AT READ TIME out of profiles, so what they
   actually see of each other is the placeholder.

   Keyed on withdrawn_at on the reader's own profile, which is the same field
   and the same meaning the withdrawal panel at line 1226 already reads, and
   which 012 sets. On a server that has not run 012 the field is absent, the
   condition is false, and the row reads exactly what it read before. No new
   field, no new grant, no new request. */
const stillSeesYou = (profile: Profile | null) =>
  placeholderContact(profile?.withdrawn_at)
    ? "and they see the placeholders that stand in place of your own name and email address."
    : "and they still see your name and email address.";
function contactRows(
  a: Appointment,
  profile: Profile | null,
): [string, string][] {
  const rows: [string, string][] = [];
  const until = (v: string) =>
    `Shown here until ${dateTime(v, profile!.preferred_timezone)}, 30 days after the viewing ends.`;
  if (profile?.role === "landlord") {
    if (a.student_name) {
      if (a.student_contact_until)
        rows.push(["The student’s details", until(a.student_contact_until)]);
      if (placeholderContact(a.student_withdrawn_at))
        rows.push([
          "The student’s email address",
          `That address is a placeholder, not a mailbox, and nothing sent to it can arrive. This student took their name and email address off RabbitNest. The messages on this viewing still reach them, ${stillSeesYou(profile)}`,
        ]);
    } else if (a.student_contact_withdrawn_reason === "retention_elapsed") {
      rows.push([
        "The student’s details",
        "RabbitNest stopped showing you their name and email 30 days after this viewing ended.",
      ]);
    } else {
      rows.push([
        "The student’s details",
        "Withdrawn when this viewing was cancelled.",
      ]);
    }
  }
  if (profile?.role === "student" && "landlord_contact_withdrawn" in a) {
    if (a.landlord_name) {
      if (a.landlord_contact_until)
        rows.push([
          "The owner’s details",
          until(a.landlord_contact_until),
        ]);
      rows.push([
        "Who the owner is",
        "RabbitNest has not checked that this is who they say they are.",
      ]);
      if (placeholderContact(a.landlord_withdrawn_at))
        rows.push([
          "The owner’s email address",
          `That address is a placeholder, not a mailbox, and nothing sent to it can arrive. This owner took their name and email address off RabbitNest. The messages on this viewing still reach them, ${stillSeesYou(profile)}`,
        ]);
    } else if (a.landlord_contact_withdrawn_reason === "retention_elapsed") {
      rows.push([
        "The owner’s details",
        "RabbitNest stopped showing you their name and email 30 days after this viewing ended.",
      ]);
    } else {
      rows.push([
        "The owner’s details",
        "Withdrawn when this viewing was cancelled.",
      ]);
    }
  }
  if (profile?.role === "student") {
    if (a.status === "cancelled")
      rows.push([
        "Your details",
        "No longer shown to the owner of this listing.",
      ]);
    else if (a.student_contact_withdrawn_reason === "retention_elapsed")
      rows.push([
        "Your details",
        "RabbitNest stopped showing the owner your name and email 30 days after this viewing ended.",
      ]);
  }
  /* THE ARM THAT WAS NEVER WRITTEN, and the asymmetry is in the data and not
     in the product's behaviour. 019's my_appointments() builds the two sides
     out of one expression: student_contact_withdrawn_reason and
     landlord_contact_withdrawn_reason are the same CASE with the same inputs,
     both sent to both readers, and 008's contact_open() withdraws the two
     names together. So when a viewing is cancelled or its 30 days run out,
     the student was told on her own card what had happened to HER details and
     the owner was told only what had happened to HERS. One role left less
     informed than the other about the same event, on the same page, with the
     answer already in the payload.

     No new field, no new grant, no new request, and no new voice: the two
     sentences are the student's own two sentences four lines above with the
     other party's noun put in, which is the same way 019 built the landlord
     half of my_appointments() out of the student half. On a server that has
     not run 008 the reason is absent, neither arm fires, and the card reads
     exactly what it read before. */
  if (profile?.role === "landlord") {
    if (a.status === "cancelled")
      rows.push([
        "Your details",
        "No longer shown to the student who booked this viewing.",
      ]);
    else if (a.landlord_contact_withdrawn_reason === "retention_elapsed")
      rows.push([
        "Your details",
        "RabbitNest stopped showing the student your name and email 30 days after this viewing ended.",
      ]);
  }
  return rows;
}
export function Bookings() {
  const { profile } = useAuth();
  const [params] = useSearchParams();
  const { data, error, loading, reload } = useLoad(
    () => configured ? api<Appointment[]>("/bookings") : Promise.resolve([]),
    [],
  );
  const [tab, setTab] = useState("upcoming"),
    [pending, setPending] = useState(""),
    [busy, setBusy] = useState(false),
    [actionError, setActionError] = useState(""),
    [actionDone, setActionDone] = useState("");
  /* Measured, not guessed: pressing Enter on "Cancel viewing" unmounts the
     button that had focus, so document.activeElement became <body> and the
     "Yes, cancel" button was the 20th of 32 focusable things in the document.
     Someone cancelling without a mouse had to tab to it from the top of the
     page, and nothing announced that the question had appeared. Moving focus
     to the question restores the place and reads it out. The prompt is a <p>
     with tabIndex -1, which the focus-visible rules in styles.css do not
     select (they list button, a, input, select, textarea, summary), so no ring
     is drawn and no stylesheet changes. The same -1 pattern is already on the
     booking panel in public-pages.tsx. */
  const confirmPrompt = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (pending) confirmPrompt.current?.focus();
  }, [pending]);
  /* an earlier change, and measured the same way the prompt above was. Eight rounds
     argued about whether the sentence below is ANNOUNCED and none checked
     whether it was ON SCREEN. It was not: at 375x812, cancelling the second of
     two upcoming viewings left the notice at getBoundingClientRect().top =
     -281 with scrollY 690, so a sighted student pressed the button that calls
     off a viewing at a stranger's address and saw nothing happen at all, while
     document.activeElement fell to <body>. Moving focus to the notice is one
     change that serves both readers: the browser scrolls a focused element
     into view, and focus is the reliable channel for the spoken half where a
     live region inserted with its text already inside it is not. Same path
     serves the owner's "Mark completed". The ring this would draw is handled
     by the one stylesheet rule an earlier change disclosed, now extended to cover
     .notice as well; see styles.css. */
  const doneNotice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (actionDone) doneNotice.current?.focus();
  }, [actionDone]);
  async function action(id: string, type: string) {
    setBusy(true);
    setActionError("");
    setActionDone("");
    try {
      await api(`/bookings/${id}/${type}`, { method: "PATCH" });
      setPending("");
      /* A failed cancellation already announced itself, because <Notice error>
         is role="alert"; a successful one announced nothing. Measured: after
         confirming, the card left the Upcoming list, focus was on <body>, and
         the page held zero live regions, so the most consequential action in
         the product reported itself to nobody. <Notice> is role="status" and
         is already styled; this adds no class and no rule. */
      setActionDone(
        type === "cancel"
          ? "This viewing is cancelled. You can find it under Past & cancelled."
          : "This viewing is marked completed. You can find it under Past & cancelled.",
      );
      reload();
    } catch (e) {
      setActionError(message(e));
    } finally {
      setBusy(false);
    }
  }
  /* The same question the pill asks, asked through the same function, so the
     two cannot drift apart: everything in "Past & cancelled" is cancelled,
     completed, or confirmed-and-ended, and `ended` is exactly the third. */
  const filtered = data?.filter((a) =>
    tab === "upcoming"
      ? a.status === "confirmed" && !hasEnded(a)
      : a.status !== "confirmed" || hasEnded(a),
  );
  return (
    <div className="v7-page">
      <div className="page v7-bookings-content">
      {configured && <DashboardNav />}
      <p className="v7-label">Your viewing schedule</p>
      {/* This branched on role: "Your appointments." for a
          landlord and "My Appointment" for a student, one page, one heading
          slot, two names. The landlord's wording is the one kept, because the
          settled identity sentence calls this "your appointments page". */}
      <h1>Your appointments.</h1>
      <p className="subtitle">
        {configured
          ? `All times shown in ${profile?.preferred_timezone || "America/Toronto"}.`
          : "Your upcoming and past viewing appointments will appear here."}
      </p>
      {configured && params.has("booked") && (
        <Notice>
          {/* This said "The landlord" ninety-two lines above a
              card that labels the same person "Owner:". Across the four files
              a student reads, this file, public-pages, thread-page and
              notices-page, the word is "owner" twenty-six times and
              "landlord" was five, of which three were a landlord being
              addressed or the role being named and two were this and the
              no-reviews line in public-pages. Changing those two makes an
              almost universal rule exceptionless rather than inventing one:
              the person is "the owner" when a student is being addressed and
              "a landlord" where the role itself is the subject. */}
          Your viewing is confirmed and saved. The owner can see this same
          reservation in their dashboard.
        </Notice>
      )}
      <div className="tabs">
        {["upcoming", "past"].map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t === "upcoming" ? "Upcoming" : "Past & cancelled"}
          </button>
        ))}
      </div>
      {actionError && <Notice error>{actionError}</Notice>}
      {actionDone && <Notice landing={doneNotice}>{actionDone}</Notice>}
      <div className="motion-content" key={tab}>
      {loading ? (
        <Loading />
      ) : error ? (
        <Notice error>{error}</Notice>
      ) : filtered?.length ? (
        <div className="appointment-list">
          {/* an earlier change recorded that this <article> had no
              accessible name, so a reader jumping by element heard a run of
              text and nothing saying which viewing it was: role article,
              aria-label null. It is named now by pointing at the two things
              already on the card that tell them apart, the listing's name and
              when it is. aria-labelledby and not aria-label on purpose: it
              introduces not one new word, so there is no second copy of the
              title or the date to drift from the first and nothing new to
              translate, and the name changes when the card does. */}
          {filtered.map((a) => (
            <article
              className="appointment-card"
              key={a.id}
              aria-labelledby={`appointment-${a.id}-home appointment-${a.id}-when`}
            >
              <div className="appointment-icon">
                {a.viewing_type === "virtual" ? <Video /> : <MapPin />}
              </div>
              <div className="appointment-info">
                <p>
                  <span className={`tag ${pillState(a)}`}>{pillState(a)}</span>{" "}
                  {whatHappened(a, profile)}
                </p>
                <h2 className="card-title" id={`appointment-${a.id}-home`}>
                  <Link to={`/properties/${a.property_id}`}>{a.title}</Link>
                </h2>
                <p id={`appointment-${a.id}-when`}>
                  {timeRange(
                    a.start_time,
                    a.end_time,
                    profile!.preferred_timezone,
                  )}
                </p>
                <p>
                  {a.viewing_type === "virtual" ? "Virtual viewing" : a.address}
                </p>
                {a.current_title &&
                  (a.current_title !== a.title ||
                    a.current_address !== a.address) && (
                    <p className="muted">
                      {profile?.role === "landlord"
                        ? "You have edited this listing since it was booked. The appointment keeps what it said at the time."
                        : "The owner has edited this listing since you booked. Your appointment is for the home as described above."}
                    </p>
                  )}
                {profile?.role === "landlord" && a.student_name && (
                  <p className="appointment-contact">
                    Student: {a.student_name}
                    <br />
                    {a.student_email}
                  </p>
                )}
                {/* The mirror of the block above, and the thing four rounds
                    left out: she is being sent to an address to meet a person,
                    and until now the product told her only the address. Guarded
                    on the key being present rather than on its value, because a
                    server that has not run 009 sends no landlord fields at all
                    and must not be made to look like one that withdrew them.
                    The name and the email address go on separate lines:
                    measured at 375px, a 54-character email painted 316px of
                    text inside a 289px paragraph, because nothing on this card
                    set overflow-wrap. */}
                {profile?.role === "student" &&
                  "landlord_contact_withdrawn" in a &&
                  a.landlord_name && (
                    <p className="appointment-contact">
                      Owner: {a.landlord_name}
                      <br />
                      {a.landlord_email}
                    </p>
                  )}
                {contactRows(a, profile).length > 0 && (
                  <dl className="appointment-details">
                    {contactRows(a, profile).map(([term, detail]) => (
                      <div key={term}>
                        <dt>{term}</dt>
                        <dd>{detail}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {a.meeting_url && a.status !== "cancelled" && (
                  <a
                    className="text-link"
                    href={a.meeting_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open meeting link <ArrowRight size={16} />
                  </a>
                )}
                {a.viewing_type === "virtual" &&
                  !a.meeting_url &&
                  a.status === "confirmed" && (
                    <p className="muted">
                      No meeting link was attached to this viewing.
                    </p>
                  )}
                {/* The thing twelve migrations left out: a way to tell the
                    other person anything at all. Only while the viewing's
                    contact window is open, which is the same condition the two
                    names above are shown under, read off the SAME field rather
                    than recomputed here: a card whose names have been withdrawn
                    offers no link, because 013's gate would refuse it and a
                    link that leads to a refusal is worse than no link.

                    Guarded on the 009 field being PRESENT, like the owner block
                    above, so a server that has not run 009 is not made to look
                    like one that withdrew them. On a server that has not run
                    013 the link appears and the page it leads to says the
                    request failed, which is the same discount every migration
                    since 007 carries and is on ROUND-SPEAK.md's fault list.

                    Measured cost at 375px, disclosed in ROUND-SPEAK.md: one
                    line, on upcoming cards only. */}
                {"landlord_contact_withdrawn" in a &&
                  a.landlord_contact_withdrawn === false && (
                    <Link
                      className="text-link"
                      id={`appointment-${a.id}-messages`}
                      aria-labelledby={`appointment-${a.id}-messages appointment-${a.id}-home`}
                      to={`/bookings/${a.id}/messages`}
                    >
                      Messages about this viewing
                    </Link>
                  )}
                {/* The thing nine rounds left out: somewhere to say that
                    something went wrong. On every card and in every state,
                    because a person can be frightened by a viewing that was
                    cancelled and by one that ended three weeks ago. It is one
                    link and no control, and it says what it leads to rather
                    than "Report", which would imply a recipient: the page
                    itself says nobody reads it, above the box. The booking and
                    the listing are carried so the note can be kept beside the
                    viewing it is about. Measured cost at 375px, disclosed in
                    ROUND-WITHDRAW.md: this adds one line to the card. */}
                {/* Both links below read identically on every card, so a
                    reader listing the links on a page with three viewings hears
                    "Messages about this viewing" three times and cannot tell
                    which viewing any of them is. Named by pointing at the link's
                    own text and then at the card's own <h2>, the same <h2> the
                    card's own name already borrows. Measured in Chrome at
                    375px on the real card: 449.49px with these attributes and
                    449.49px with them stripped out of the live DOM, so the cost
                    is zero pixels, which is what the round before this one
                    spent itself buying back. An
                    aria-label would also cost zero pixels, and it was rejected
                    for the reason an earlier change rejected it on the card itself:
                    it would hand-type a second copy of the home's title that can
                    drift from the first and has to be translated separately.
                    aria-labelledby copies nothing and follows the title when
                    the owner edits it. */}
                <Link
                  className="text-link"
                  id={`appointment-${a.id}-report`}
                  aria-labelledby={`appointment-${a.id}-report appointment-${a.id}-home`}
                  to={`/report?booking=${a.id}&property=${a.property_id}`}
                >
                  Write down what happened at this viewing
                </Link>
              </div>
              {/* Rendered only when it holds a control. On a phone
                  .appointment-actions carries a border-top, so on every past or
                  cancelled card it drew a hairline under an empty box: visible
                  in copy-evidence/02 before this round touched anything, and it
                  is the 21px the quiet tier below needed. */}
              {(canCancel(a) || canComplete(a, profile)) && (
              <div className="appointment-actions">
                {canCancel(a) &&
                  (pending === a.id ? (
                    <>
                      <p ref={confirmPrompt} tabIndex={-1}>
                        Cancel this viewing?
                      </p>
                      {/* The booking step discloses its own
                          consequence in full before the button, at
                          public-pages.tsx's `.confirmation`, and this step
                          disclosed nothing at all. Measured, not read off a
                          page: a probe booked a viewing on the real local
                          stack, both parties wrote one message each (two rows,
                          two senders), the STUDENT cancelled, and the thread
                          was zero rows afterwards, his message with hers.
                          014_booking_messages.sql:347 is the delete, inside
                          cancel_booking() itself.

                          "removes" rather than "deletes" because that is
                          already the product's word for this exact event, on
                          thread-page.tsx, and 013's header explains the choice;
                          inventing a second word for one mechanism is the
                          defect the round before this one spent itself fixing.
                          "stops showing" for the details, never a word of
                          removal: that distinction is settled and is 009's.

                          No new stylesheet rule: styles.css is byte-identical
                          this round. `.muted` is the class the booking step's
                          disclosure uses, and MEASURED HERE it buys nothing
                          visual: inside .appointment-actions this paragraph
                          computes rgb(208,216,230) 12px weight 400 and so does
                          the "Cancel this viewing?" question above it, to the
                          character. It is another of the no-ops an earlier change
                          found in .appointment-card, and the class is kept
                          only so the two disclosures stay the same kind of
                          thing in the source. Contrast against the card's
                          rgb(27,43,73) is 9.84:1, measured, so nothing here
                          leans on the four contrast rules or changes them.
                          That both the question and its consequence render at
                          12px is the owner's type scale and is reported in
                          ROUND-DISCLOSE.md rather than altered. */}
                      <p className="muted">
                        Cancelling removes every message about this viewing,
                        yours and theirs, and stops showing each of you the
                        other&rsquo;s name and email.
                      </p>
                      <button
                        className="button danger"
                        disabled={busy}
                        onClick={() => action(a.id, "cancel")}
                      >
                        Yes, cancel
                      </button>
                      <button
                        className="text-button"
                        onClick={() => setPending("")}
                        disabled={busy}
                      >
                        Keep viewing
                      </button>
                    </>
                  ) : (
                    <button
                      className="text-button"
                      onClick={() => setPending(a.id)}
                    >
                      Cancel viewing
                    </button>
                  ))}
                {canComplete(a, profile) && (
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => action(a.id, "complete")}
                    >
                      Mark completed
                    </button>
                  )}
              </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title={
            tab === "upcoming"
              ? "No upcoming viewings yet."
              : "No viewing history yet."
          }
          link={profile?.role === "landlord" ? "/listings" : "/map"}
          label={
            profile?.role === "landlord" ? "Manage listings" : "Explore rentals"
          }
        >
          {/* The link and the label above are branched on role
              and this sentence was not, so an empty appointments page told a
              landlord to "Choose a rental and book a viewing", which
              book_viewing() in 005 refuses him outright: "Student account
              required", errcode 42501. Half a role branch is how a slice
              leaves a contradiction behind. The landlord's sentence is not
              new words: it is the one this same Empty already shows him on
              the dashboard at line 273, so the two empty states he can reach
              now say the same thing. */}
          {!configured
            ? "Explore a rental on the map and try its viewing flow. Your preview choices are not saved."
            : profile?.role === "landlord"
              ? "Add viewing availability to your properties to let students reserve a time."
              : "Choose a rental and book a viewing to add it to your schedule."}
        </Empty>
      )}
      </div>
      </div>
    </div>
  );
}
export function Saved() {
  const { data, error, loading, reload } = useLoad(
    () => api<{ property_id: string; properties: Property | null }[]>("/saved"),
    [],
  );
  return (
    <div className="page">
      <DashboardNav />
      <h1>Your saved homes.</h1>
      <p className="subtitle">Save homes to compare before you book a viewing.</p>
      {loading ? (
        <Loading />
      ) : error ? (
        <Notice error>{error}</Notice>
      ) : data?.some((s) => s.properties) ? (
        <div className="property-grid">
          {data
            .filter((s) => s.properties)
            .map((s) => (
              <PropertyCard
                key={s.property_id}
                property={s.properties!}
                saved
                onSave={reload}
              />
            ))}
        </div>
      ) : (
        <Empty
          title="No saved homes yet."
          link="/browse"
          label="Browse rentals"
        >
          Save a rental to compare later.
        </Empty>
      )}
    </div>
  );
}
/* THE PROCEDURE, ON THE SCREEN. Five rounds designed pseudonymisation and
   none of them made it runnable, so /privacy said "it is not built yet" to
   everyone who read it. 013_pseudonymise.sql builds it and this is where a
   person runs it, with their own token, through the ordinary anon key: there
   is no operator in this product to run it for them.

   THE WORD. Everything else in RabbitNest WITHDRAWS: the product stops showing
   a name and the row keeps it. This is the one act that genuinely overwrites
   something, so it is the one place that says so, and it still does not say
   deletion, because the row stays, every booking stays, the account log stays,
   and the sign-in system underneath keeps the real address where no part of
   this product can reach it. The page says all four.

   WHAT IT SHOWS AFTERWARDS. The function answers the row before and after and
   the counts of what survived, and the page prints them. A procedure that
   claims to have run should be able to show what it did, to the person it was
   done for, on their own screen. */
const withdrawalSummary = (r: Withdrawal) =>
  r.already
    ? "Your name and email were already replaced with placeholders."
    : `Your name now reads \u201c${r.after?.full_name}\u201d and your email address is \u201c${r.after?.email}\u201d. Nothing was taken away: ${r.bookings_kept} of your bookings, ${r.properties_kept} of your listings, ${r.notices_kept} of your notices, ${r.account_events_kept} entries in your record and ${r.reports_kept} of your own notes are all still there.`;
/* THE PHOTOGRAPHS, said separately and only when there were any, because it is
   the one sentence on this page about something that was really removed rather
   than kept. A photograph's file can be opened by anyone holding its address
   and the address does not expire, so a count that was wrong in the
   comfortable direction would be the worst sentence on the page. The route
   counts what the storage gave up and what it kept, and both numbers are said.
   An active listing's photographs are not touched at all: withdrawing a name
   is not retiring a listing, and /privacy says the same thing in the same
   words. Nothing is printed on a server that has not run 020. */
const photographSummary = (r: Withdrawal) => {
  const gone = r.photographs_removed ?? 0,
    kept = r.photographs_kept ?? 0;
  if (!gone && !kept) return "";
  const one = (n: number) => (n === 1 ? "photograph" : "photographs");
  return (
    `${gone ? `${gone} ${one(gone)} from the listings you had already taken off the site ${gone === 1 ? "was" : "were"} removed from storage.` : ""}` +
    `${gone && kept ? " " : ""}` +
    `${kept ? `${kept} ${one(kept)} could not be removed and ${kept === 1 ? "is" : "are"} still there, so ${kept === 1 ? "it is" : "they are"} still on the listing with a Remove button.` : ""}` +
    " Photographs on a listing that is still on the site were not touched."
  );
};

export function ProfileSettings() {
  const { profile, refresh } = useAuth();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [asking, setAsking] = useState(false),
    [withdrawError, setWithdrawError] = useState(""),
    [withdrawn, setWithdrawn] = useState<Withdrawal | null>(null);
  const question = useAskedInPlace<HTMLParagraphElement>(asking ? "withdraw" : "");
  const landing = useLanding(Boolean(withdrawn));
  async function withdraw() {
    setBusy(true);
    setWithdrawError("");
    try {
      const r = await api<Withdrawal>("/profile/withdraw", { method: "POST" });
      setWithdrawn(r);
      setAsking(false);
      await refresh();
    } catch (e) {
      setWithdrawError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const zones = Intl.supportedValuesOf("timeZone");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    const f = new FormData(e.currentTarget);
    try {
      await api<Profile>("/profile", {
        method: "PATCH",
        body: JSON.stringify(Object.fromEntries(f)),
      });
      await refresh();
      setSuccess(
        "Your profile is updated. All viewing times use your selected time zone.",
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <DashboardNav />
      <div className="narrow left">
        <p className="eyebrow">MAKE YOURSELF AT HOME</p>
        <h1>Your profile.</h1>
        <form className="form-stack panel" onSubmit={submit}>
          <label>
            Full name
            <input
              name="full_name"
              defaultValue={profile?.full_name}
              required
              maxLength={100}
            />
          </label>
          <label>
            Email address
            <input value={profile?.email || ""} disabled />
            {/* TASK 3's one hit, and it is adjacent to the question rather
                than an answer to it: nothing else in the product offers the
                placeholder to anybody AS A CONTACT. There is no mailto: in
                this codebase and three tests pin its absence, no mailer of any
                kind is installed, and the only email address that ever leaves
                the database for another person's screen is the pair of fields
                in my_appointments(), which is the card an earlier change disclosed.
                Every notification body carries a name and a POINTER, "their
                name and email are on your appointments page", never an
                address.

                What this field does instead is misdescribe where the value
                came from. Measured, not quoted: 012 writes public.profiles
                and never touches auth.users, so after withdrawal this input
                shows the placeholder while the address the person signs in
                with is unchanged, and the panel lower down this same page
                tells them in so many words that the same email address still
                signs them in. The help text said that value was the account
                email from Supabase Auth, which is the one thing it is not.
                Keyed on withdrawn_at, which is on the person's own profile
                row, is sent by the server and cannot be typed back by a
                client. The unwithdrawn sentence is unchanged. */}
            <small>
              {profile?.withdrawn_at
                ? "This is the placeholder RabbitNest shows in place of your email address, and nothing sent to it can arrive. The address you sign in with has not changed."
                : "Your account email is managed by Supabase Auth."}
            </small>
          </label>
          <label>
            Account type
            <input value={profile?.role || ""} disabled />
          </label>
          <label>
            Preferred time zone
            <select
              name="preferred_timezone"
              defaultValue={profile?.preferred_timezone}
            >
              {Array.from(
                new Set(["UTC", profile!.preferred_timezone, ...zones]),
              ).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <small>
              Bookings are stored in UTC and displayed in this time zone.
            </small>
          </label>
          {error && <Notice error>{error}</Notice>}
          {success && <Notice>{success}</Notice>}
          <button className="button" disabled={busy}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </form>
        <section className="panel" aria-labelledby="withdraw-title">
          <h2 id="withdraw-title">
            Replace your name and email with placeholders
          </h2>
          <p>
            RabbitNest has no delete button and if it had one it could not do
            what the word promises. What it can do is overwrite the two things
            it holds about you: your name becomes &ldquo;Withdrawn
            account&rdquo; and your email address becomes a placeholder that can
            never be written to. Almost everywhere RabbitNest showed your name,
            it shows that instead.
          </p>
          {/* CORRECTED BY RN-OVERSTATED, 30 December 2026. The sentence above
              read "Everywhere RabbitNest showed your name, it shows that
              instead", and 013_pseudonymise.sql names the exception in its own
              head, under "A HAZARD THIS PROCEDURE DOES NOT CLOSE": "a landlord
              who pseudonymises his profile still has his real name in the
              stored body of every cancellation notice he ever sent, in
              somebody else's inbox [...] This function does not rewrite those
              bodies". That is deliberate and 009 gives the reason. /privacy
              says it. This page did not, and this page is the only one with
              the button on it, so the one person deciding was the one person
              not told. For a student the old sentence was true; for an owner
              who has ever cancelled a viewing it was not. */}
          <p>
            The exception is a notice already sent. If you are an owner and you
            cancelled a viewing, the notice that told the student names you, and
            it stays in her notices: RabbitNest does not go back and rewrite
            what somebody was told at the time.
          </p>
          <p>Before you do it, six things that are true afterwards.</p>
          <ul>
            <li>
              Your bookings, your notices and your record stay exactly as they
              are. They are the other person&rsquo;s record of those viewings
              too, and your record is the proof of what RabbitNest did with your
              details.
            </li>
            <li>
              You can still sign in, with the same email address and the same
              password. The sign-in system underneath RabbitNest keeps that
              address and no part of this product can reach it. That is why
              this is not called deleting your account.
            </li>
            <li>
              If you have a viewing still to come, it stands, and the other
              person sees &ldquo;Withdrawn account&rdquo; where your name was.
              Cancel it first if you would rather they knew who was coming.
            </li>
            <li>
              The other person is shown the placeholder address where your
              email address was, and nothing sent to a placeholder can arrive.
              For a viewing that still stands, the messages on it are the only
              way they can reach you, and you still get a notice for every one.
              You also still see their name and email address, because the
              viewing is still theirs as well as yours, unless they have
              replaced theirs too.
            </li>
            <li>
              If you own listings, every one of them stays on RabbitNest
              exactly as it is, addresses and all, and a student can still book
              a viewing at one. Taking your name back is not taking your homes
              off the site. Archive each listing first if that is what you
              meant.
            </li>
            <li>
              Your own notes about what went wrong at a viewing are not changed.
              RabbitNest cannot read what you wrote in them.
            </li>
          </ul>
          <p className="muted">
            Nothing stops you typing a new name on this page afterwards. This
            replaces two fields; it does not lock you out of anything.{" "}
            <Link className="text-link" to="/privacy">
              What RabbitNest shows about you
            </Link>
          </p>
          {profile?.withdrawn_at && !withdrawn && (
            <p>
              You ran this on{" "}
              {dateOnly(profile.withdrawn_at, profile.preferred_timezone)}.
            </p>
          )}
          {withdrawError && <Notice error>{withdrawError}</Notice>}
          {withdrawn ? (
            <>
              <Notice landing={landing}>{withdrawalSummary(withdrawn)}</Notice>
              {photographSummary(withdrawn) && (
                <Notice>{photographSummary(withdrawn)}</Notice>
              )}
            </>
          ) : asking ? (
            <>
              <p ref={question} tabIndex={-1} className="asked-in-place">
                Replace your name and email address now?
              </p>
              <button
                className="button danger"
                disabled={busy}
                onClick={withdraw}
              >
                Yes, replace them
              </button>
              <button
                className="text-button"
                disabled={busy}
                onClick={() => setAsking(false)}
              >
                Keep them
              </button>
            </>
          ) : (
            <button
              id="ask-withdraw"
              className="text-button"
              onClick={() => setAsking(true)}
              disabled={busy}
            >
              Replace my name and email
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
