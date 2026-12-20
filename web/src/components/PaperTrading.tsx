import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ScorecardRow } from "../types";
import { pct } from "../format";
import { picksForDay } from "../pick";

// Trading cost per trade (buy + sell), as a fraction. 0.001 = 0.1%.
const COST = 0.001;
export const START = 10000; // pretend starting money for EACH strategy, in dollars

// One day's return for a basket with a number of equal slots.
// Each filled slot pays the trading cost; empty slots stay in cash (0% return).
function basketReturn(picks: ScorecardRow[], slots: number): number {
  const used = picks.slice(0, slots);
  return used.reduce((sum, r) => sum + (r.day_return - COST), 0) / slots;
}

interface Summary {
  name: string;
  value: number;
  tradeDays: number;
  wins: number | null;
  color: string;
}

// Replays every checked day through the pretend accounts. Exported so the
// Accounts summary at the top of the page shows the same numbers.
export function simulate(rows: ScorecardRow[]) {
  // Group the checked rows by day.
  const byDay = new Map<string, ScorecardRow[]>();
  for (const r of rows) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  const days = [...byDay.keys()].sort();

  let top1 = START;
  let top3 = START;
  let market = START;
  let tradeDays = 0;
  let top1Wins = 0;
  let top3Wins = 0;
  const data: { date: string; "Top pick": number; "Top 3": number; Market: number }[] = [];

  for (const d of days) {
    const dayRows = byDay.get(d)!;
    const picks = picksForDay(dayRows); // same rules as Today's Pick
    if (picks.length > 0) {
      const r1 = basketReturn(picks, 1);
      const r3 = basketReturn(picks, 3);
      top1 *= 1 + r1;
      top3 *= 1 + r3;
      tradeDays += 1;
      if (r1 > 0) top1Wins += 1;
      if (r3 > 0) top3Wins += 1;
    } // no pick = both strategies stay in cash that day
    market *= 1 + dayRows[0].market_return; // SPY that day
    data.push({ date: d, "Top pick": Math.round(top1), "Top 3": Math.round(top3), Market: Math.round(market) });
  }

  return { top1, top3, market, tradeDays, top1Wins, top3Wins, data, days };
}

export function PaperTrading({ rows }: { rows: ScorecardRow[] }) {
  const { top1, top3, market, tradeDays, top1Wins, top3Wins, data, days } = simulate(rows);

  const summary: Summary[] = [
    { name: "Top pick", value: top1, tradeDays, wins: top1Wins, color: "#f0b429" },
    { name: "Top 3 (equal split)", value: top3, tradeDays, wins: top3Wins, color: "#4ea8ff" },
    { name: "Market (SPY)", value: market, tradeDays: days.length, wins: null, color: "#6e7681" },
  ];

  return (
    <div className="panel span-12">
      <h2>Paper trading · ${START.toLocaleString()} per strategy · {pct(COST, 1)} cost per trade</h2>
      {data.length === 0 ? (
        <div className="sub">No finished trading days yet.</div>
      ) : (
        <>
          <table style={{ marginBottom: 10 }}>
            <thead>
              <tr>
                <th>Strategy</th>
                <th className="num">Value</th>
                <th className="num">Return</th>
                <th className="num">Days traded</th>
                <th className="num">Winning days</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((s) => (
                <tr key={s.name}>
                  <td style={{ color: s.color, fontWeight: 600 }}>{s.name}</td>
                  <td className="num">${Math.round(s.value).toLocaleString()}</td>
                  <td className={`num ${s.value > START ? "up" : s.value < START ? "down" : "flat"}`}>
                    {s.value > START ? "+" : ""}{pct(s.value / START - 1, 2)}
                  </td>
                  <td className="num">{s.tradeDays}</td>
                  <td className="num">{s.wins === null ? "-" : s.wins}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={data}>
              <CartesianGrid stroke="#1f2833" />
              <XAxis dataKey="date" stroke="#6e7681" fontSize={11} />
              <YAxis stroke="#6e7681" fontSize={11} domain={["auto", "auto"]} />
              <Tooltip contentStyle={{ background: "#11161f", border: "1px solid #1f2833" }} />
              <Legend />
              <Line type="monotone" dataKey="Top pick" stroke="#f0b429" strokeWidth={2} dot />
              <Line type="monotone" dataKey="Top 3" stroke="#4ea8ff" strokeWidth={2} dot />
              <Line type="monotone" dataKey="Market" stroke="#6e7681" strokeWidth={1} dot />
            </LineChart>
          </ResponsiveContainer>
        </>
      )}
    </div>
  );
}
