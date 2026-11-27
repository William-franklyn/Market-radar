import type { ScoreRow } from "../types";
import { fmt, signClass } from "../format";

export function Leaderboard({ rows }: { rows: ScoreRow[] }) {
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  return (
    <div className="panel span-6">
      <h2>All companies in the news</h2>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Ticker</th><th>Company</th>
              <th className="num">Score</th><th className="num">Stories</th>
              <th className="num">Trusted</th><th className="num">Surprise</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.ticker}>
                <td className="ticker" style={{ fontSize: 13 }}>{r.ticker}</td>
                <td>{r.company}</td>
                <td className={`num ${signClass(r.score)}`}>{fmt(r.score)}</td>
                <td className="num">{r.stories}</td>
                <td className="num">{r.trusted_sources}</td>
                <td className="num">{r.avg_surprise?.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
