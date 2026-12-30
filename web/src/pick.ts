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

// The stocks picked on one day, best first.
//
// Every scanned trading day trades. A stock that passes the strict rules
// (pick_rank from radar.py) comes first. On days where nothing passed, and on
// older days saved before radar.py always ranked a top pick, the paper
// strategies still trade that day's best-scoring stocks: highest average story
// score first (total score on old days), using the real open-to-close return
// already recorded in the scorecard. No prices are invented; a day with no
// scan at all simply has no rows and cannot trade.
export function picksForDay<T extends ScoreRow>(dayRows: T[]): T[] {
  if (usesNewRules(dayRows)) {
    const ranked = dayRows
      .filter((r) => isNum(r.pick_rank))
      .sort((a, b) => (a.pick_rank as number) - (b.pick_rank as number));
    if (ranked.length > 0) return ranked;
    const scored = dayRows
      .filter((r) => r.stories > 0 && isNum(r.avg_score))
      .sort((a, b) => (b.avg_score as number) - (a.avg_score as number) || b.score - a.score);
    const positive = scored.filter((r) => (r.avg_score as number) > 0);
    return (positive.length > 0 ? positive : scored).slice(0, 3);
  }
  const oldPicks = dayRows
    .filter((r) => r.pick_eligible && r.score >= OLD_MIN_SCORE)
    .sort((a, b) => b.score - a.score);
  if (oldPicks.length > 0) return oldPicks;
  return dayRows
    .filter((r) => r.stories > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
