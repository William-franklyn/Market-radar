import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ScoreRow } from "../types";

const COLORS: Record<string, string> = { AAPL: "#4ea8ff", NVDA: "#26d07c", TSLA: "#f0b429" };

export function ScoreChart({ rows }: { rows: ScoreRow[] }) {
  // Turn rows into one point per day: { date, AAPL, NVDA, TSLA }
  const byDate = new Map<string, Record<string, number | string>>();
  for (const r of rows) {
    if (!(r.ticker in COLORS)) continue;
    const point = byDate.get(r.date) ?? { date: r.date };
    point[r.ticker] = r.score;
    byDate.set(r.date, point);
  }
  const data = [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));

  return (
    <div className="panel span-6">
      <h2>Watchlist score history</h2>
      <ResponsiveContainer width="100%" height={340}>
        <LineChart data={data}>
          <CartesianGrid stroke="#1f2833" />
          <XAxis dataKey="date" stroke="#6e7681" fontSize={11} />
          <YAxis stroke="#6e7681" fontSize={11} />
          <Tooltip contentStyle={{ background: "#11161f", border: "1px solid #1f2833" }} />
          <Legend />
          {Object.entries(COLORS).map(([t, c]) => (
            <Line key={t} type="monotone" dataKey={t} stroke={c} dot={false} strokeWidth={2} connectNulls />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  />
  );
}
