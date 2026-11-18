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
  MessageCircle, Compass, Settings,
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
import { useLocalFavorites, toggleLocalFavorite } from "./local-favorites";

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
  const landlordSignup = pathname === "/register" && new URLSearchParams(search).get("role") === "landlord";
  const editorial = landing || propertyDetails || landlordSignup || ["/start", "/map", "/safety", "/landlords", "/about", "/bookings", "/login", "/register"].includes(pathname);
  const landlordPath = profile?.role === "landlord" ? "/listings/new" : "/landlords";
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
            {editorial ? <>
              <Link to="/map" className={(onMap && !savedMap) || propertyDetails ? "active" : undefined} aria-current={(onMap && !savedMap) || propertyDetails ? "page" : undefined}>Map</Link>
              <NavLink to="/safety">Safety</NavLink>
              <NavLink to="/landlords">For landlords</NavLink>
              <Link to="/map?tab=saved" className={savedMap ? "active" : undefined} aria-current={savedMap ? "page" : undefined}><Heart size={17} />Saved</Link>
              <Link className="mobile-nav-action" to="/messages">Messages</Link>
              <Link className="mobile-nav-action" to="/settings">Settings</Link>
              <Link className="mobile-nav-action" to="/start">Start <ArrowRight size={15} /></Link>
            </> : <>
              <NavLink to="/" end><House size={17} />Home</NavLink>
              <NavLink to="/messages"><MessageCircle size={17} />Messages</NavLink>
              <NavLink to="/browse"><Compass size={17} />Discover</NavLink>
              <Link to="/map?tab=saved"><Heart size={17} />Saved</Link>
              <NavLink to="/settings"><Settings size={17} />Settings</NavLink>
            <Link
              className="mobile-nav-action"
              to={landlordPath}
            >
              List your property <ArrowUpRight size={15} />
            </Link>
            </>}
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
            {editorial ? <Link className="button small nav-cta v7-start" to="/start">Start <ArrowRight size={16} /></Link> : (
            <Link className="button small nav-cta" to={landlordPath}>
              List your property <ArrowUpRight size={16} />
            </Link>
            )}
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
      {(!editorial || propertyDetails || ["/about", "/bookings", "/login", "/register"].includes(pathname)) && <DemoBanner />}
      <main id="main" tabIndex={-1}>
        <PageMotion>{children}</PageMotion>
      </main>
      <footer className={editorial ? "v7-footer" : undefined}>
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
            <h3>{editorial ? "Explore" : "Make yourself at home"}</h3>
            <Link to={editorial ? "/map" : "/browse"}>Explore rentals</Link>
            {editorial && <><Link to="/map">Map of homes</Link><Link to="/map?tab=saved">Saved homes</Link></>}
            <Link to="/about">About RabbitNest</Link>
            <Link to="/safety">Rental safety guide</Link>
          </div>
          <div>
            <h3>{editorial ? "RabbitNest" : "For our community"}</h3>
            <Link to="/register?role=student">Join as a student</Link>
            <Link to="/landlords">For landlords</Link>
            <Link to="/bookings">My Appointment</Link>
            {landing && <><Link to="/messages">Messages</Link><Link to="/settings">Settings</Link></>}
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
export function PropertyImage({
  src,
  alt,
  ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  return (
    <img
      {...props}
      src={failed || !src ? "/room.svg" : src}
      alt={failed || !src ? "Property photo unavailable" : alt}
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
  const detailState = location.pathname === "/map" ? { mapReturnTo: `/map${location.search}` } : undefined;
  const localFavorites = useLocalFavorites();
  saved = saved || (!configured ? localFavorites.includes(p.id) : savedIds.includes(p.id));
  const nav = useNavigate();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save() {
    if (!configured) { toggleLocalFavorite(p.id); onSave?.(); return; }
    if (!profile) {
      nav("/login?next=/saved");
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
}: {
  title: string;
  children: ReactNode;
  link?: string;
  label?: string;
}) {
  return (
    <div className="empty">
      <img src="/rabbitnest.svg" alt="" width="40" height="40" />
      <h2>{title}</h2>
      <p>{children}</p>
      {link && (
        <Link className="button" to={link}>
          {label}
          <ArrowRight size={16} />
        </Link>
      )}
    </div>
  );
}
export function DashboardNav() {
  const { profile } = useAuth();
  return (
    <nav className="dashboard-nav" aria-label="Account navigation">
      <NavLink end to="/dashboard">
        Overview
      </NavLink>
      {profile?.role === "landlord" ? (
        <>
          <NavLink to="/listings">My listings</NavLink>
          <NavLink to="/bookings">Appointments</NavLink>
        </>
      ) : (
        <>
          <NavLink to="/bookings">My Appointment</NavLink>
          <NavLink to="/saved">Saved homes</NavLink>
        </>
      )}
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
