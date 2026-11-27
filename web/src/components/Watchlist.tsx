import type { ScoreRow } from "../types";
import { fmt, signClass } from "../format";

const WATCHLIST = ["AAPL", "NVDA", "TSLA"];

export function Watchlist({ rows }: { rows: ScoreRow[] }) {
  return (
    <>
      {WATCHLIST.map((t) => {
        const r = rows.find((x) => x.ticker === t);
        return (
          <div className="panel span-4" key={t}>
            <h2>Watchlist</h2>
            <div className="ticker">{t}</div>
            {r ? (
              <>
                <div className={`big ${signClass(r.score)}`}>{fmt(r.score)}</div>
                <div className="sub">
                  {r.stories} stories · {r.trusted_sources} trusted ·{" "}
                  {r.pick_eligible ? <span className="badge ok">ELIGIBLE</span> : <span className="badge">NOT ELIGIBLE</span>}
                </div>
              </>
            ) : (
              <div className="big flat">—</div>
            )}
          </div>
        );
      })}
    </>
  );
}
