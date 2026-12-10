// Housemate compatibility, worked out in the open. Pure (no DOM, no storage), so
// it is unit-tested (tests/housemates.test.ts). Every part says how many points it
// gave and why, and the card shows that breakdown on click.
import type { Level, UniId } from "../../uni/types";

export type Sleep = "early" | "middle" | "late";
export type Cooking = "most-days" | "sometimes" | "rarely";
export type Guests = "rarely" | "sometimes" | "often";
export type Quiet = "22" | "23" | "00" | "flexible";
export type Clean = "tidy" | "in-between" | "relaxed";
export type Smoking = "no" | "yes";
export type LookingFor = "room" | "together";

export interface Habits {
  sleep: Sleep;
  cooking: Cooking;
  guests: Guests;
  quiet: Quiet;
  smoking: Smoking;
  clean: Clean;
}

/** What the student types. Stored only in this browser. */
export interface HousemateProfile extends Habits {
  name: string;
  level: Level | null;
  /** YYYY-MM, or null when not given. */
  arrival: string | null;
  budgetMin: number;
  budgetMax: number;
  languages: string[];
  lookingFor: LookingFor;
}

/** A fictional sample student. No surnames, photos, addresses or contact details. */
export interface SampleProfile extends Habits {
  id: string;
  uni: UniId;
  name: string;
  /** Home country, as a student would say it. */
  from: string;
  /** Home city, shown with the clock. */
  city: string;
  /** IANA zone used for viewing times (America/Toronto when already in Ontario). */
  zone: string;
  level: Level;
  arrival: string;
  budgetMin: number;
  budgetMax: number;
  languages: string[];
  lookingFor: LookingFor;
  studies: string;
  /** One short line in their voice. */
  about: string;
}

export const OPTIONS = {
  sleep: [
    { value: "early", label: "Early (before 11 pm)" },
    { value: "middle", label: "Around midnight" },
    { value: "late", label: "Late (after 1 am)" },
  ],
  cooking: [
    { value: "most-days", label: "Most days" },
    { value: "sometimes", label: "Sometimes" },
    { value: "rarely", label: "Rarely" },
  ],
  guests: [
    { value: "rarely", label: "Rarely" },
    { value: "sometimes", label: "Sometimes" },
    { value: "often", label: "Often" },
  ],
  quiet: [
    { value: "22", label: "From 10 pm" },
    { value: "23", label: "From 11 pm" },
    { value: "00", label: "From midnight" },
    { value: "flexible", label: "Flexible" },
  ],
  smoking: [
    { value: "no", label: "No" },
    { value: "yes", label: "Yes" },
  ],
  clean: [
    { value: "tidy", label: "Very tidy" },
    { value: "in-between", label: "In between" },
    { value: "relaxed", label: "Relaxed" },
  ],
  lookingFor: [
    { value: "room", label: "A room in a shared house" },
    { value: "together", label: "Someone to find a place with" },
  ],
} as const;

export function optionLabel<K extends keyof typeof OPTIONS>(
  key: K,
  value: string,
): string {
  return (
    (OPTIONS[key] as readonly { value: string; label: string }[]).find(
      (o) => o.value === value,
    )?.label ?? value
  );
}

const ORDER: Record<
  "sleep" | "cooking" | "guests" | "clean",
  readonly string[]
> = {
  sleep: ["early", "middle", "late"],
  cooking: ["most-days", "sometimes", "rarely"],
  guests: ["rarely", "sometimes", "often"],
  clean: ["tidy", "in-between", "relaxed"],
};

/** 1 when the same, 0.5 one step apart, 0 two steps apart. */
function ordinal(kind: keyof typeof ORDER, a: string, b: string): number {
  const ia = ORDER[kind].indexOf(a);
  const ib = ORDER[kind].indexOf(b);
  if (ia < 0 || ib < 0) return 0.5;
  return [1, 0.5, 0][Math.abs(ia - ib)] ?? 0;
}

function quietMatch(a: Quiet, b: Quiet): number {
  if (a === b) return 1;
  if (a === "flexible" || b === "flexible") return 0.75;
  const order = ["22", "23", "00"];
  return [1, 0.5, 0][Math.abs(order.indexOf(a) - order.indexOf(b))] ?? 0;
}

export const WEIGHTS = {
  habits: 40,
  budget: 25,
  arrival: 15,
  level: 10,
  languages: 10,
} as const;

export interface ScorePart {
  id: keyof typeof WEIGHTS;
  label: string;
  points: number;
  max: number;
  detail: string;
}

export interface HabitLine {
  habit: keyof Habits;
  label: string;
  match: number;
  you: string;
  them: string;
}

export interface Compatibility {
  score: number;
  label: MatchLabel;
  parts: ScorePart[];
  habits: HabitLine[];
  /** One of you smokes and the other doesn't: said plainly, not hidden in the number. */
  smokingClash: boolean;
}

export type MatchLabel =
  "Lots in common" | "Good match" | "Some differences" | "Quite different";

export function matchLabel(score: number): MatchLabel {
  if (score >= 80) return "Lots in common";
  if (score >= 60) return "Good match";
  if (score >= 40) return "Some differences";
  return "Quite different";
}

const money = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;

/** Months between two YYYY-MM strings (absolute), or null. */
export function monthGap(
  a: string | null | undefined,
  b: string | null | undefined,
): number | null {
  const m = (s: string | null | undefined) => {
    const r = /^(\d{4})-(\d{2})/.exec(s ?? "");
    return r ? Number(r[1]) * 12 + Number(r[2]) - 1 : null;
  };
  const x = m(a);
  const y = m(b);
  return x == null || y == null ? null : Math.abs(x - y);
}

export function budgetPoints(
  aMin: number,
  aMax: number,
  bMin: number,
  bMax: number,
): { points: number; detail: string } {
  const lo = Math.max(Math.min(aMin, aMax), Math.min(bMin, bMax));
  const hi = Math.min(Math.max(aMin, aMax), Math.max(bMin, bMax));
  const max = WEIGHTS.budget;
  if (hi >= lo) {
    const overlap = hi - lo;
    const narrow = Math.max(
      50,
      Math.min(Math.abs(aMax - aMin), Math.abs(bMax - bMin)),
    );
    const share = Math.min(1, overlap / narrow);
    return {
      points: Math.round(15 + (max - 15) * share),
      detail:
        overlap > 0
          ? `Your budgets overlap from ${money(lo)} to ${money(hi)} a month.`
          : `Your budgets just touch at ${money(lo)} a month.`,
    };
  }
  const gap = lo - hi;
  const points = gap <= 100 ? 8 : gap <= 250 ? 4 : 0;
  return { points, detail: `Your budgets are ${money(gap)} a month apart.` };
}

export function levelPoints(
  a: Level | null,
  b: Level,
): { points: number; detail: string } {
  if (!a)
    return {
      points: 5,
      detail: "You didn’t pick a level, so this counts half.",
    };
  if (a === b) return { points: 10, detail: "Same level of study." };
  const grad = (l: Level) => l === "masters" || l === "phd";
  if (grad(a) && grad(b))
    return { points: 7, detail: "Both of you are graduate students." };
  if (a === "exchange" || b === "exchange")
    return { points: 5, detail: "One of you is on exchange." };
  return { points: 3, detail: "Different levels of study." };
}

export function arrivalPoints(
  a: string | null,
  b: string,
): { points: number; detail: string } {
  const gap = monthGap(a, b);
  if (gap == null)
    return {
      points: 7,
      detail: "You didn’t give an arrival month, so this counts about half.",
    };
  if (gap === 0) return { points: 15, detail: "You arrive in the same month." };
  if (gap === 1) return { points: 10, detail: "You arrive a month apart." };
  if (gap === 2) return { points: 5, detail: "You arrive two months apart." };
  return { points: 0, detail: `You arrive ${gap} months apart.` };
}

export function languagePoints(
  a: readonly string[],
  b: readonly string[],
): { points: number; detail: string } {
  const norm = (s: string) => s.trim().toLowerCase();
  const mine = new Set(a.map(norm).filter(Boolean));
  const shared = b.filter((l) => mine.has(norm(l)));
  const other = shared.filter((l) => norm(l) !== "english");
  if (other.length)
    return { points: 10, detail: `You both speak ${other.join(" and ")}.` };
  if (shared.length) return { points: 6, detail: "You share English." };
  return { points: 0, detail: "No language in common on your profiles." };
}

const HABIT_LABEL: Record<keyof Habits, string> = {
  sleep: "Bedtime",
  cooking: "Cooking at home",
  guests: "Guests over",
  quiet: "Quiet hours",
  smoking: "Smoking",
  clean: "Tidiness",
};

export function compatibility(
  me: HousemateProfile,
  them: SampleProfile,
): Compatibility {
  const habitLines: HabitLine[] = [
    {
      habit: "sleep",
      match: ordinal("sleep", me.sleep, them.sleep),
      you: optionLabel("sleep", me.sleep),
      them: optionLabel("sleep", them.sleep),
    },
    {
      habit: "cooking",
      match: ordinal("cooking", me.cooking, them.cooking),
      you: optionLabel("cooking", me.cooking),
      them: optionLabel("cooking", them.cooking),
    },
    {
      habit: "guests",
      match: ordinal("guests", me.guests, them.guests),
      you: optionLabel("guests", me.guests),
      them: optionLabel("guests", them.guests),
    },
    {
      habit: "quiet",
      match: quietMatch(me.quiet, them.quiet),
      you: optionLabel("quiet", me.quiet),
      them: optionLabel("quiet", them.quiet),
    },
    {
      habit: "smoking",
      match: me.smoking === them.smoking ? 1 : 0,
      you: optionLabel("smoking", me.smoking),
      them: optionLabel("smoking", them.smoking),
    },
    {
      habit: "clean",
      match: ordinal("clean", me.clean, them.clean),
      you: optionLabel("clean", me.clean),
      them: optionLabel("clean", them.clean),
    },
  ].map((h) => ({
    ...h,
    habit: h.habit as keyof Habits,
    label: HABIT_LABEL[h.habit as keyof Habits],
  }));
  const habitShare =
    habitLines.reduce((s, h) => s + h.match, 0) / habitLines.length;
  const same = habitLines.filter((h) => h.match === 1).length;
  const habits: ScorePart = {
    id: "habits",
    label: "Shared habits",
    points: Math.round(habitShare * WEIGHTS.habits),
    max: WEIGHTS.habits,
    detail: `${same} of ${habitLines.length} habits match exactly.`,
  };
  const b = budgetPoints(
    me.budgetMin,
    me.budgetMax,
    them.budgetMin,
    them.budgetMax,
  );
  const a = arrivalPoints(me.arrival, them.arrival);
  const l = levelPoints(me.level, them.level);
  const g = languagePoints(me.languages, them.languages);
  const parts: ScorePart[] = [
    habits,
    {
      id: "budget",
      label: "Budget overlap",
      points: b.points,
      max: WEIGHTS.budget,
      detail: b.detail,
    },
    {
      id: "arrival",
      label: "Arrival month",
      points: a.points,
      max: WEIGHTS.arrival,
      detail: a.detail,
    },
    {
      id: "level",
      label: "Level of study",
      points: l.points,
      max: WEIGHTS.level,
      detail: l.detail,
    },
    {
      id: "languages",
      label: "Languages",
      points: g.points,
      max: WEIGHTS.languages,
      detail: g.detail,
    },
  ];
  const score = Math.max(
    0,
    Math.min(
      100,
      parts.reduce((s, p) => s + p.points, 0),
    ),
  );
  return {
    score,
    label: matchLabel(score),
    parts,
    habits: habitLines,
    smokingClash: me.smoking !== them.smoking,
  };
}

/** Matches, best first. Blocked profiles are left out. */
export function rankMatches(
  me: HousemateProfile,
  samples: readonly SampleProfile[],
  blocked: ReadonlySet<string> = new Set(),
) {
  return samples
    .filter((s) => !blocked.has(s.id))
    .map((s) => ({ sample: s, match: compatibility(me, s) }))
    .sort(
      (x, y) =>
        y.match.score - x.match.score ||
        x.sample.name.localeCompare(y.sample.name),
    );
}

// ---------- The profile in this browser ----------

export const PROFILE_STORAGE_KEY = "rabbitnest-housemate-profile";

export type HiState = "waiting" | "accepted";

/** Everything housemates keeps, in one key, only in this browser. */
export interface HousemateStore {
  v: 1;
  profile: HousemateProfile | null;
  hi: Record<string, HiState>;
  blocked: string[];
  reported: string[];
}

export const EMPTY_STORE: HousemateStore = {
  v: 1,
  profile: null,
  hi: {},
  blocked: [],
  reported: [],
};

const pick = <T extends string>(
  v: unknown,
  allowed: readonly T[],
  fallback: T,
): T =>
  typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;

export function sanitizeProfile(raw: unknown): HousemateProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;
  const num = (x: unknown, d: number) =>
    typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 10000
      ? Math.round(x)
      : d;
  const name = typeof v.name === "string" ? v.name.trim().slice(0, 40) : "";
  const levels = ["undergrad", "masters", "phd", "exchange"] as const;
  return {
    name,
    level:
      typeof v.level === "string" &&
      (levels as readonly string[]).includes(v.level)
        ? (v.level as Level)
        : null,
    arrival:
      typeof v.arrival === "string" && /^\d{4}-\d{2}$/.test(v.arrival)
        ? v.arrival
        : null,
    budgetMin: num(v.budgetMin, 800),
    budgetMax: num(v.budgetMax, 1200),
    sleep: pick(v.sleep, ["early", "middle", "late"], "middle"),
    cooking: pick(v.cooking, ["most-days", "sometimes", "rarely"], "sometimes"),
    guests: pick(v.guests, ["rarely", "sometimes", "often"], "sometimes"),
    quiet: pick(v.quiet, ["22", "23", "00", "flexible"], "23"),
    smoking: pick(v.smoking, ["no", "yes"], "no"),
    clean: pick(v.clean, ["tidy", "in-between", "relaxed"], "in-between"),
    languages: Array.isArray(v.languages)
      ? v.languages
          .filter((l): l is string => typeof l === "string")
          .map((l) => l.slice(0, 30))
          .slice(0, 8)
      : [],
    lookingFor: pick(v.lookingFor, ["room", "together"], "together"),
  };
}

export function sanitizeStore(raw: unknown): HousemateStore {
  if (!raw || typeof raw !== "object") return { ...EMPTY_STORE, hi: {} };
  const v = raw as Record<string, unknown>;
  const ids = (x: unknown) =>
    Array.isArray(x)
      ? x.filter(
          (i): i is string => typeof i === "string" && /^[a-z]+-\d{2}$/.test(i),
        )
      : [];
  const hi: Record<string, HiState> = {};
  if (v.hi && typeof v.hi === "object")
    for (const [k, s] of Object.entries(v.hi as Record<string, unknown>))
      if (/^[a-z]+-\d{2}$/.test(k) && (s === "waiting" || s === "accepted"))
        hi[k] = s;
  return {
    v: 1,
    profile: sanitizeProfile(v.profile),
    hi,
    blocked: ids(v.blocked),
    reported: ids(v.reported),
  };
}
