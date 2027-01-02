// Shapes of the rows in our CSV files.

export interface ScoreRow {
  date: string;
  ticker: string;
  score: number;
  stories: number;
  trusted_sources: number;
  avg_surprise: number;
  company: string;
  on_watchlist: boolean;
  pick_eligible: boolean;
  // Added Dec 2026. Older days do not have these, so they can be empty.
  avg_score?: number | null;           // average story score
  independent_trusted?: number | null; // trusted stories from the general feeds
  pick_rank?: number | null;           // 1 = the day's pick, 2 = second, empty = not picked
}

export interface NewsRow {
  published: string;
  source: string;
  title: string;
  link: string;
  tickers: string;
  sentiment: number;
  surprise: number;
}

export interface ScorecardRow extends ScoreRow {
  day_return: number;
  market_return: number;
  beat_market: number;
  hit: boolean | null;
}

export interface PriceRow {
  date: string;
  ticker: string;
  open: number;
  close: number;
  day_return: number;
}

