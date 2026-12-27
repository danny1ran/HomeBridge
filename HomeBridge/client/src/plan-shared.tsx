// Pieces shared by My plan and the three pages it links to (housing, scam check,
// housemates). Only the v7 patterns: the client's navy editorial band (as on /safety,
// /about and /landlords), the label, the source line.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { longDate } from "./uni/plan-context";
import type { UniId } from "./uni/types";
import type { UniversityIndexEntry } from "./uni/universities";
import type { HomeFilter } from "./features/housing/campus-housing";

/** The client's /map city for each campus. */
export const MAP_CITY: Record<UniId, string> = {
  york: "North York",
  uoft: "Toronto",
  tmu: "Toronto",
  mcmaster: "Hamilton",
  waterloo: "Waterloo",
};

/** The client's /map for this campus, carrying the budget and room type when they are set. */
export function mapLinkFor(
  uni: UniversityIndexEntry,
  filter: HomeFilter = {},
): string {
  const query = new URLSearchParams({
    city: MAP_CITY[uni.id],
    university: uni.campusName,
  });
  if (filter.budget) query.set("max", String(filter.budget));
  if (filter.room) query.set("room_type", filter.room);
  return `/map?${query}`;
}

/** Where a link to a campus we do not have goes: the first question, saying why. */
export function unknownCampus(slug: string | undefined): string {
  const name = (slug ?? "").slice(0, 40);
  return name ? `/start?missing=${encodeURIComponent(name)}` : "/start";
}

export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function Source({
  url,
  date,
  note,
}: {
  url?: string | null;
  date?: string | null;
  note?: string;
}) {
  if (!url) return null;
  return (
    <span className="v7-plan-source">
      Source:{" "}
      <a href={url} target="_blank" rel="noopener noreferrer">
        {hostOf(url)}
        <span className="v7-plan-sr"> (opens in a new tab)</span>
      </a>
      {date ? `, checked ${longDate(date)}` : ""}
      {note ? `. ${note}` : ""}
    </span>
  );
}

/**
 * The header of the pages My plan links to: the client's navy editorial band
 * (label, serif headline, one line), lined up with the page's content below.
 * With `card`, the content under it overlaps the band, as the /safety card does.
 */
export function PlanBand({
  uni,
  page,
  title,
  accent,
  card = false,
  children,
}: {
  uni?: UniversityIndexEntry;
  page: string;
  title: string;
  accent: string;
  card?: boolean;
  children?: ReactNode;
}) {
  return (
    <header
      className="v7-editorial-hero v7-plan-band"
      data-card={card || undefined}
    >
      <div className="v7-wrap">
        <p className="v7-label">
          {uni ? (
            <Link to={`/u/${uni.id}`}>Your plan</Link>
          ) : (
            <Link to="/safety">Rental safety</Link>
          )}{" "}
          · {page}
        </p>
        <h1 id="v7-sub-title">
          {title} <em>{accent}</em>
        </h1>
        {children && <p>{children}</p>}
      </div>
    </header>
  );
}
