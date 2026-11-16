import { useSyncExternalStore } from "react";
const key = "homebridge-demo-favorites";
let fallback = "[]";
function snapshot() { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } }
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback); window.addEventListener("homebridge-favorites", callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener("homebridge-favorites", callback); };
}
function parse(value: string): string[] { try { const data = JSON.parse(value); return Array.isArray(data) ? data.filter((id) => typeof id === "string") : []; } catch { return []; } }
export function useLocalFavorites() { return parse(useSyncExternalStore(subscribe, snapshot, () => "[]")); }
export function toggleLocalFavorite(id: string) {
  const ids = parse(snapshot()); fallback = JSON.stringify(ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]);
  try { localStorage.setItem(key, fallback); } catch { /* Keep in memory when storage is unavailable. */ }
  window.dispatchEvent(new Event("homebridge-favorites"));
}
