import { useEffect, useMemo, useState } from "react";
import type { GapOpportunityRow, GapSnapshotRow, NewsRow, PriceRow, ScoreRow, ScorecardRow } from "./types";
import {
  loadGapOpportunities,
  loadGapSnapshots,
  loadLastUpdated,
  loadNews,
  loadPrices,
  loadScorecard,
  loadScores,
} from "./data/load";
import { Watchlist } from "./components/Watchlist";
import { Leaderboard } from "./components/Leaderboard";
import { ScoreChart } from "./components/ScoreChart";
import { Headlines } from "./components/Headlines";
import { Analysis } from "./components/Analysis";
import { TodaysPick } from "./components/TodaysPick";
import { Prices } from "./components/Prices";
import { PaperTrading } from "./components/PaperTrading";
import { GapRadar } from "./components/GapRadar";
import { Accounts } from "./components/Accounts";

type Theme = "dark" | "light";

export default function App() {
  const [scores, setScores] = useState<ScoreRow[]>([]);
  const [card, setCard] = useState<ScorecardRow[]>([]);
  const [prices, setPrices] = useState<PriceRow[]>([]);
  const [news, setNews] = useState<NewsRow[]>([]);
  const [gapSnaps, setGapSnaps] = useState<GapSnapshotRow[]>([]);
  const [gapOpps, setGapOpps] = useState<GapOpportunityRow[]>([]);
  const [day, setDay] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem("theme") as Theme) || "dark"
  );

  // Apply the theme to the whole page and remember it for next time.
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  // Load scores, scorecard, prices and last-updated time once when the page opens.
  useEffect(() => {
    Promise.all([loadScores(), loadScorecard(), loadPrices(), loadLastUpdated()]).then(([s, c, p, u]) => {
      setScores(s);
      setCard(c);
      setPrices(p);
      setUpdated(u);
      const days = [...new Set(s.map((r) => r.date))].sort().reverse();
      if (days.length) setDay(days[0]);
      setLoading(false);
    });
  }, []);

  // Gap Radar data loads on its own, so a missing file never blocks the rest.
  useEffect(() => {
    loadGapSnapshots().then(setGapSnaps);
    loadGapOpportunities().then(setGapOpps);
  }, []);

  // Load headlines whenever the chosen day changes.
  useEffect(() => {
    if (day) loadNews(day).then(setNews);
  }, [day]);

  const days = useMemo(() => [...new Set(scores.map((r) => r.date))].sort().reverse(), [scores]);
  const today = useMemo(() => scores.filter((r) => r.date === day), [scores, day]);

  const updatedText = updated
    ? "Last scan: " + updated.toLocaleString("en-US", {
        timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric",
        hour: "numeric", minute: "2-digit",
      }) + " ET"
    : "Last scan: unknown";

  return (
    <>
      <header className="topbar">
        <div className="brand">MARKET RADAR</div>
        <div className="sub">
          {updatedText} · paper trading only · not financial advice
        </div>
        <div>
          <button
            className="theme-btn"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? "☀ Light" : "☾ Dark"}
          </button>
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            {days.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
      </header>

      {loading ? (
        <div className="grid"><div className="panel span-12 sub">Loading data…</div></div>
      ) : (
        <main className="grid">
          <Accounts card={card} gapOpps={gapOpps} />
          <TodaysPick rows={today} />
          <Watchlist rows={today} />
          <Prices rows={prices} day={day} />
          <Leaderboard rows={today} />
          <ScoreChart rows={scores} />
          <Headlines rows={news} />
          <PaperTrading rows={card} />
          <Analysis rows={card} />
          <GapRadar snaps={gapSnaps} opps={gapOpps} />
        </main>
      )}
    </>
  );
}
