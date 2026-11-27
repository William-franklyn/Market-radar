import type { ScorecardRow } from "../types";
import { correlation, hitRate, perTicker, trustedVsUntrusted } from "../analysis/stats";
import { fmt, pct } from "../format";

export function Analysis({ rows }: { rows: ScorecardRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="panel span-12">
        <h2>Analysis</h2>
        <div className="sub">No finished trading days checked yet. Results start after the first real morning scan.</div>
      </div>
    );
  }

  const overall = hitRate(rows);
  const split = trustedVsUntrusted(rows);
  const corr = correlation(rows.map((r) => r.score), rows.map((r) => r.day_return));
  const tickers = perTicker(rows);

  return (
    <>
      <div className="panel span-4">
        <h2>Direction hit rate</h2>
        <div className="big">{pct(overall.rate)}</div>
        <div className="sub">{overall.hits} of {overall.total} checks · coin flip is 50%</div>
      </div>
      <div className="panel span-4">
        <h2>Trusted vs untrusted</h2>
        <div className="big">{pct(split.trusted.rate)} <span className="sub">vs</span> {pct(split.untrusted.rate)}</div>
        <div className="sub">2+ trusted sources ({split.trusted.total}) vs fewer ({split.untrusted.total})</div>
      </div>
      <div className="panel span-4">
        <h2>Score vs return correlation</h2>
        <div className="big">{fmt(corr)}</div>
        <div className="sub">+1 perfect link · 0 no link · needs weeks of data</div>
      </div>
      <div className="panel span-12">
        <h2>By company</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr><th>Ticker</th><th className="num">Checks</th><th className="num">Hit rate</th><th className="num">Avg day return</th></tr>
            </thead>
            <tbody>
              {tickers.map((t) => (
                <tr key={t.ticker}>
                  <td className="ticker" style={{ fontSize: 13 }}>{t.ticker}</td>
                  <td className="num">{t.total}</td>
                  <td className="num">{pct(t.rate)}</td>
                  <td className="num">{pct(t.avgReturn, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
