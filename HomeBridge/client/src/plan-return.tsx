// One quiet way back to the student's plan from the client's own pages (/map and a
// home's page), in the style of their "← Back to map" link. It shows only when a plan
// is saved in this browser; nothing is read from anywhere else.
import { Link } from "react-router-dom";
import { readPlanContext } from "./uni/plan-context";
import { uniById, type UniversityIndexEntry } from "./uni/universities";

/** The campus of the plan saved in this browser, if there is one. */
export function savedPlanUni(): UniversityIndexEntry | undefined {
  return uniById(readPlanContext().uniId);
}

/** "/u/york/housing" → York; anything else → undefined. */
export function housingUni(
  path: string | undefined,
): UniversityIndexEntry | undefined {
  const match = /^\/u\/([a-z]+)\/housing$/.exec(path ?? "");
  return match ? uniById(match[1]) : undefined;
}

export function PlanReturnLink({ className = "" }: { className?: string }) {
  const uni = savedPlanUni();
  if (!uni) return null;
  return (
    <Link
      className={`rental-back-link v7-plan-return ${className}`.trim()}
      to={`/u/${uni.id}`}
    >
      Your plan for {uni.short} →
    </Link>
  );
}
