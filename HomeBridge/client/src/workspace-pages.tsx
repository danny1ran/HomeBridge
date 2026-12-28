import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Heart, MessageCircle, Settings, Sun, Moon, UserRound } from "lucide-react";
import { demoProperties } from "../../shared/demo";
import { Empty, PropertyCard } from "./components";
import { configured, useAuth } from "./lib";
import { useLocalFavorites } from "./local-favorites";

export { MessagesPage } from "./messages-page";
export function DemoFavorites() {
  const ids = useLocalFavorites(); const homes = demoProperties.filter((p) => ids.includes(p.id));
  return <div className="page workspace-page"><h1>Your saved homes.</h1><p className="subtitle">Save homes to compare before you book a viewing.</p>
    {homes.length ? <><p className="favorites-count"><Heart size={16} />{homes.length} saved {homes.length === 1 ? "home" : "homes"}</p><div className="property-grid">{homes.map((p) => <PropertyCard key={p.id} property={p} />)}</div></> : <Empty title="No saved homes yet." link="/browse" label="Browse rentals">Save a rental to compare later.</Empty>}
  </div>;
}
export function SettingsPage() {
  const { profile } = useAuth();
  const [theme, setTheme] = useState(document.documentElement.dataset.theme || "light");
  const [status, setStatus] = useState("");
  useEffect(() => { const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme || "light")); observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); return () => observer.disconnect(); }, []);
  function chooseTheme(value: string) {
    document.documentElement.dataset.theme = value; document.documentElement.style.colorScheme = value;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", value === "dark" ? "#14213D" : "#F4EDE0");
    try { localStorage.setItem("homebridge-theme", value); setStatus("Appearance saved for this browser."); } catch { setStatus("Appearance changed for this visit. Browser storage is unavailable."); }
  }
  return <div className="page workspace-page settings-page"><p className="eyebrow">MAKE RABBITNEST YOURS</p><h1>Settings</h1><p className="subtitle">Manage your appearance and find your account preferences.</p>
    <section className="settings-card"><div className="settings-heading"><Sun size={23} /><div><h2>Appearance</h2><p>Choose the theme that feels comfortable.</p></div></div><div className="theme-options">{[{value:"light", label:"Light", Icon:Sun}, {value:"dark", label:"Dark", Icon:Moon}].map(({value,label,Icon}) => <button key={value} aria-pressed={theme === value} className={theme === value ? "selected" : ""} onClick={() => chooseTheme(value)}><Icon size={24}/><strong>{label}</strong><span>{theme === value ? "Selected" : "Use theme"}</span></button>)}</div><p role="status" className="settings-status">{status}</p></section>
    <section className="settings-card"><div className="settings-heading"><UserRound size={23}/><div><h2>Account & profile</h2><p>{profile ? `Signed in as ${profile.full_name}` : "You’re exploring RabbitNest as a guest."}</p></div></div><p className="muted">{configured ? "Your display name and preferred viewing time zone can be changed in your account. The email address you signed up with stays as it is." : "Account editing and real bookings become available after Supabase is connected. You can save favorite rentals in this browser."}</p>{configured && <Link className="button secondary" to={profile ? "/profile" : "/login"}>{profile ? "Edit profile" : "Log in"}<ArrowUpRight size={16}/></Link>}</section>
    <section className="settings-card"><div className="settings-heading"><Settings size={23}/><div><h2>Help & privacy</h2><p>You’re in control of your next move.</p></div></div><div className="settings-links"><Link to="/messages"><MessageCircle size={18}/>Messages demo<ArrowUpRight size={16}/></Link><Link to="/safety">Rental safety guide<ArrowUpRight size={16}/></Link><Link to="/bookings">Appointments<ArrowUpRight size={16}/></Link></div><p className="muted">Theme preferences and favorites are stored in this browser. Motion follows your device’s reduced-motion setting.</p></section>
  </div>;
}
