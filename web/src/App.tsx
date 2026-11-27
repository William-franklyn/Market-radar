import { useEffect, useMemo, useState } from "react";
import type { NewsRow, ScoreRow, ScorecardRow } from "./types";
import { loadLastUpdated, loadNews, loadScorecard, loadScores } from "./data/load";
import { Watchlist } from "./components/Watchlist";
import { Leaderboard } from "./components/Leaderboard";
import { ScoreChart } from "./components/ScoreChart";
import { Headlines } from "./components/Headlines";
import { Analysis } from "./components/Analysis";
import { TodaysPick } from "./components/TodaysPick";

export default function App() {
  const [scores, setScores] = useState<ScoreRow[]>([]);
  const [card, setCard] = useState<ScorecardRow[]>([]);
  const [news, setNews] = useState<NewsRow[]>([]);
  const [day, setDay] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);

  // Load scores, scorecard and last-updated time once when the page opens.
  useEffect(() => {
    Promise.all([loadScores(), loadScorecard(), loadLastUpdated()]).then(([s, c, u]) => {
      setScores(s);
      setCard(c);
      setUpdated(u);
      const days = [...new Set(s.map((r) => r.date))].sort().reverse();
      if (days.length) setDay(days[0]);
      setLoading(false);
    });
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
        <select value={day} onChange={(e) => setDay(e.target.value)}>
          {days.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </header>

      {loading ? (
        <div className="grid"><div className="panel span-12 sub">Loading data…</div></div>
      ) : (
        <main className="grid">
          <TodaysPick rows={today} />
          <Watchlist rows={today} />
          <Leaderboard rows={today} />
          <ScoreChart rows={scores} />
          <Headlines rows={news} />
          <Analysis rows={card} />
        </main>
      )}
    </>
  );
}
