import type { ScorecardRow } from "../types";
import { simulate, START } from "./PaperTrading";

function dollars(n: number): string {
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function Card({ name, how, start, value }: { name: string; how: string; start: number; value: number }) {
  const profit = value - start;
  const cls = profit > 0 ? "up" : profit < 0 ? "down" : "flat";
  return (
    <div className="account">
      <div className="sub">{name}</div>
      <div className="account-value">{dollars(value)}</div>
      <div className={cls}>
        {profit >= 0 ? "+" : "-"}
        {dollars(Math.abs(profit))} ({profit >= 0 ? "+" : "-"}
        {Math.abs((profit / start) * 100).toFixed(2)}%)
      </div>
      <div className="sub">{how}</div>
    </div>
  );
}

// A small "bank statement" at the top of the page: each pretend account, what
// it started with, what it is worth now, and the profit or loss.
export function Accounts({ card }: { card: ScorecardRow[] }) {
  const news = simulate(card);
  const total = news.top1 + news.top3;
  const totalStart = START * 2;

  return (
    <div className="panel span-12">
      <h2>My paper accounts · pretend money · not financial advice</h2>
      <div className="accounts">
        <Card name="Top pick (Market Radar)" how="Buys the day's top pick, US stocks" start={START} value={news.top1} />
        <Card name="Combined pick (Top 3)" how="Equal split across the day's top 3 picks" start={START} value={news.top3} />
        <Card name="Total" how={`Started with ${dollars(totalStart)}`} start={totalStart} value={total} />
      </div>
    </div>
  );
}
