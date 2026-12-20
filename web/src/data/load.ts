// Downloads the CSV files from the GitHub repo and turns them into typed rows.
import Papa from "papaparse";
import type { GapOpportunityRow, GapSnapshotRow, NewsRow, PriceRow, ScoreRow, ScorecardRow } from "../types";

const BASE = "https://raw.githubusercontent.com/William-franklyn/Market-radar/main/data";

// Python writes booleans as "True"/"False", so we convert them ourselves.
function toBool(v: unknown): boolean | null {
  if (v === true || v === "True" || v === "true") return true;
  if (v === false || v === "False" || v === "false") return false;
  return null;
}

async function loadCsv<T>(path: string): Promise<T[]> {
  const res = await fetch(`${BASE}/${path}?t=${Date.now()}`); // ?t= avoids old cached copies
  if (!res.ok) return []; // file not there yet
  const text = await res.text();
  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  });
  return parsed.data as T[];
}

export async function loadScores(): Promise<ScoreRow[]> {
  const rows = await loadCsv<ScoreRow>("daily_scores.csv");
  return rows.map((r) => ({
    ...r,
    on_watchlist: toBool(r.on_watchlist) ?? false,
    pick_eligible: toBool(r.pick_eligible) ?? false,
  }));
}

export async function loadNews(day: string): Promise<NewsRow[]> {
  return loadCsv<NewsRow>(`news/${day}.csv`);
}

export async function loadScorecard(): Promise<ScorecardRow[]> {
  const rows = await loadCsv<ScorecardRow>("scorecard.csv");
  return rows.map((r) => ({
    ...r,
    on_watchlist: toBool(r.on_watchlist) ?? false,
    pick_eligible: toBool(r.pick_eligible) ?? false,
    hit: toBool(r.hit),
  }));
}

export async function loadPrices(): Promise<PriceRow[]> {
  return loadCsv<PriceRow>("prices.csv");
}

export async function loadGapSnapshots(): Promise<GapSnapshotRow[]> {
  const rows = await loadCsv<GapSnapshotRow>("gap_snapshots.csv");
  return rows.map((r) => ({ ...r, fresh: toBool(r.fresh) ?? false }));
}

export async function loadGapOpportunities(): Promise<GapOpportunityRow[]> {
  const rows = await loadCsv<GapOpportunityRow>("gap_opportunities.csv");
  return rows.map((r) => ({
    ...r,
    blocked: toBool(r.blocked) ?? false,
    check_data: toBool(r.check_data) ?? false,
    paper_trade: toBool(r.paper_trade) ?? false,
  }));
}

// Asks GitHub when the morning scan last saved data.
export async function loadLastUpdated(): Promise<Date | null> {
  try {
    const res = await fetch(
      "https://api.github.com/repos/William-franklyn/Market-radar/commits?path=data/daily_scores.csv&per_page=1"
    );
    if (!res.ok) return null;
    const commits = await res.json();
    return commits.length ? new Date(commits[0].commit.committer.date) : null;
  } catch {
    return null;
  }
}
