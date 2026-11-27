// The maths behind the Analysis panel. Pure functions, so they are easy to test.
import type { ScorecardRow } from "../types";

export interface HitStats {
  hits: number;
  total: number;
  rate: number | null; // null when there is nothing to measure yet
}

// How often the score pointed the same way the price moved.
export function hitRate(rows: ScorecardRow[]): HitStats {
  const checked = rows.filter((r) => r.hit !== null);
  const hits = checked.filter((r) => r.hit === true).length;
  return { hits, total: checked.length, rate: checked.length ? hits / checked.length : null };
}

// Pearson correlation: +1 means bigger score always went with bigger return, 0 means no link.
export function correlation(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 3 || n !== ys.length) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let cov = 0, vx = 0, vy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    cov += dx * dy; vx += dx * dx; vy += dy * dy;
  }
  if (vx === 0 || vy === 0) return null;
  return cov / Math.sqrt(vx * vy);
}

// Compare stocks backed by 2+ trusted sources against the rest.
export function trustedVsUntrusted(rows: ScorecardRow[]) {
  return {
    trusted: hitRate(rows.filter((r) => r.trusted_sources >= 2)),
    untrusted: hitRate(rows.filter((r) => r.trusted_sources < 2)),
  };
}

// Hit rate and average return for each company.
export function perTicker(rows: ScorecardRow[]) {
  const groups = new Map<string, ScorecardRow[]>();
  for (const r of rows) groups.set(r.ticker, [...(groups.get(r.ticker) ?? []), r]);
  return [...groups.entries()]
    .map(([ticker, rs]) => ({
      ticker,
      ...hitRate(rs),
      avgReturn: rs.reduce((a, r) => a + r.day_return, 0) / rs.length,
    }))
    .sort((a, b) => b.total - a.total);
}
