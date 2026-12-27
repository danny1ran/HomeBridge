// Reads the amounts out of a residence's fee_text, exactly as the official page
// quoted them. Nothing is converted or invented: an amount we cannot place in a
// clear period (per instalment, per term, totals with a meal plan) is left out,
// and the caller shows "See the fees on the official page" instead.
import type { Level, Residence, UniversityData } from "../../uni/types";
import { residencesFor } from "../../uni/data";

export type FeePeriod = "year8" | "month";

export interface FeeFigure {
  amount: number;
  period: FeePeriod;
}

export interface CheapestFee extends FeeFigure {
  residence: Residence;
}

const AMOUNT = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?/g;

/** The words after an amount, up to the next amount. */
function tailAt(text: string, end: number): string {
  const next = text.indexOf("$", end);
  return text.slice(end, next === -1 ? undefined : next);
}

/** Every amount in a fee text whose period is clear: per 8-month year, or a month. */
export function feeFigures(text: string | null | undefined): FeeFigure[] {
  if (!text) return [];
  // Instalment tables (TMU) cannot be turned into a single quoted figure.
  if (/instal+ment/i.test(text)) return [];
  const global: FeePeriod | null =
    /8-month academic year|per 8-month|per academic year/i.test(text)
      ? "year8"
      : /\bper month\b/i.test(text) && !/per term/i.test(text)
        ? "month"
        : null;
  const raw: {
    amount: number;
    period: FeePeriod | null | "skip";
    range: boolean;
  }[] = [];
  for (const match of text.matchAll(AMOUNT)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const amount = Number(`${match[1]!.replace(/,/g, "")}${match[2] ?? ""}`);
    const before = text.slice(Math.max(0, start - 8), start).toLowerCase();
    const tail = tailAt(text, end);
    const lower = tail.toLowerCase();
    let period: FeePeriod | null | "skip";
    if (
      /plus\s*$/.test(before) ||
      /^\s*(non-refundable|application fee|confirmation deposit|admin|flex)/.test(
        lower,
      )
    )
      period = "skip";
    else if (
      /^\s*(per bedroom\s*)?\/\s*month/.test(lower) ||
      /^\s*per (bedroom\/)?month/.test(lower)
    )
      period = "month";
    else if (/^\s*per term/.test(lower) || /^\s*(fall|winter)/.test(lower))
      period = "skip";
    else if (/^\s*(for 8 months|for an 8-month contract)/.test(lower))
      period = "year8";
    else if (
      /^\s*\)/.test(lower) &&
      /per term \($/i.test(text.slice(Math.max(0, start - 10), start))
    )
      period = "year8";
    else if (
      /^\s*(for 8 months)?\)/.test(lower) &&
      /\(\s*$/.test(text.slice(Math.max(0, start - 2), start))
    )
      period = "year8";
    else if (
      /^\s*(for 2 terms|total|for a 4-month|for 12 months|for sept)/.test(lower)
    )
      period = "skip";
    else period = global;
    raw.push({ amount, period, range: /^\s*-\s*$/.test(tail) });
  }
  // "$9,000 - $17,500 per academic year": the low end takes the high end's period.
  for (let i = raw.length - 2; i >= 0; i--) {
    const item = raw[i]!;
    if (item.range && raw[i + 1]!.period !== "skip")
      item.period = raw[i + 1]!.period;
  }
  return raw
    .filter(
      (r): r is { amount: number; period: FeePeriod; range: boolean } =>
        r.period === "year8" || r.period === "month",
    )
    .map(({ amount, period }) => ({ amount, period }));
}

/** The lowest quoted figure across residences, per period (8-month year and monthly). */
export function cheapestFees(
  residences: readonly Residence[],
): Partial<Record<FeePeriod, CheapestFee>> {
  const out: Partial<Record<FeePeriod, CheapestFee>> = {};
  for (const residence of residences) {
    for (const figure of feeFigures(residence.fee_text)) {
      const best = out[figure.period];
      if (!best || figure.amount < best.amount)
        out[figure.period] = { ...figure, residence };
    }
  }
  return out;
}

/**
 * The one figure to quote. Undergrad and exchange: the 8-month year first, then the month.
 * Master's and PhD (who mostly sign 12-month leases): the month first.
 */
export function anchorFee(
  residences: readonly Residence[],
  level?: Level | null,
): CheapestFee | null {
  const fees = cheapestFees(residences);
  return level === "masters" || level === "phd"
    ? (fees.month ?? fees.year8 ?? null)
    : (fees.year8 ?? fees.month ?? null);
}

export function formatAmount(amount: number): string {
  const whole =
    Number.isInteger(amount) || Math.abs(amount - Math.round(amount)) < 0.005;
  return `$${amount.toLocaleString("en-CA", whole ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function periodLabel(period: FeePeriod): string {
  return period === "year8" ? "per 8-month year" : "a month";
}

/** Residences for a level, plus how many more do not say which level they take. */
export function residenceSummary(
  data: Pick<UniversityData, "residences">,
  level: Level | null,
) {
  const forLevel = level ? residencesFor(data, level) : [];
  const all = residencesFor(data, null, { includeUnstated: true });
  const unstated = all.length - residencesFor(data, null).length;
  return { forLevel, unstated, anchor: anchorFee(forLevel, level) };
}

/** The text says the meal plan is inside the quoted fee. */
export function feeIncludesMealPlan(
  feeText: string | null | undefined,
): boolean {
  return /includ\w*\s+(?:the\s+|a\s+)?(?:[\w-]+\s+){0,3}meal plan|incl\.\s*meal plan|meal plan included|room and all-you-can-eat meal plan/i.test(
    feeText ?? "",
  );
}
