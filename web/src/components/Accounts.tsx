import type { GapOpportunityRow, ScorecardRow } from "../types";
import { simulate, START } from "./PaperTrading";
import { GAP_START, runAccount } from "./GapRadar";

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
export function Accounts({ card, gapOpps }: { card: ScorecardRow[]; gapOpps: GapOpportunityRow[] }) {
  const news = simulate(card);
  const gap = runAccount(gapOpps);
  const gapValue = gap.cash + gap.tied;

  const total = news.top1 + gapValue;
  const totalStart = START + GAP_START;

  return (
    <div className="panel span-12">
      <h2>My paper accounts · pretend money · not financial advice</h2>
      <div className="accounts">
        <Card name="News picks (Market Radar)" how="Buys the day's top pick, US stocks" start={START} value={news.top1} />
        <Card name="Price gaps (Gap Radar)" how="Buys cheap, sells dear across exchanges" start={GAP_START} value={gapValue} />
        <Card name="Total" how={`Started with ${dollars(totalStart)}`} start={totalStart} value={total} />
      </div>
    </div>
  );
}
