"""Saves recent daily prices for the watchlist and the market (SPY) to data/prices.csv.
The website reads this file, because browsers cannot fetch prices from Yahoo directly."""

import os

import pandas as pd
import yfinance as yf

TICKERS = ["AAPL", "NVDA", "TSLA", "SPY"]
OUT_FILE = os.path.join("data", "prices.csv")


def main():
    rows = []
    for t in TICKERS:
        try:
            p = yf.Ticker(t).history(period="3mo", auto_adjust=True)
        except Exception as e:
            print(f"Could not get prices for {t}: {e}")
            continue
        if p.empty:
            print(f"No prices for {t}")
            continue
        p.index = pd.to_datetime(p.index).tz_localize(None).normalize()
        for day, r in p.iterrows():
            rows.append({
                "date": day.strftime("%Y-%m-%d"),
                "ticker": t,
                "open": round(float(r["Open"]), 2),
                "close": round(float(r["Close"]), 2),
                "day_return": round(float(r["Close"] / r["Open"] - 1), 5),
            })
    if not rows:
        print("No prices saved.")
        return
    pd.DataFrame(rows).to_csv(OUT_FILE, index=False)
    print(f"Saved {len(rows)} price rows to {OUT_FILE}")


if __name__ == "__main__":
    main()
