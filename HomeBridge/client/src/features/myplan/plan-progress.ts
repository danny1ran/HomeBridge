// Ticks on the My plan timeline, one record per university:
// localStorage 'rabbitnest-plan-progress:<uni>' as {v:1, done:{[stepId]: true}}.
// Saved only on this device, with an in-memory copy when storage is blocked.
import { useCallback, useSyncExternalStore } from "react";
import type { UniId } from "../../uni/types";

export const PROGRESS_PREFIX = "rabbitnest-plan-progress:";
export const progressKey = (uni: UniId) => `${PROGRESS_PREFIX}${uni}`;

type Done = Record<string, true>;
const memory = new Map<string, Done>();
const cache = new Map<string, { raw: string | null; value: Done }>();
const listeners = new Set<() => void>();
let storageOk = true;
/** One shared empty record: useSyncExternalStore loops if a snapshot is a new object each read. */
const NONE: Done = Object.freeze({}) as Done;

export function parseProgress(raw: string | null): Done {
  if (!raw) return NONE;
  try {
    const value = JSON.parse(raw) as unknown;
    if (
      !value ||
      typeof value !== "object" ||
      (value as { v?: unknown }).v !== 1
    )
      return {};
    const done = (value as { done?: unknown }).done;
    if (!done || typeof done !== "object") return {};
    const out: Done = {};
    for (const [id, tick] of Object.entries(done as Record<string, unknown>))
      if (tick === true && /^[a-z0-9-]{1,40}$/.test(id)) out[id] = true;
    return out;
  } catch {
    return {};
  }
}

export function readProgress(uni: UniId): Done {
  const key = progressKey(uni);
  let raw: string | null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    storageOk = false;
    return memory.get(key) ?? NONE;
  }
  if (raw === null && memory.has(key)) return memory.get(key)!;
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value;
  const value = parseProgress(raw);
  cache.set(key, { raw, value });
  return value;
}

function emit() {
  listeners.forEach((fn) => fn());
}

export function setStep(uni: UniId, id: string, done: boolean) {
  const key = progressKey(uni);
  const next: Done = { ...readProgress(uni) };
  if (done) next[id] = true;
  else delete next[id];
  memory.set(key, next);
  try {
    localStorage.setItem(key, JSON.stringify({ v: 1, done: next }));
    storageOk = true;
  } catch {
    storageOk = false;
  }
  emit();
}

/** False when the last save could not reach browser storage (ticks last for this visit only). */
export const progressSaved = () => storageOk;

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith(PROGRESS_PREFIX)) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** The ticks for a university, live across tabs, and a setter. */
export function usePlanProgress(uni: UniId) {
  const done = useSyncExternalStore(
    subscribe,
    () => readProgress(uni),
    () => NONE,
  );
  const toggle = useCallback(
    (id: string, value: boolean) => setStep(uni, id, value),
    [uni],
  );
  return { done, toggle, saved: progressSaved() };
}
