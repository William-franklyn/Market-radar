import { useEffect, useMemo, useState } from "react";
import type { NewsRow, ScoreRow, ScorecardRow } from "./types";
import { loadNews, loadScorecard, loadScores } from "./data/load";
import { Watchlist } from "./components/Watchlist";
import { Leaderboard } from "./components/Leaderboard";
import { ScoreChart } from "./components/ScoreChart";
import { Headlines } from "./components/Headlines";
import { Analysis } from "./components/Analysis";

export default function App() {
  const [scores, setScores] = useState<ScoreRow[]>([]);
  const [card, setCard] = useState<ScorecardRow[]>([]);
  const [news, setNews] = useState<NewsRow[]>([]);
  const [day, setDay] = useState("");
  const [loading, setLoading] = useState(true);

  // Load scores and scorecard once when the page opens.
  useEffect(() => {
    Promise.all([loadScores(), loadScorecard()]).then(([s, c]) => {
      setScores(s);
      setCard(c);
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

  return (
    <>
      <header className="topbar">
        <div className="brand">MARKET RADAR</div>
        <div className="sub">News sentiment terminal · paper trading only · not financial advice</div>
        <select value={day} onChange={(e) => setDay(e.target.value)}>
          {days.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </header>

      {loading ? (
        <div className="grid"><div className="panel span-12 sub">Loading data…</div></div>
      ) : (
        <main className="grid">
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
