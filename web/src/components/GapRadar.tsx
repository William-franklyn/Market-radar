import type { GapOpportunityRow, GapSnapshotRow } from "../types";
import { pct } from "../format";

export const GAP_START = 10000; // pretend money in the Gap Radar account, in dollars
const STAKE = 1000; // each paper trade uses this much (10% of the start), if the cash is there

interface Account {
  cash: number;
  tied: number; // money sitting in trades whose shares are still moving
  taken: Set<string>; // trades the account could afford
  skipped: number; // trades with no free cash left
}

// Replays every paper trade in date order through one $10,000 account.
// Money comes back on the day a trade is sold, so it can be used again.
export function runAccount(opps: GapOpportunityRow[]): Account {
  const trades = opps.filter((o) => o.paper_trade);
  type Ev = { date: string; kind: 0 | 1; o: GapOpportunityRow }; // 0 = sell first, 1 = buy
  const events: Ev[] = [];
  for (const o of trades) {
    events.push({ date: o.date, kind: 1, o });
    if (o.exit_date && o.result !== null && o.result !== undefined) events.push({ date: o.exit_date, kind: 0, o });
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.kind - b.kind);
  const acc: Account = { cash: GAP_START, tied: 0, taken: new Set(), skipped: 0 };
  const key = (o: GapOpportunityRow) => o.date + o.group;
  for (const e of events) {
    if (e.kind === 1) {
      if (acc.cash >= STAKE) {
        acc.cash -= STAKE;
        acc.tied += STAKE;
        acc.taken.add(key(e.o));
      } else acc.skipped += 1;
    } else if (acc.taken.has(key(e.o))) {
      acc.tied -= STAKE;
      acc.cash += STAKE * (1 + (e.o.result as number));
    }
  }
  return acc;
}

function money(n: number | null | undefined, digits = 4): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "-";
  return "$" + n.toFixed(digits);
}

function signed(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "-";
  return (n > 0 ? "+" : "") + (n * 100).toFixed(digits) + "%";
}

function tag(o: GapOpportunityRow) {
  if (o.blocked) return <span className="badge" title="Money can't move freely here">trap</span>;
  if (o.check_data) return <span className="badge" title="Too big to be real, probably bad data">check data</span>;
  if (o.paper_trade) return <span className="badge ok">paper trade</span>;
  return <span className="sub">too small</span>;
}

// Shows, for each company listed on several African exchanges, every listing's
// last real trade in dollars, which ones are too old to trust, and the gap
// between the cheapest and dearest fresh listing after trading costs.
export function GapRadar({ snaps, opps }: { snaps: GapSnapshotRow[]; opps: GapOpportunityRow[] }) {
  const days = [...new Set(snaps.map((r) => r.date))].sort();
  const latest = days[days.length - 1];

  if (!latest) {
    return (
      <div className="panel span-12">
        <h2>Gap Radar · African cross-listings</h2>
        <div className="sub">No gap data yet. It runs every weekday after African markets close.</div>
      </div>
    );
  }

  const today = snaps.filter((r) => r.date === latest);
  const groups = [...new Set(today.map((r) => r.group))];
  const todaysOpps = new Map(opps.filter((o) => o.date === latest).map((o) => [o.group, o]));

  // Paper trades that have finished (shares moved and sold).
  const settled = opps.filter((o) => o.paper_trade && o.result !== null && o.result !== undefined);
  const open = opps.filter((o) => o.paper_trade && (o.result === null || o.result === undefined));
  const wins = settled.filter((o) => (o.result as number) > 0).length;
  const acc = runAccount(opps);
  const value = acc.cash + acc.tied; // trades still moving are counted at what we paid
  const totalProfit = value - GAP_START;

  return (
    <div className="panel span-12">
      <h2>Gap Radar · African cross-listings · {latest}</h2>
      <div className="sub" style={{ marginBottom: 8 }}>
        Same share, different exchanges, converted to US dollars. Grey rows haven't traded recently, so their
        price is just an old number and is ignored. Gaps are shown after an assumed trading cost.
        Paper trading only · not financial advice.
      </div>

      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Company</th>
              <th>Exchange</th>
              <th className="num">Local price</th>
              <th className="num">In dollars</th>
              <th className="num">Last trade</th>
              <th className="num">Gap / after costs</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const rows = today.filter((r) => r.group === g);
              const o = todaysOpps.get(g);
              return rows.map((r, i) => (
                <tr key={g + r.exchange} style={r.fresh ? undefined : { opacity: 0.45 }}>
                  <td>{i === 0 ? g : ""}</td>
                  <td>
                    {r.exchange}
                    {o && r.exchange === o.buy_on && <span className="up"> buy</span>}
                    {o && r.exchange === o.sell_on && <span className="down"> sell</span>}
                  </td>
                  <td className="num">
                    {r.local_price === null || r.local_price === undefined ? "-" : r.local_price.toLocaleString()} {r.currency}
                  </td>
                  <td className="num">
                    {money(r.usd_price)}
                    {r.gold_value_usd ? <div className="sub">gold value {money(r.gold_value_usd)}</div> : null}
                  </td>
                  <td className="num">
                    {r.last_trade}
                    {!r.fresh && <div className="sub">{r.days_since_trade} days ago</div>}
                  </td>
                  <td className="num">
                    {i === 0 && o ? (
                      <>
                        {signed(o.gap)} / <span className={o.net_gap > 0 ? "up" : "down"}>{signed(o.net_gap)}</span>
                      </>
                    ) : i === 0 ? (
                      <span className="sub">needs 2 fresh prices</span>
                    ) : null}
                  </td>
                  <td>{i === 0 && o ? tag(o) : null}</td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>

      <h2 style={{ marginTop: 14 }}>
        Paper account · ${GAP_START.toLocaleString()} start · ${STAKE.toLocaleString()} per trade · bought cheap, sold
        dear after the shares moved
      </h2>
      {settled.length === 0 && open.length === 0 ? (
        <div className="sub">No paper trades yet: no fresh gap has beaten the trading cost.</div>
      ) : (
        <>
          <div style={{ marginBottom: 4 }}>
            Account value <b>${value.toFixed(2)}</b>{" "}
            <span className={totalProfit >= 0 ? "up" : "down"}>({signed(totalProfit / GAP_START, 2)})</span> · cash $
            {acc.cash.toFixed(2)} · in moving trades ${acc.tied.toFixed(0)}
            {acc.skipped > 0 && <span className="sub"> · {acc.skipped} skipped, no free cash</span>}
          </div>
          <div className="sub" style={{ marginBottom: 6 }}>
            Finished: {settled.length} · won {wins} ({settled.length ? pct(wins / settled.length) : "-"}) · total{" "}
            <span className={totalProfit >= 0 ? "up" : "down"}>
              {totalProfit >= 0 ? "+" : "−"}${Math.abs(totalProfit).toFixed(2)}
            </span>{" "}
            · still moving: {open.length}
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Company</th>
                  <th>Buy → sell</th>
                  <th className="num">Gap at start</th>
                  <th className="num">Sold on</th>
                  <th className="num">Result after costs</th>
                </tr>
              </thead>
              <tbody>
                {[...settled, ...open]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((o) => (
                    <tr key={o.date + o.group}>
                      <td>{o.date}</td>
                      <td>{o.group}</td>
                      <td>
                        {o.buy_on} → {o.sell_on}
                      </td>
                      <td className="num">{signed(o.net_gap)}</td>
                      <td className="num">{o.exit_date ?? <span className="sub">shares moving</span>}</td>
                      <td className="num">
                        {o.result === null || o.result === undefined ? (
                          "-"
                        ) : (
                          <span className={o.result > 0 ? "up" : "down"}>{signed(o.result)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
