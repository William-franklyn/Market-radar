import type { NewsRow } from "../types";
import { fmt, signClass } from "../format";

export function Headlines({ rows }: { rows: NewsRow[] }) {
  const sorted = [...rows].sort((a, b) => String(b.published).localeCompare(String(a.published)));
  return (
    <div className="panel span-12">
      <h2>Headline feed ({rows.length})</h2>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Time</th><th>Source</th><th>Headline</th><th>Tickers</th>
              <th className="num">Sentiment</th><th className="num">Surprise</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((n, i) => (
              <tr key={i}>
                <td className="sub" style={{ whiteSpace: "nowrap" }}>{String(n.published).slice(11, 16)}</td>
                <td className="sub">{n.source}</td>
                <td><a href={n.link} target="_blank" rel="noreferrer">{n.title}</a></td>
                <td className="sub">{String(n.tickers).replace(/[[\]']/g, "")}</td>
                <td className={`num ${signClass(n.sentiment)}`}>{fmt(n.sentiment, 1)}</td>
                <td className="num">{n.surprise?.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
