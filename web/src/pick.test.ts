import { describe, expect, it } from "vitest";
import { picksForDay } from "./pick";
import type { ScoreRow } from "./types";

function row(p: Partial<ScoreRow>): ScoreRow {
  return {
    date: "2026-12-03", ticker: "AAPL", score: 0, stories: 1, trusted_sources: 0,
    avg_surprise: 0, company: "", on_watchlist: false, pick_eligible: false, ...p,
  };
}

describe("picksForDay", () => {
  it("new rules: follows pick_rank from radar.py, even if another stock has a bigger total", () => {
    const rows = [
      row({ ticker: "TSLA", score: 8, avg_score: 0.1, pick_eligible: true, pick_rank: null }),
      row({ ticker: "MU", score: 1.2, avg_score: 0.6, pick_eligible: true, pick_rank: 1 }),
      row({ ticker: "AMD", score: 0.9, avg_score: 0.45, pick_eligible: true, pick_rank: 2 }),
    ];
    expect(picksForDay(rows).map((r) => r.ticker)).toEqual(["MU", "AMD"]);
  });

  it("new rules: no pick_rank still trades the day's best average scores", () => {
    const rows = [
      row({ ticker: "TSLA", score: 8, avg_score: 0.1, pick_eligible: true }),
      row({ ticker: "GM", score: 0.28, avg_score: 0.28 }),
      row({ ticker: "NVDA", score: 0, stories: 0, avg_score: 0 }),
      row({ ticker: "AMD", score: -0.2, avg_score: -0.2 }),
    ];
    expect(picksForDay(rows).map((r) => r.ticker)).toEqual(["GM", "TSLA"]);
  });

  it("new rules: even an all-negative day trades its best-scoring stock", () => {
    const rows = [
      row({ ticker: "TSLA", score: -0.5, avg_score: -0.5 }),
      row({ ticker: "AMD", score: -0.1, avg_score: -0.1 }),
    ];
    expect(picksForDay(rows).map((r) => r.ticker)).toEqual(["AMD", "TSLA"]);
  });

  it("old days keep the old rule (total score of 0.5+ and eligible)", () => {
    const rows = [
      row({ ticker: "TSLA", score: 7.97, pick_eligible: true }),
      row({ ticker: "SMMT", score: 0.9, pick_eligible: false }),
    ];
    expect(picksForDay(rows).map((r) => r.ticker)).toEqual(["TSLA"]);
  });
});
