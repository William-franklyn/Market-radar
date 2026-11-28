import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { PriceRow } from "../types";
import { pct, signClass } from "../format";

const COLORS: Record<string, string> = { AAPL: "#4ea8ff", NVDA: "#26d07c", TSLA: "#f0b429", SPY: "#6e7681" };

export function Prices({ rows, day }: { rows: PriceRow[]; day: string }) {
  if (rows.length === 0) {
    return (
      <div className="panel span-12">
        <h2>Prices</h2>
        <div className="sub">No price data yet.</div>
      </div>
    );
  }

  // Chart: % change since the first day, so all four lines start at 0 and can be compared.
  const first = new Map<string, number>();
  const byDate = new Map<string, Record<string, number | string>>();
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!first.has(r.ticker)) first.set(r.ticker, r.close);
    const point = byDate.get(r.date) ?? { date: r.date };
    point[r.ticker] = +((r.close / first.get(r.ticker)! - 1) * 100).toFixed(2);
    byDate.set(r.date, point);
  }
  const data = [...byDate.values()];

  // Table: each stock's move on the chosen day (or the latest day we have).
  const days = [...new Set(rows.map((r) => r.date))].sort();
  const shownDay = days.includes(day) ? day : days[days.length - 1];
  const dayRows = rows.filter((r) => r.date === shownDay);

  return (
    <>
      <div className="panel span-4">
        <h2>Price move · {shownDay}</h2>
        <table>
          <thead>
            <tr><th>Ticker</th><th className="num">Close</th><th className="num">Open → close</th></tr>
          </thead>
          <tbody>
            {dayRows.map((r) => (
              <tr key={r.ticker}>
                <td className="ticker" style={{ fontSize: 13 }}>{r.ticker}</td>
                <td className="num">${r.close.toFixed(2)}</td>
                <td className={`num ${signClass(r.day_return * 20)}`}>
                  {r.day_return > 0 ? "+" : ""}{pct(r.day_return, 2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="sub" style={{ marginTop: 8 }}>SPY = the whole market, for comparison</div>
      </div>
      <div className="panel span-8">
        <h2>3-month performance (% change)</h2>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data}>
            <CartesianGrid stroke="#1f2833" />
            <XAxis dataKey="date" stroke="#6e7681" fontSize={11} minTickGap={40} />
            <YAxis stroke="#6e7681" fontSize={11} unit="%" />
            <Tooltip contentStyle={{ background: "#11161f", border: "1px solid #1f2833" }} />
            <Legend />
            {Object.entries(COLORS).map(([t, c]) => (
              <Line key={t} type="monotone" dataKey={t} stroke={c} dot={false} strokeWidth={t === "SPY" ? 1 : 2} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
