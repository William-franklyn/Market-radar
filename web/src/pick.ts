// The pick rules live in radar.py. This file only reads them, so Today's Pick
// and Paper Trading always agree.
import type { ScoreRow } from "./types";

// Days scanned before the new rules had no pick_rank. For those days we keep the
// old rule, so the history shows what was really picked at the time.
const OLD_MIN_SCORE = 0.5;

function isNum(v: unknown): v is number {
  return typeof v === "number" && !Number.isNaN(v);
}

// Is this day scored with the new rules (any company has an average score)?
export function usesNewRules(dayRows: ScoreRow[]): boolean {
  return dayRows.some((r) => isNum(r.avg_score));
}

// The stocks picked on one day, best first. Empty list = no pick that day.
export function picksForDay<T extends ScoreRow>(dayRows: T[]): T[] {
  if (usesNewRules(dayRows)) {
    return dayRows
      .filter((r) => isNum(r.pick_rank))
      .sort((a, b) => (a.pick_rank as number) - (b.pick_rank as number));
  }
  return dayRows
    .filter((r) => r.pick_eligible && r.score >= OLD_MIN_SCORE)
    .sort((a, b) => b.score - a.score);
}
