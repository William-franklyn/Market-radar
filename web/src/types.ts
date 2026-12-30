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

// Gap Radar: one row per listing per day (data/gap_snapshots.csv).
export interface GapSnapshotRow {
  date: string;
  group: string;
  exchange: string;
  symbol: string;
  currency: string;
  local_price: number | null;
  last_trade: string;
  days_since_trade: number;
  volume: number | null;
  usd_price: number | null;
  fresh: boolean;
  gold_value_usd: number | null;
}

// Gap Radar: cheapest vs dearest fresh listing per group per day (data/gap_opportunities.csv).
export interface GapOpportunityRow {
  date: string;
  group: string;
  buy_on: string;
  sell_on: string;
  buy_usd: number;
  sell_usd: number;
  gap: number;
  net_gap: number;
  blocked: boolean;
  check_data: boolean;
  paper_trade: boolean;
  exit_date: string | null;
  exit_sell_usd: number | null;
  result: number | null; // what the paper trade made after costs, filled in a few days later
}
