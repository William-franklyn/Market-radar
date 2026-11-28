import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ScorecardRow } from "../types";
import { pct } from "../format";

// Same safety rules as Today's Pick.
const MIN_SCORE = 0.5;
// Trading cost per trade (buy + sell), as a fraction. 0.001 = 0.1%.
const COST = 0.001;
const START = 10000; // pretend starting money in dollars

export function PaperTrading({ rows }: { rows: ScorecardRow[] }) {
  // Group the checked rows by day.
  const byDay = new Map<string, ScorecardRow[]>();
  for (const r of rows) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  const days = [...byDay.keys()].sort();

  let strategy = START;
  let market = START;
  let trades = 0;
  let wins = 0;
  const data: { date: string; Strategy: number; Market: number }[] = [];

  for (const d of days) {
    const dayRows = byDay.get(d)!;
    const pick = dayRows
      .filter((r) => r.pick_eligible && r.score >= MIN_SCORE)
      .sort((a, b) => b.score - a.score)[0];
    if (pick) {
      const result = pick.day_return - COST; // buy at the open, sell at the close
      strategy *= 1 + result;
      trades += 1;
      if (result > 0) wins += 1;
    } // no pick = stay in cash that day
    market *= 1 + dayRows[0].market_return; // SPY that day
    data.push({ date: d, Strategy: Math.round(strategy), Market: Math.round(market) });
  }

  return (
    <div className="panel span-12">
      <h2>Paper trading · ${START.toLocaleString()} pretend money · {pct(COST, 1)} cost per trade</h2>
      {data.length === 0 ? (
        <div className="sub">No finished trading days yet. The first results come after Monday's close.</div>
      ) : (
        <>
          <div className="sub" style={{ marginBottom: 8 }}>
            Strategy: ${Math.round(strategy).toLocaleString()} ({pct(strategy / START - 1, 1)}) ·
            Market (SPY): ${Math.round(market).toLocaleString()} ({pct(market / START - 1, 1)}) ·
            {trades} trades, {wins} wins
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={data}>
              <CartesianGrid stroke="#1f2833" />
              <XAxis dataKey="date" stroke="#6e7681" fontSize={11} />
              <YAxis stroke="#6e7681" fontSize={11} domain={["auto", "auto"]} />
              <Tooltip contentStyle={{ background: "#11161f", border: "1px solid #1f2833" }} />
              <Legend />
              <Line type="monotone" dataKey="Strategy" stroke="#f0b429" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="Market" stroke="#6e7681" strokeWidth={1} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </>
      )}
    </div>
  );
}
