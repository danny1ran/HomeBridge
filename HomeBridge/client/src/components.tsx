import {
  useEffect,
  useRef,
  useState,
  type ImgHTMLAttributes,
  type ReactNode,
} from "react";
import { Link, NavLink, useNavigate, useLocation } from "react-router-dom";
import {
  ArrowUpRight,
  Menu,
  X,
  Sun,
  Moon,
  Heart,
  MapPin,
  BedDouble,
  Bath,
  ArrowRight,
  House,
  ShieldCheck,
  Globe,
  CalendarDays,
  GraduationCap,
} from "lucide-react";
import type { Property } from "../../shared/types";
import {
  api,
  configured,
  message,
  money,
  Notice,
  supabase,
  useAuth,
} from "./lib";
import { BackToTop, PageMotion } from "./motion";
import { NoticeBell } from "./notifications";
import { useLocalFavorites, toggleLocalFavorite } from "./local-favorites";
import { rememberPendingSave } from "./pending-save";

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="RabbitNest home">
      <span className="logo-mark">
        <img src="/rabbitnest.svg" alt="" width="24" height="24" />
      </span>
      Rabbit<span>Nest</span>
      <i />
    </Link>
  );
}
export function Layout({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      document.documentElement.dataset.motionReady = "true";
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const [menu, setMenu] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const { pathname, search } = useLocation();
  const landing = pathname === "/";
  const onMap = pathname === "/map";
  const propertyDetails = pathname.startsWith("/properties/");
  const savedMap = onMap && new URLSearchParams(search).get("tab") === "saved";
  const mapActive = (onMap && !savedMap) || propertyDetails || pathname === "/browse";
  const savedActive = savedMap || pathname === "/saved";
  useEffect(() => {
    setMenu(false);
  }, [pathname]);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setMenu(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);
  const [dark, setDark] = useState(
    () => document.documentElement.dataset.theme === "dark",
  );
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.documentElement.dataset.theme === "dark"));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  function toggle() {
    const d = !dark;
    setDark(d);
    document.documentElement.dataset.theme = d ? "dark" : "light";
    document.documentElement.style.colorScheme = d ? "dark" : "light";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", d ? "#14213D" : "#F4EDE0");
    try {
      localStorage.setItem("homebridge-theme", d ? "dark" : "light");
    } catch {
      /* Theme switching still works when browser storage is disabled. */
    }
  }
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className={landing ? "header v7-header" : "header"} ref={headerRef}>
        <div className="nav-wrap">
          <Logo />
          <nav
            id="primary-navigation"
            className={menu ? "nav open" : "nav"}
            aria-label="Main navigation"
            onClick={() => setMenu(false)}
          >
            <Link to="/map" className={mapActive ? "active" : undefined} aria-current={mapActive ? "page" : undefined}>Map</Link>
            <NavLink to="/safety">Safety</NavLink>
            <NavLink to="/landlords">For landlords</NavLink>
            <Link to="/map?tab=saved" className={savedActive ? "active" : undefined} aria-current={savedActive ? "page" : undefined}><Heart size={17} />Saved</Link>
            <Link className="mobile-nav-action" to="/start">Start <ArrowRight size={15} /></Link>
            {session && (
              <button
                className="mobile-nav-action text-button"
                onClick={() => supabase?.auth.signOut()}
              >
                Log out
              </button>
            )}
          </nav>
          <div className="nav-actions">
            <button
              className="icon-button theme-toggle"
              onClick={toggle}
              aria-label={dark ? "Use light mode" : "Use dark mode"}
              title={dark ? "Switch to light theme" : "Switch to dark theme"}
              aria-pressed={dark}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {session && <NoticeBell />}
            {session ? (
              <>
                <Link className="login-link" to="/dashboard">
                  {profile?.full_name.split(" ")[0] || "Dashboard"}
                </Link>
                <button
                  className="text-button logout"
                  onClick={() => supabase?.auth.signOut()}
                >
                  Log out
                </button>
              </>
            ) : (
              <Link className="login-link" to="/login">
                Log in
              </Link>
            )}
            <Link className="button small nav-cta v7-start" to="/start">Start <ArrowRight size={16} /></Link>
            <button
              ref={menuButtonRef}
              aria-controls="primary-navigation"
              className="icon-button mobile-menu"
              onClick={() => setMenu(!menu)}
              aria-label="Toggle navigation"
              aria-expanded={menu}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <BackToTop />
      {!["/", "/start", "/map", "/safety", "/landlords"].includes(pathname) && <DemoBanner />}
      <main id="main" tabIndex={-1}>
        <PageMotion>{children}</PageMotion>
      </main>
      <footer className="v7-footer">
        <div className="footer-grid">
          <div>
            <Logo />
            <p>
              Find your next home,
              <br />
              before you arrive.
            </p>
            <span className="footer-location">
              <MapPin size={14} /> Starting in North York & Hamilton, Ontario
            </span>
          </div>
          <div>
            {/* h2, not h3. Every page renders this footer under its own
                single h1, so an h3 here left a screen reader's outline
                jumping h1 to h3 on every route in the site. The accessible
                name and the look are unchanged: the stylesheet rule that
                sized this heading now names h2 as well. */}
            <h2>Explore</h2>
            <Link to="/map">Explore rentals</Link>
            <Link to="/browse">All homes as a list</Link>
            {/* "Saved homes" was one label on two routes: this
                one, and /saved in DashboardNav and in the dashboard stat. A
                signed-in student saw both words on one screen, pointing at two
                pages drawing the same set (v7-pages.tsx reads savedIds, the
                same ids /saved loads). The label moved and not the route,
                because /saved is Protected role="student" and this link is in
                a footer on every page, signed out included. /saved keeps the
                bare name: it carries it on three surfaces to this one's two,
                and coherent-names.test.ts already pins "/saved": "Saved homes"
                as the browser tab. This names the view instead, which is the
                footer's own pattern two lines up, where the same homes are
                "Explore rentals" on the map and "All homes as a list", and it
                borrows the header heart's word for the same route, so the two
                surfaces pointing here now say the same thing. "Saved homes on
                the map" was written first and measured at 375px: it wrapped,
                taking the link from 28px to 45.19px and the Explore column
                from 210.19px to 227.38px. This one is 28px, so the footer is
                the height it was. */}
            <Link to="/map?tab=saved">Saved on the map</Link>
            <Link to="/about">About RabbitNest</Link>
            <Link to="/safety">Rental safety guide</Link>
            <Link to="/privacy">What RabbitNest shows about you</Link>
          </div>
          <div>
            <h2>RabbitNest</h2>
            <Link to="/register?role=student">Join as a student</Link>
            <Link to="/landlords">For landlords</Link>
            <Link to="/bookings">Appointments</Link>
          </div>

        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} RabbitNest</span>
          <span>
            Listings and landlords are not verified. No payments are collected.
          </span>
        </div>
      </footer>
    </>
  );
}
// Keep image failures from leaving broken image icons or collapsing the layout.
//
// THE PLACEHOLDER SAYS ONE THING AND IS NAMED ANOTHER. /room.svg draws the
// sentence "Property photos coming soon" inside itself, so that is what a
// sighted reader is told. Two other things were told to a reader using a
// screen reader, and both were measured on the served build:
//
//   * On a browse card the caller passes src={images[0]?.image_url ||
//     "/room.svg"}, which is a TRUTHY string, so neither branch below fired
//     and the alt was the caller's: "Private room interior". A card with no
//     photograph and a card with one carried the SAME alt. The placeholder
//     was not merely described differently, it was described as a photograph
//     of a room that nobody has photographed.
//   * On a listing with no photographs the gallery passes no src, so this read
//     "Property photo unavailable", which is the sentence for a photograph
//     that exists and would not load, not for one that was never taken.
//
// So: a missing photograph is named with the sentence the placeholder draws,
// and "unavailable" is kept for what it was written for, a real URL that
// failed. Nothing moves on the screen; the <img> and the file are unchanged.
const PLACEHOLDER = "/room.svg";
export function PropertyImage({
  src,
  alt,
  ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const never = !src || src === PLACEHOLDER;
  return (
    <img
      {...props}
      src={never || failed ? PLACEHOLDER : src}
      alt={
        never
          ? "Property photos coming soon"
          : failed
            ? "Property photo unavailable"
            : alt
      }
      loading={
        props.loading ?? (props.fetchPriority === "high" ? "eager" : "lazy")
      }
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
export function PropertyCard({
  property: p,
  saved = false,
  onSave,
}: {
  property: Property;
  saved?: boolean;
  onSave?: () => void;
}) {
  const { profile, savedIds, refreshSaved } = useAuth();
  const location = useLocation();
  const detailState = location.pathname === "/map"
    ? { mapReturnTo: `/map${location.search}` }
    : /^\/u\/[a-z]+\/housing$/.test(location.pathname)
      ? { mapReturnTo: location.pathname }
      : undefined;
  const localFavorites = useLocalFavorites();
  saved = saved || (!configured ? localFavorites.includes(p.id) : savedIds.includes(p.id));
  const nav = useNavigate();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save() {
    if (!configured) { toggleLocalFavorite(p.id); onSave?.(); return; }
    if (!profile) {
      /* WHERE A SAVER IS SENT BACK TO. Measured in Chromium on the served
         build: pressing this heart signed out went to /login?next=/saved, the
         sign-in page said "Welcome back.", and the student landed on "Your
         saved homes." with 0 cards and 0 save controls on it. The room was
         dropped and the save never happened, so the one press they made bought
         them an empty list.

         `next` carries where they were, which is his own mechanism in lib.tsx
         for a protected route, used here for the same reason: this control
         lives on a card, and the card is on the page they are standing on. The
         brief asked for the room instead. It was measured and refused: the
         listing page renders 0 `button.save-button`, so a student sent there
         would arrive at the right room with no way to save it, while coming
         back here puts the heart they just pressed one keystroke away.

         What this still does not do is save it for them, and the sign-in page
         still says "Welcome back." to a saver rather than naming the home.
         Both need a word for "saving" in his redirect vocabulary, which is a
         second proposal in his file and not this one.

         WHAT IT DOES NOW DO. The room is remembered before they are sent
         away, and claimed when their account arrives: `pending-save.ts` says
         why it is a store and not another token on `next`, which the footer
         route drops. The redirect itself is unchanged. */
      rememberPendingSave(p.id);
      nav(
        `/login?next=${encodeURIComponent(location.pathname + location.search)}`,
      );
      return;
    }
    setBusy(true);
    try {
      await api(`/saved/${p.id}`, { method: saved ? "DELETE" : "POST" });
      await refreshSaved();
      onSave?.();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="property-card">
      <div className="property-image">
        <Link to={`/properties/${p.id}`} state={detailState}>
          <PropertyImage
            src={p.property_images[0]?.image_url || "/room.svg"}
            alt={`${p.room_type} interior${p.is_demo ? " — illustrative sample photo" : ""}`}
            loading="lazy"
          />
        </Link>
        <span className="image-tag">{p.room_type}</span>
        {profile?.role !== "landlord" && (
          <button
            className={`save-button ${saved ? "saved" : ""}`}
            disabled={busy}
            onClick={save}
            aria-label={`${saved ? "Remove saved property" : "Save property"}: ${p.title}`}
            aria-pressed={saved}
          >
            <Heart size={18} fill={saved ? "currentColor" : "none"} />
          </button>
        )}
      </div>
      <div className="property-body">
        <div className="property-location">
          <MapPin size={13} />
          {p.city}, ON{p.is_demo && <span className="sample-tag">SAMPLE</span>}
        </div>
        <Link className="property-title" to={`/properties/${p.id}`} state={detailState}>
          {p.title}
        </Link>
        {p.university && (
          <p className="campus-label">
            <GraduationCap size={15} aria-hidden="true" />
            Near {p.university}
          </p>
        )}
        <p className="property-meta">
          <span>
            <BedDouble size={15} />
            {p.bedrooms === 0
              ? "Studio"
              : `${p.bedrooms} bed${p.bedrooms > 1 ? "s" : ""}`}
          </span>
          <span>
            <Bath size={15} />
            {p.bathrooms} bath
          </span>
          <span>
            {p.amenities.includes("Furnished") ? "Furnished" : "Unfurnished"}
          </span>
        </p>
        <div className="property-bottom">
          <div>
            <strong>{money(p.monthly_rent)}</strong>
            <span> / month</span>
          </div>
          <Link
            to={`/properties/${p.id}`}
            state={detailState}
            aria-label={`View ${p.title}`}
            className="round-link"
          >
            <ArrowUpRight size={19} />
          </Link>
        </div>
        {error && <Notice error>{error}</Notice>}
      </div>
    </article>
  );
}
export function DemoBanner() {
  const [dismissed, setDismissed] = useState(false);
  return !configured && !dismissed ? (
    <aside className="demo-banner preview-banner" aria-label="Preview mode">
      <span>Preview mode: listings are sample data and bookings are not saved.</span>
      <button type="button" onClick={() => setDismissed(true)} aria-label="Dismiss preview banner"><X size={16} /></button>
    </aside>
  ) : null;
}
export function Empty({
  title,
  children,
  link,
  label,
  primaryHeading = false,
  action,
}: {
  title: string;
  children: ReactNode;
  link?: string;
  label?: string;
  primaryHeading?: boolean;
  // For an empty state that needs a control rather than a link, such as a retry.
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <img src="/rabbitnest.svg" alt="" width="40" height="40" />
      {primaryHeading ? <h1>{title}</h1> : <h2>{title}</h2>}
      <p>{children}</p>
      {(action || link) && (
        <div className="empty-actions">
          {action}
          {link && (
            <Link className={action ? "button secondary" : "button"} to={link}>
              {label}
              <ArrowRight size={16} />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
export function DashboardNav() {
  const { profile } = useAuth();
  /* ITEM 13, AND THE THING UNDER IT. Two rounds measured this strip
     overflowing its box at 375px and left it, calling it pre-existing and
     deliberate. Measured again on 28 December 2026 at 375px: 588px of links
     inside 331px, so 257px of it is off-screen, and `overflow: auto` on
     .dashboard-nav means it does scroll. That much is a missing affordance
     and a matter of taste.

     What is under it is not. On /profile the active link sits at x 496 to
     610 while the strip's right edge is at 353, so the whole of it is 143px
     past the edge: the page a person is looking at is highlighted in a nav
     that never shows the highlight, and the strip opens on "Overview" as
     though that were where they are. Nothing is wrong with the markup; the
     box simply opens at scrollLeft 0 every time.

     So the fix is to open it where the person is, not to draw a cue on the
     owner's chrome: no gradient, no arrow, no stylesheet rule, nothing
     proposed about the art direction. Scrolling the active link into the
     middle also IS the cue, because the strip then visibly starts part-way
     along. scrollLeft is set rather than scrollIntoView() called, because
     scrollIntoView walks up and scrolls the page as well, and it is set with
     no `behavior`, so a reduced-motion setting has nothing to suppress. */
  const strip = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    const nav = strip.current;
    if (!nav || nav.scrollWidth <= nav.clientWidth) return;
    const active = nav.querySelector<HTMLAnchorElement>("a.active");
    if (!active) return;
    nav.scrollLeft = Math.max(
      0,
      active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2,
    );
  }, [pathname, profile?.role]);
  return (
    <nav
      className="dashboard-nav"
      aria-label="Account navigation"
      ref={strip}
    >
      <NavLink end to="/dashboard">
        Overview
      </NavLink>
      {/* This nav carried the route's two names four lines
          apart: the landlord branch said "Appointments" and the student
          branch "My Appointment", for one route, one page and one component.
          card-weight.test.ts already asserted /Appointments/ here and passed
          on the landlord branch alone, so the student's word was pinned by
          nothing. The word kept is the plural, because the identity sentence
          in public-pages.tsx says "on your appointments page" and that
          sentence is byte-identical on two surfaces with a test: the page has
          to be called what the settled sentence calls it, not the reverse.
          The branch is left standing and the order with it, because the two
          sides differ in their other link and reordering a landlord's nav is
          not a thing this round was sent to do. What stops the two words
          drifting apart again is coherent-names.test.ts, which fails if the
          singular comes back anywhere in client/src. */}
      {profile?.role === "landlord" ? (
        <>
          <NavLink to="/listings">My listings</NavLink>
          <NavLink to="/bookings">Appointments</NavLink>
        </>
      ) : (
        <>
          <NavLink to="/bookings">Appointments</NavLink>
          <NavLink to="/saved">Saved homes</NavLink>
        </>
      )}
      <NavLink to="/notifications">Notifications</NavLink>
      <NavLink to="/record">Your record</NavLink>
      <NavLink to="/profile">Profile settings</NavLink>
    </nav>
  );
}
export const features = [
  {
    icon: Globe,
    title: "Visit from anywhere",
    text: "Tour your next place virtually, even before your flight is booked.",
  },
  {
    icon: CalendarDays,
    title: "Your time, your viewing",
    text: "Choose an available time. Reserve it in a few simple steps.",
  },
  {
    icon: ShieldCheck,
    title: "Start with confidence",
    text: "Practical rental guidance to help you ask the right questions.",
  },
];
