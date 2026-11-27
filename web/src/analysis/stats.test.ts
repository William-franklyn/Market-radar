import { describe, expect, it } from "vitest";
import { correlation, hitRate, perTicker, trustedVsUntrusted } from "./stats";
import type { ScorecardRow } from "../types";

// Small helper to make fake rows for testing.
function row(p: Partial<ScorecardRow>): ScorecardRow {
  return {
    date: "2026-11-30", ticker: "AAPL", score: 0, stories: 1, trusted_sources: 0,
    avg_surprise: 0, company: "", on_watchlist: true, pick_eligible: false,
    day_return: 0, market_return: 0, beat_market: 0, hit: null, ...p,
  };
}

describe("hitRate", () => {
  it("counts only rows that were checked", () => {
    const rows = [row({ hit: true }), row({ hit: false }), row({ hit: true }), row({ hit: null })];
    expect(hitRate(rows)).toEqual({ hits: 2, total: 3, rate: 2 / 3 });
  });
  it("returns null rate when there is no data", () => {
    expect(hitRate([]).rate).toBeNull();
  });
});

describe("correlation", () => {
  it("is 1 for a perfect positive link", () => {
    expect(correlation([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
  });
  it("is -1 for a perfect negative link", () => {
    expect(correlation([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
  });
  it("is null with too little data", () => {
    expect(correlation([1, 2], [1, 2])).toBeNull();
  });
});

describe("trustedVsUntrusted", () => {
  it("splits at 2 trusted sources", () => {
    const rows = [row({ trusted_sources: 3, hit: true }), row({ trusted_sources: 0, hit: false })];
    const r = trustedVsUntrusted(rows);
    expect(r.trusted.rate).toBe(1);
    expect(r.untrusted.rate).toBe(0);
  });
});

describe("perTicker", () => {
  it("groups by company", () => {
    const rows = [row({ ticker: "NVDA", hit: true }), row({ ticker: "NVDA", hit: true }), row({ ticker: "TSLA", hit: false })];
    const r = perTicker(rows);
    expect(r[0].ticker).toBe("NVDA");
    expect(r[0].rate).toBe(1);
  });
});
