import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { api, configured, message, useAuth } from "./lib";
import type { Notices } from "../../shared/types";

const empty: Notices = { unread: 0, items: [] };
const NoticesContext = createContext<{
  notices: Notices;
  error: string;
  loading: boolean;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
}>({
  notices: empty,
  error: "",
  loading: false,
  refresh: async () => {},
  markRead: async () => {},
  markAllRead: async () => {},
});

// One fetch shared by the header count and the page, so marking a notice read
// on the page takes the number in the header down with it.
export function NoticesProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const [notices, setNotices] = useState<Notices>(empty);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const loaded = useRef(false);
  const signedIn = Boolean(configured && session && profile);
  const refresh = useCallback(async () => {
    if (!signedIn) {
      setNotices(empty);
      return;
    }
    // Only the first load shows a spinner. The minute poll below must not make
    // an empty inbox flash one at every tick.
    setLoading(!loaded.current);
    try {
      setNotices(await api<Notices>("/notifications"));
      loaded.current = true;
      setError("");
    } catch (e) {
      // A header badge that cannot load must not shout. The page says why.
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }, [signedIn]);
  useEffect(() => {
    refresh();
    if (!signedIn) return;
    // The product has no realtime channel and this adds none. A minute is slow
    // enough to be free and quick enough that a cancellation reaches someone
    // who left the tab open, which is the whole point. Nothing runs while the
    // tab is hidden, so a backgrounded tab costs nothing.
    const tick = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh, signedIn, profile?.id]);
  async function markRead(id: string) {
    await api(`/notifications/${id}/read`, { method: "PATCH" });
    await refresh();
  }
  async function markAllRead() {
    await api("/notifications/read", { method: "POST" });
    await refresh();
  }
  return (
    <NoticesContext.Provider
      value={{ notices, error, loading, refresh, markRead, markAllRead }}
    >
      {children}
    </NoticesContext.Provider>
  );
}
export const useNotices = () => useContext(NoticesContext);

export function NoticeBell() {
  const { notices } = useNotices();
  const unread = notices.unread;
  return (
    <Link
      className="icon-button notice-bell"
      to="/notifications"
      aria-label={
        unread
          ? `Notifications, ${unread} unread`
          : "Notifications, none unread"
      }
      title="Notifications"
    >
      <Bell size={18} aria-hidden="true" />
      {unread > 0 && (
        <span className="notice-count" aria-hidden="true">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}
