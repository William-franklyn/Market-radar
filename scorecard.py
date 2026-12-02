"""Market Radar scorecard: checks what each stock's price did after its news score.

For every row in data/daily_scores.csv it records:
- day_return: from that morning's market open to that day's close (the scan runs before the open)
- market_return: the same for SPY (the whole market), so we can see if the stock beat the market
- hit: did the price move in the direction the score said?
Results go to data/scorecard.csv.
"""

import os

import pandas as pd
import yfinance as yf
from datetime import datetime
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")


def finished(day):
    """True only if that trading day is over, so its closing price is final.
    During the day, Yahoo reports the current price as the "close", which would give fake results."""
    now = datetime.now(ET)
    today = pd.Timestamp(now.date())
    return day < today or (day == today and now.hour >= 17)

HISTORY_FILE = os.path.join("data", "daily_scores.csv")
SCORECARD_FILE = os.path.join("data", "scorecard.csv")
FIRST_REAL_DAY = "2026-11-30"  # earlier rows were afternoon test runs, not real morning scans
MARKET = "SPY"


def daily_prices(ticker, start, end):
    """Open and close for each trading day, indexed by plain date."""
    try:
        p = yf.Ticker(ticker).history(start=start, end=end, auto_adjust=True)
    except Exception as e:
        print(f"Could not get prices for {ticker}: {e}")
        return pd.DataFrame()
    if p.empty:
        return p
    p.index = pd.to_datetime(p.index).tz_localize(None).normalize()
    return p[["Open", "Close"]].dropna()


def main():
    if not os.path.exists(HISTORY_FILE):
        print("No history yet.")
        return
    history = pd.read_csv(HISTORY_FILE)
    history = history[history["date"] >= FIRST_REAL_DAY]
    if history.empty:
        print(f"No real morning scans since {FIRST_REAL_DAY} yet.")
        return

    start = pd.Timestamp(history["date"].min())
    end = pd.Timestamp.today().normalize() + pd.Timedelta(days=1)
    market = daily_prices(MARKET, start, end)

    cache = {}
    rows = []
    for _, r in history.iterrows():
        ticker, day = r["ticker"], pd.Timestamp(r["date"])
        if ticker not in cache:
            cache[ticker] = daily_prices(ticker, start, end)
        p = cache[ticker]
        if not finished(day):
            continue  # still trading, so the "close" is only the current price
        if p.empty or day not in p.index or day not in market.index:
            continue  # that day has not finished trading yet, or no price data
        day_return = p.loc[day, "Close"] / p.loc[day, "Open"] - 1
        market_return = market.loc[day, "Close"] / market.loc[day, "Open"] - 1
        rows.append({
            **r.to_dict(),
            "day_return": round(day_return, 5),
            "market_return": round(market_return, 5),
            "beat_market": round(day_return - market_return, 5),
            "hit": None if r["score"] == 0 else bool((r["score"] > 0) == (day_return > 0)),
        })

    card = pd.DataFrame(rows)
    if card.empty:
        print("No finished trading days to check yet.")
        return
    card.to_csv(SCORECARD_FILE, index=False)

    scored = card[card["hit"].notna()]
    picks = scored[scored["pick_eligible"]]
    print(f"Checked {len(card)} rows over {card['date'].nunique()} days.")
    if len(scored):
        print(f"All scored rows: right direction {scored['hit'].mean():.0%} of the time ({len(scored)} rows)")
    if len(picks):
        print(f"Pick-eligible rows: right direction {picks['hit'].mean():.0%} of the time ({len(picks)} rows)")
    print("Remember: a coin flip gets about 50%. Weeks of data are needed before this means anything.")


if __name__ == "__main__":
    main()
