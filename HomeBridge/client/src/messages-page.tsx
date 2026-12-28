import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Send } from "lucide-react";
import { configured } from "./lib";
import { contacts, prompts, scriptedReply, type ContactId } from "./message-replies";

type Message = { sender: "you" | "contact"; text: string; links?: { to: string; label: string }[] };
type Threads = Partial<Record<ContactId, Message[]>>;
const ids = Object.keys(contacts) as ContactId[];

export function MessagesPage() {
  const [selected, setSelected] = useState<ContactId>("guide");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [threads, setThreads] = useState<Threads>({});
  const [drafts, setDrafts] = useState<Partial<Record<ContactId, string>>>({});
  const log = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const contactButtons = useRef<Partial<Record<ContactId, HTMLButtonElement | null>>>({});
  const contact = contacts[selected];
  const messages = threads[selected];
  const draft = drafts[selected] || "";

  useEffect(() => {
    log.current?.scrollTo({
      top: log.current.scrollHeight,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [messages, selected]);

  function send(value: string) {
    const text = value.trim().slice(0, 500);
    if (!text) return;
    const reply = scriptedReply(selected, text);
    setThreads(previous => ({
      ...previous,
      [selected]: [...(previous[selected] || []), { sender: "you", text }, { sender: "contact", ...reply }],
    }));
    setDrafts(previous => ({ ...previous, [selected]: "" }));
  }

  function choose(id: ContactId) {
    setSelected(id);
    setMobileOpen(true);
    if (matchMedia("(max-width: 700px)").matches) requestAnimationFrame(() => heading.current?.focus());
  }

  return <div className="page workspace-page rabbit-messages">
    <div className="messages-heading">
      {/* RN-STRUCTURE. This heading and thread-page.tsx's both read
          "Messages", for two different pages. RN-SPEAK named that collision
          "the single clearest reason the coherence row does not move" and
          corrected this page's banner and its meta description without
          touching its name. The name moved here and not on the real thread
          for two reasons, both counted: the thread is the route a reader can
          reach, from the appointment card, and this one is reached only from
          the card on /settings, which nothing in the product links to; and
          this page already calls itself a demo on three surfaces (the tag
          below, the banner under it, and main.tsx's description, "A demo of
          the RabbitNest message view, with scripted replies") against the two
          that called it Messages. The word added is the one the page had
          already settled on. */}
      <h1>Messages demo</h1>
      <Link className="button secondary" to="/browse">Browse rentals</Link>
    </div>
    <div className="inbox-layout" data-thread-open={mobileOpen}>
      <aside className="inbox-contacts" aria-label="Conversations">
        <h2>Conversations</h2>
        {ids.map(id => <button key={id} type="button" ref={node => { contactButtons.current[id] = node; }}
          className={"conversation" + (id === selected ? " active" : "")}
          aria-pressed={id === selected} onClick={() => choose(id)}>
          <span className="conversation-avatar" aria-hidden="true">{id === "guide" ? <img src="/rabbitnest.svg" width="30" height="30" alt="" /> : contacts[id].initials}</span>
          <span><strong>{contacts[id].name}</strong><small>{contacts[id].role}</small></span>
        </button>)}
        <div className="messages-mobile-intro">
          <img src="/rabbitnest.svg" width="96" height="96" alt="" />
          <h3>Choose a conversation</h3>
        </div>
      </aside>
      <section className="inbox-thread" aria-labelledby="conversation-heading">
        <header>
          <button type="button" className="message-back" onClick={() => {
            setMobileOpen(false);
            requestAnimationFrame(() => contactButtons.current[selected]?.focus());
          }}>← Conversations</button>
          <div><h2 id="conversation-heading" ref={heading} tabIndex={-1}>{contact.name}</h2><p>{contact.role}</p></div>
          <span className="tag">Demo · scripted replies</span>
        </header>
        {/* Corrected by round RN-SPEAK. The banner here announced messaging as
            something still to come, which became false the moment
            013_booking_messages.sql existed, and a product that announces a
            feature it already has is the same defect as one that denies it:
            /privacy denied having any messaging at all and was corrected in
            the same round. This page stays what it is, a
            demo with scripted replies to three fictional people, and now says
            where the real thing is. The real thread is attached to a booking,
            because that is what lets the 30-day retention gate reach every
            word of it. */}
        {configured && <p className="messages-coming-soon"><strong>This conversation is a demo.</strong> Real messages are attached to a viewing you have booked, and only the two people that viewing is between can read them. <Link to="/bookings">Your appointments</Link></p>}
        <div key={selected} className="inbox-log" ref={log} role="log" aria-live="polite" aria-relevant="additions" aria-label={"Messages with " + contact.name} tabIndex={0}>
          <div className="inbox-bubble"><small>{contact.name}</small><p>{contact.greeting}</p></div>
          {messages?.map((message, index) => <div key={index} className={"inbox-bubble" + (message.sender === "you" ? " user" : "")}>
            <small>{message.sender === "you" ? "You" : contact.name}</small><p>{message.text}</p>
            {message.links && <ul>{message.links.map(link => <li key={link.to}><Link to={link.to}>{link.label}</Link></li>)}</ul>}
          </div>)}
        </div>
        <div className="inbox-prompts" aria-label="Suggested messages">
          {prompts[selected].map(prompt => <button key={prompt} type="button" onClick={() => send(prompt)}>{prompt}</button>)}
        </div>
        <form className="inbox-compose" onSubmit={event => { event.preventDefault(); send(draft); }}>
          <input aria-label={"Message " + contact.name} placeholder="Write a message…" maxLength={500} value={draft} onChange={event => setDrafts(previous => ({ ...previous, [selected]: event.target.value }))} />
          <button className="button" type="submit" disabled={!draft.trim()} aria-label="Send message"><Send size={17} aria-hidden="true" /></button>
        </form>
      </section>
    </div>
  </div>;
}
