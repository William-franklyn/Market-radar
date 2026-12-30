import type { ScoreRow } from "../types";
import { fmt } from "../format";
import { picksForDay, usesNewRules } from "../pick";

// The rules themselves live in radar.py: a stock with 2+ trusted stories from
// the general news feeds (not our extra watchlist searches) and an average
// story score of 0.3 or more ranks first. Every trading day trades, so if
// nothing passes, the day's best average score is still today's top pick.
export function TodaysPick({ rows }: { rows: ScoreRow[] }) {
  const pick = picksForDay(rows)[0];
  const newRules = usesNewRules(rows);

  return (
    <div className="panel span-12">
      <h2>Today's pick · paper trade</h2>
      {pick ? (
        <div style={{ display: "flex", alignItems: "baseline", gap: 24, flexWrap: "wrap" }}>
          <div className="big up">{pick.ticker}</div>
          <div>{pick.company}</div>
          {newRules ? (
            <div className="num up">avg story score {fmt(pick.avg_score ?? 0)}</div>
          ) : (
            <div className="num up">score {fmt(pick.score)}</div>
          )}
          <div className="sub">
            {pick.stories} stories · {pick.trusted_sources} trusted
            {newRules ? ` (${pick.independent_trusted ?? 0} from general feeds)` : ""}
            {pick.on_watchlist ? "" : " · found outside the watchlist"}
          </div>
        </div>
      ) : (
        <div className="sub">No scored stocks this day, so there is no top pick to trade.</div>
      )}
    </div>
  );
}
