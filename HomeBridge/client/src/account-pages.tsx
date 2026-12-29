import { signupEmailIssue } from "./signup-email";
import { useEffect, useState, type FormEvent } from "react";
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
  useAuth,
  useLoad,
} from "./lib";
import { DashboardNav, Empty, PropertyCard } from "./components";
import type { Appointment, Property, Profile } from "../../shared/types";
export function AuthPage({ register = false }: { register?: boolean }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { session, profile } = useAuth();
  const [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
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
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || (register && seconds)) return;
    if (!supabase) {
      setError(
        "Supabase setup is required before creating accounts. Follow README.md in the source project.",
      );
      return;
    }
    setBusy(true);
    setError("");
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
      const issue = register ? signupEmailIssue(e) : null;
      if (issue && (e as {status?: number})?.status === 429) cooldown();
      setError(issue ?? message(e));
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
          {pendingEmail ? "Confirm your email." : landlord ? "Create a landlord account." : register ? "Create your RabbitNest account." : safeNext.startsWith("/bookings") ? "Sign in to manage your appointments." : "Welcome back."}
        </h2>
        <p className="muted">
          {pendingEmail ? "Open the latest confirmation link to finish signing up." : landlord ? "Get ready to publish your listing and offer viewings." : register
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
        <form className="form-stack" onSubmit={submit}>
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
            <input type="email" name="email" autoComplete="email" required />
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
            />
            {register && <small>Use at least 8 characters.</small>}
          </label>
          {error && <Notice error>{error}</Notice>}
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
    [actionError, setActionError] = useState("");
  async function action(id: string, type: string) {
    setBusy(true);
    setActionError("");
    try {
      await api(`/bookings/${id}/${type}`, { method: "PATCH" });
      setPending("");
      reload();
    } catch (e) {
      setActionError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const filtered = data?.filter((a) =>
    tab === "upcoming"
      ? a.status === "confirmed" && Date.parse(a.end_time) > Date.now()
      : a.status !== "confirmed" || Date.parse(a.end_time) <= Date.now(),
  );
  return (
    <div className="v7-page">
      <div className="page v7-bookings-content">
      {configured && <DashboardNav />}
      <p className="v7-label">Your viewing schedule</p>
      <h1>
        {profile?.role === "landlord" ? "Your appointments." : "My Appointment"}
      </h1>
      <p className="subtitle">
        {configured
          ? `All times shown in ${profile?.preferred_timezone || "America/Toronto"}.`
          : "Your upcoming and past viewing appointments will appear here."}
      </p>
      {configured && params.has("booked") && (
        <Notice>
          Your viewing is confirmed and saved. The landlord can see this same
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
      <div className="motion-content" key={tab}>
      {loading ? (
        <Loading />
      ) : error ? (
        <Notice error>{error}</Notice>
      ) : filtered?.length ? (
        <div className="appointment-list">
          {filtered.map((a) => (
            <article className="appointment-card" key={a.id}>
              <div className="appointment-icon">
                {a.viewing_type === "virtual" ? <Video /> : <MapPin />}
              </div>
              <div className="appointment-info">
                <span className={`tag ${a.status}`}>{a.status}</span>
                <h3>
                  <Link to={`/properties/${a.property_id}`}>{a.title}</Link>
                </h3>
                <p>
                  {dateTime(a.start_time, profile!.preferred_timezone)} →{" "}
                  {dateTime(a.end_time, profile!.preferred_timezone)}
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
                {profile?.role === "landlord" && (
                  <p>
                    Student: {a.student_name} · {a.student_email}
                  </p>
                )}
                {a.status === "cancelled" && a.cancelled_by && (
                  <p className="muted">
                    {a.cancelled_by === profile?.id
                      ? "You called this viewing off"
                      : profile?.role === "landlord"
                        ? "The student called this viewing off"
                        : "The owner called this viewing off"}
                    {a.cancelled_at
                      ? ` on ${dateOnly(a.cancelled_at, profile!.preferred_timezone)}.`
                      : "."}
                  </p>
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
              </div>
              <div className="appointment-actions">
                {a.status === "confirmed" &&
                  Date.parse(a.start_time) > Date.now() &&
                  (pending === a.id ? (
                    <>
                      <p>Cancel this viewing?</p>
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
                {profile?.role === "landlord" &&
                  a.status === "confirmed" &&
                  Date.parse(a.end_time) <= Date.now() && (
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => action(a.id, "complete")}
                    >
                      Mark completed
                    </button>
                  )}
              </div>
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
          {configured
            ? "Choose a rental and book a viewing to add it to your schedule."
            : "Explore a rental on the map and try its viewing flow. Your preview choices are not saved."}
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
export function ProfileSettings() {
  const { profile, refresh } = useAuth();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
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
            <small>Your account email is managed by Supabase Auth.</small>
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
      </div>
    </div>
  );
}
