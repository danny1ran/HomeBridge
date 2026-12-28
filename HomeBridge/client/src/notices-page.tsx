import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell,
  CalendarX2,
  CalendarCheck,
  CalendarPlus,
  House,
} from "lucide-react";
import { dateTime, Loading, message, Notice, useAuth } from "./lib";
import { DashboardNav, Empty } from "./components";
import { useNotices } from "./notifications";
import type { Notice as NoticeRow } from "../../shared/types";

const icons = {
  booking_confirmed: CalendarPlus,
  booking_cancelled: CalendarX2,
  booking_completed: CalendarCheck,
  listing_retired: House,
};

export function NoticesPage() {
  const { profile } = useAuth();
  const { notices, error, loading, markRead, markAllRead } = useNotices();
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const zone = profile?.preferred_timezone || "America/Toronto";
  async function run(id: string, action: () => Promise<void>) {
    setBusy(id);
    setActionError("");
    try {
      await action();
    } catch (e) {
      setActionError(message(e));
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="page">
      <DashboardNav />
      <div className="section-heading">
        <div>
          <p className="eyebrow">WHAT CHANGED</p>
          <h1>Notifications.</h1>
          <p className="subtitle">
            When a viewing is booked, cancelled, completed, or a home you are
            due to visit comes off the site, it is recorded here.
          </p>
        </div>
        {notices.unread > 0 && (
          <button
            className="button secondary"
            disabled={busy !== ""}
            onClick={() => run("all", markAllRead)}
          >
            Mark all read
          </button>
        )}
      </div>
      {actionError && <Notice error>{actionError}</Notice>}
      {loading && !notices.items.length ? (
        <Loading />
      ) : error ? (
        <Notice error>{error}</Notice>
      ) : notices.items.length ? (
        <ul className="notice-list">
          {notices.items.map((n: NoticeRow) => {
            const Icon = icons[n.kind] || Bell;
            return (
              <li
                key={n.id}
                className={n.read_at ? "notice-item" : "notice-item unread"}
              >
                <span className="notice-item-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <div>
                  <h2>
                    {n.title}
                    {!n.read_at && <span className="tag">New</span>}
                  </h2>
                  <p>{n.body}</p>
                  <p className="muted">{dateTime(n.created_at, zone)}</p>
                  <div className="notice-item-actions">
                    {n.booking_id && (
                      <Link className="text-link" to="/bookings">
                        Open appointments
                      </Link>
                    )}
                    {!n.read_at && (
                      <button
                        className="text-button"
                        disabled={busy !== ""}
                        onClick={() => run(n.id, () => markRead(n.id))}
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty
          title="Nothing to report."
          link="/bookings"
          label="Your appointments"
        >
          You will be told here when a viewing is booked, cancelled or
          completed.
        </Empty>
      )}
    </div>
  );
}
