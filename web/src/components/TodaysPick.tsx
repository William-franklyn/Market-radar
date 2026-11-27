import type { ScoreRow } from "../types";
import { fmt } from "../format";

// Safety rules for a pick:
// 1. pick_eligible: backed by 2 or more trusted sources
// 2. score of at least MIN_SCORE, so weak news is ignored
const MIN_SCORE = 0.5;

export function TodaysPick({ rows }: { rows: ScoreRow[] }) {
  const candidates = rows
    .filter((r) => r.pick_eligible && r.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score);
  const pick = candidates[0];

  return (
    <div className="panel span-12">
      <h2>Today's pick · paper trade</h2>
      {pick ? (
        <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
          <div className="big up">{pick.ticker}</div>
          <div>{pick.company}</div>
          <div className="num up">score {fmt(pick.score)}</div>
          <div className="sub">{pick.stories} stories · {pick.trusted_sources} trusted sources</div>
        </div>
      ) : (
        <div className="sub">
          No pick today. No stock had a score of {MIN_SCORE} or more backed by 2+ trusted sources.
        </div>
      )}
    </div>
  );
}
