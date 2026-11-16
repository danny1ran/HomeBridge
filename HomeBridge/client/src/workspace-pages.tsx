import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Bot, Heart, MessageCircle, Send, Settings, Sun, Moon, UserRound } from "lucide-react";
import { demoProperties } from "../../shared/demo";
import { Empty, PropertyCard } from "./components";
import { configured, useAuth } from "./lib";
import { demoReply } from "./chat-assistant";
import { useLocalFavorites } from "./local-favorites";

type Message = { role: "assistant" | "user"; text: string; link?: { to: string; label: string } };
const contacts = [
  { id: "guide", name: "RabbitNest guide", role: "Scripted assistant", initials: "RN", intro: "Hi! Try a sample housing search, viewing question, or lease-review preview. I’m a scripted demo, not a live AI service." },
  { id: "landlord", name: "Alex Morgan", role: "Sample landlord · North York", initials: "AM", intro: "Welcome! This sample conversation shows how you could ask a landlord about a room or viewing. No message is sent to a real person." },
  { id: "student", name: "Jamie Chen", role: "Sample student · Hamilton", initials: "JC", intro: "Hi! I’m interested in the Hamilton room. Is a virtual viewing possible? This is a fictional conversation for previewing the inbox." },
];
export function MessagesPage() {
  const [selected, setSelected] = useState("guide");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [threads, setThreads] = useState<Record<string, Message[]>>(() => Object.fromEntries(contacts.map((c) => [c.id, [{ role: "assistant", text: c.intro }]])));
  const log = useRef<HTMLDivElement>(null);
  const contact = contacts.find((c) => c.id === selected)!;
  const draft = drafts[selected] || "";
  const messages = threads[selected];
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [messages, selected]);
  function send(value: string) {
    const text = value.trim().slice(0, 1000); if (!text) return;
    const reply: Message = selected === "guide" ? demoReply(text) : {
      role: "assistant", text: selected === "landlord" ? "Sample landlord reply: Thanks for your interest! You can explore the property and try a viewing time below. This is an automatic demo response; nothing was delivered." : "Sample student reply: Thank you! A virtual viewing would help me plan my move. This is an automatic demo response; nothing was delivered.",
      link: { to: selected === "landlord" ? "/properties/00000000-0000-4000-8000-000000000001" : "/properties/00000000-0000-4000-8000-000000000004", label: "View sample home" },
    };
    setThreads((prev) => ({ ...prev, [selected]: [...prev[selected], { role: "user", text }, reply] }));
    setDrafts((prev) => ({ ...prev, [selected]: "" }));
  }
  return <div className="page workspace-page">
    <p className="eyebrow">YOUR CONVERSATIONS, TOGETHER</p><h1>Messages</h1>
    <p className="subtitle">A place to ask questions and plan your next move.</p>
    <div className="inbox-demo-note"><Bot size={17} />Demo inbox · scripted replies, no real delivery. Conversations reset when you leave this page.</div>
    <div className="inbox-layout">
      <aside className="inbox-contacts" aria-label="Conversations">
        <label className="inbox-search">Find a conversation<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or role" /></label>
        {contacts.filter((c) => `${c.name} ${c.role}`.toLowerCase().includes(search.toLowerCase())).map((c) => <button key={c.id} className={selected === c.id ? "conversation active" : "conversation"} aria-pressed={selected === c.id} onClick={() => setSelected(c.id)}>
          <span className="conversation-avatar">{c.id === "guide" ? <Bot size={21} /> : c.initials}</span><span><strong>{c.name}</strong><small>{c.role}</small></span>
        </button>)}
        {!contacts.some((c) => `${c.name} ${c.role}`.toLowerCase().includes(search.toLowerCase())) && <p className="muted inbox-no-results">No matching conversations.</p>}
      </aside>
      <section className="inbox-thread" aria-label={`Conversation with ${contact.name}`}>
        <header><span className="conversation-avatar">{contact.id === "guide" ? <Bot size={22} /> : contact.initials}</span><div><h2>{contact.name}</h2><p>{contact.role}</p></div><span className="tag">Demo</span></header>
        <div className="inbox-log" role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions" ref={log}>
          {messages.map((m, i) => <div className={`inbox-bubble ${m.role}`} key={i}><small>{m.role === "user" ? "You" : contact.name}</small><p>{m.text}</p>{m.link && <Link to={m.link.to}>{m.link.label} <ArrowUpRight size={14} /></Link>}</div>)}
        </div>
        {selected === "guide" && <div className="inbox-prompts">{["Find a home under $1,200", "How do I book a viewing?", "Try a sample lease review"].map((q) => <button key={q} onClick={() => send(q)}>{q}</button>)}</div>}
        <form className="inbox-compose" onSubmit={(e) => { e.preventDefault(); send(draft); }}><label className="sr-only" htmlFor="inbox-draft">Message {contact.name}</label><input id="inbox-draft" value={draft} maxLength={1000} onChange={(e) => setDrafts((prev) => ({ ...prev, [selected]: e.target.value }))} placeholder="Write a demo message…" autoComplete="off" /><button type="submit" className="button" disabled={!draft.trim()} aria-label="Send demo message"><Send size={18} /></button></form>
      </section>
    </div>
  </div>;
}
export function DemoFavorites() {
  const ids = useLocalFavorites(); const homes = demoProperties.filter((p) => ids.includes(p.id));
  return <div className="page workspace-page"><p className="eyebrow">KEEP YOUR POSSIBILITIES CLOSE</p><h1>Favorites</h1><p className="subtitle">Your shortlist, ready when you are. Demo favorites are saved in this browser.</p>
    {homes.length ? <><p className="favorites-count"><Heart size={16} />{homes.length} saved {homes.length === 1 ? "home" : "homes"}</p><div className="property-grid">{homes.map((p) => <PropertyCard key={p.id} property={p} />)}</div></> : <Empty title="Make room for your favorites." link="/browse" label="Discover homes">Tap the heart on a rental to add it to your shortlist.</Empty>}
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
    <section className="settings-card"><div className="settings-heading"><UserRound size={23}/><div><h2>Account & profile</h2><p>{profile ? `Signed in as ${profile.full_name}` : "You’re exploring RabbitNest as a guest."}</p></div></div><p className="muted">{configured ? "Manage your profile and preferred viewing time zone in your account." : "Account editing and real bookings become available after Supabase is connected. You can use demo favorites and messages now."}</p>{configured && <Link className="button secondary" to={profile ? "/profile" : "/login"}>{profile ? "Edit profile" : "Log in"}<ArrowUpRight size={16}/></Link>}</section>
    <section className="settings-card"><div className="settings-heading"><Settings size={23}/><div><h2>Help & privacy</h2><p>You’re in control of your next move.</p></div></div><div className="settings-links"><Link to="/messages"><MessageCircle size={18}/>Ask the RabbitNest guide<ArrowUpRight size={16}/></Link><Link to="/safety">Rental safety guide<ArrowUpRight size={16}/></Link><Link to="/bookings">My viewings<ArrowUpRight size={16}/></Link></div><p className="muted">Demo chats stay in memory and reset when you leave Messages. Theme preferences and demo favorites are stored in this browser. Motion follows your device’s reduced-motion setting.</p></section>
  </div>;
}
