import { createClient, type Session } from "@supabase/supabase-js";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Navigate, useLocation, Link } from "react-router-dom";
import type { Profile } from "../../shared/types";
import { takePendingSave } from "./pending-save";
export const configured = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY,
);
export const supabase = configured
  ? createClient(
      import.meta.env.VITE_SUPABASE_URL,
      import.meta.env.VITE_SUPABASE_ANON_KEY,
    )
  : null;
export async function api<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (!supabase)
    throw new Error(
      "Connect Supabase to use accounts and reservations. See the included setup guide.",
    );
  const {
    data: { session },
  } = await supabase.auth.getSession();
  /* A fetch that never reaches the API rejects with the BROWSER'S own
     TypeError, and `message()` hands that straight to a role="alert". On the
     served build with the API refusing connections, the sentence a student
     read was "Failed to fetch" - Chrome's wording, and "Load failed" in
     Safari, and "NetworkError when attempting to fetch resource" in Firefox.
     Nobody wrote any of them. The product already has a sentence for exactly
     this condition, four lines below, for the case where a static host answers
     the API route with the index page; it is the same outage to a reader, so
     it gets the same sentence. */
  let r: Response;
  try {
    r = await fetch(`${import.meta.env.VITE_API_URL || ""}/api${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      "RabbitNest could not reach its API. Please try again later.",
    );
  }
  if (r.headers.get("content-type")?.includes("text/html"))
    throw new Error("RabbitNest could not reach its API. Please try again later.");
  const body = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok)
    throw new Error(
      body?.error || "The server is unavailable. Please try again.",
    );
  return body as T;
}
/* THE ROOM A STUDENT PRESSED SAVE ON WHILE THEY WERE SIGNED OUT.
 *
 * `pending-save.ts` records it at the press and says why it is a store rather
 * than one more token on the owner's `next=` redirect. This is the other end.
 * It is deliberately ONE place, and it is his: the provider already loads a
 * student's saved rooms the moment their profile arrives, which is the single
 * point BOTH routes out of the sign-in form converge on, and the only point
 * the email-confirmation link converges on as well. The alternative was to
 * call it beside each `navigate(safeNext)` in the auth form, which is two call
 * sites that both read a redirect, and the footer route has no redirect to
 * read. Putting it inside his own arrival means the row exists before
 * `refreshSaved` asks for the list, so the heart and the saved list are both
 * right on the first render and nothing flashes empty.
 *
 * It claims at most one room, once, for a student who pressed the control
 * themselves. A refusal is not retried and not re-remembered: the student is
 * then exactly where the product left them before this change, with a list
 * they can fill by pressing the heart that is already in front of them.
 */
export async function claimPendingSave(): Promise<string | null> {
  const id = takePendingSave();
  if (!id) return null;
  try {
    await api(`/saved/${id}`, { method: "POST" });
    return id;
  } catch {
    return null;
  }
}
const AuthContext = createContext<{
  session: Session | null;
  recovering: boolean;
  profile: Profile | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  savedIds: string[];
  refreshSaved: () => Promise<void>;
}>({
  session: null,
  recovering: false,
  profile: null,
  loading: true,
  error: "",
  refresh: async () => {},
  savedIds: [],
  refreshSaved: async () => {},
});
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null),
    [profile, setProfile] = useState<Profile | null>(null),
    [loading, setLoading] = useState(configured),
    [error, setError] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  async function refreshSaved() {
    const rows = await api<{ property_id: string }[]>("/saved");
    setSavedIds(rows.map((r) => r.property_id));
  }
  useEffect(() => {
    setSavedIds([]);
    if (profile?.role !== "student") return;
    claimPendingSave().then(() => refreshSaved().catch(() => {}));
  }, [profile?.id]);
  async function refresh() {
    try {
      setProfile(await api<Profile>("/profile"));
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }
  useEffect(() => {
    if (!supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY" && s && window.location.pathname === "/reset-password")
        setRecovering(true);
      if (!s) {
        setRecovering(false);
        setProfile(null);
        setLoading(false);
        setError("");
      }
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    let active = true;
    if (!session) return;
    setLoading(true);
    api<Profile>("/profile")
      .then((p) => {
        if (active) {
          setProfile(p);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(message(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session?.access_token]);
  return (
    <AuthContext.Provider
      value={{
        session,
        recovering,
        profile,
        loading,
        error,
        refresh,
        savedIds,
        refreshSaved,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
export function Protected({
  children,
  role,
}: {
  children: ReactNode;
  role?: string;
}) {
  const { session, profile, loading, error, refresh } = useAuth();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!session)
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  if (error)
    return (
      <div className="page narrow">
        <Notice error>{error}</Notice>
        <button className="button" onClick={refresh}>
          Retry connection
        </button>
        <button
          className="text-button"
          onClick={() => supabase?.auth.signOut()}
        >
          Log out
        </button>
      </div>
    );
  if (role && profile?.role !== role)
    return (
      <div className="page narrow">
        <h1>This page is for {role}s.</h1>
        <Link className="button" to="/dashboard">
          Go to dashboard
        </Link>
      </div>
    );
  return <>{children}</>;
}
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong.";
export const money = (v: number) =>
  new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  }).format(v);
export const dateTime = (v: string, tz: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(v));
/* One viewing, one date. Measured at 375px on 28 December 2026 against the
   real local stack: `${dateTime(start)} → ${dateTime(end)}` printed
   "Dec 29, 2026, 11:25 p.m. EST → Dec 29, 2026, 11:55 p.m. EST", which is the
   same date and the same zone twice, and it wrapped to two lines, 41px. The
   half-hour slot this product books cannot straddle a day in all but the
   rarest case, so the second date was noise on every card the product can
   show. Saying it once is 20px back on every appointment card in every state
   on both sides, and it removes a repetition rather than a disclosure: no fact
   leaves the card.

   A viewing that DOES cross midnight in the reader's own timezone, which
   nothing stops an owner publishing, falls back to the two full stamps,
   because then the second date is a fact and not an echo. The day is compared
   in the reader's timezone, not in UTC, using the formatter's own parts: a
   viewing that crosses midnight in Toronto and not in UTC must still read as
   two days to a reader in Toronto.

   AND THE ZONE IS SAID ONCE TOO, which this function got wrong on its first
   try: `${dateTime(start)} → ${clock(end)}` rendered
   "Dec 29, 2026, 11:25 p.m. EST → 11:55 p.m. EST" in the browser, which is a
   round meant to stop things being said twice saying EST twice. The zone
   governs both ends of a range, so it goes at the end of the range, once. */
export const timeRange = (start: string, end: string, tz: string) => {
  const day = (v: string) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(v));
  if (day(start) !== day(end))
    return `${dateTime(start, tz)} → ${dateTime(end, tz)}`;
  const clock = (v: string, zone: boolean) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      hour: "numeric",
      minute: "2-digit",
      ...(zone ? { timeZoneName: "short" as const } : {}),
    }).format(new Date(v));
  return `${dateOnly(start, tz)}, ${clock(start, false)} → ${clock(end, true)}`;
};
// For something that happened on a day, where the minute it happened is noise.
export const dateOnly = (v: string, tz: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(v));
// For a month, where the day is both noise and more than the reader should be
// told. member_since is already the first of a month, so the day is not real
// and printing it would invent precision the database deliberately dropped.
// No timezone argument: a month boundary shifted by a few hours is not a fact
// anybody acts on, and asking for one here would mean asking an unsigned-in
// visitor for a preference they have not set.
export const monthOnly = (v: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(v));
/* `landing` is opt-in and off everywhere it is not passed, so the eighteen
   other <Notice> calls in this app render exactly the byte they rendered
   before. A caller that passes a ref is saying this notice is somewhere a
   person has to be taken, not merely somewhere text appeared: it gets
   tabIndex -1 so focus can be moved to it, which scrolls it into view for a
   sighted reader and puts a screen reader on it. Measured, not reasoned:
   an earlier change found the cancellation notice rendering at top -281 in an 812px
   viewport with focus on <body>, so the one sentence confirming the most
   consequential action in the product was off the top of the screen and
   nothing scrolled to it. */
export function Notice({
  children,
  error = false,
  landing,
  // An id so a field that failed can point at this sentence with
  // aria-describedby. Optional, and every existing caller leaves it out, so
  // the notice renders exactly as it did: no id attribute, no new rule, no
  // pixel. A notice nothing refers to does not need a name to be found.
  id,
}: {
  children: ReactNode;
  error?: boolean;
  landing?: RefObject<HTMLDivElement | null>;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={`notice ${error ? "error" : ""}`}
      role={error ? "alert" : "status"}
      ref={landing}
      tabIndex={landing ? -1 : undefined}
    >
      {children}
    </div>
  );
}
/* A question asked in place of the button that opened it unmounts that button,
   and focus falls to <body>. This puts focus on the question, and on "no" puts
   it back on the button, which carries id={`ask-${asking}`}. */
export function useAskedInPlace<T extends HTMLElement>(asking: string) {
  const question = useRef<T>(null);
  const last = useRef("");
  useEffect(() => {
    if (asking) question.current?.focus();
    else if (last.current) document.getElementById(`ask-${last.current}`)?.focus();
    last.current = asking;
  }, [asking]);
  return question;
}
/* The other half: when the answer was "yes", the sentence saying it happened
   takes focus. Call it after useAskedInPlace, so that it has the last word. */
export function useLanding(done: boolean) {
  const landing = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (done) landing.current?.focus();
  }, [done]);
  return landing;
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <span className="spinner" />
      Loading RabbitNest…
    </div>
  );
}
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    loader()
      .then((v) => {
        if (active) setData(v);
      })
      .catch((e) => {
        if (active) setError(message(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [...deps, version]);
  return { data, error, loading, reload: () => setVersion((v) => v + 1) };
}
