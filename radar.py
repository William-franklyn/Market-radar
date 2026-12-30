"""Market Radar: scores overnight stock news every trading morning.

Runs automatically from GitHub Actions. It:
1. collects business news published since the last market close,
2. asks Llama (Cloudflare Workers AI) which companies each headline is about,
   how good or bad it is, and how surprising it is,
3. weights each story by how trustworthy its source is,
4. saves one score per company to data/daily_scores.csv (the history).
"""

import json
import os
import re
import sys
import time
from datetime import datetime, timedelta
from urllib.parse import quote
from zoneinfo import ZoneInfo

import feedparser
import pandas as pd
import pandas_market_calendars as mcal
import requests

ET = ZoneInfo("America/New_York")
WATCHLIST = {"AAPL": "Apple", "NVDA": "NVIDIA", "TSLA": "Tesla"}
DATA_DIR = "data"
HISTORY_FILE = os.path.join(DATA_DIR, "daily_scores.csv")

FEEDS = {
    "Google News Business": "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en",
    "Yahoo Finance": "https://finance.yahoo.com/news/rssindex",
    "CNBC": "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114",
    "MarketWatch": "https://feeds.content.dowjones.io/public/rss/mw_topstories",
}
for _ticker, _name in WATCHLIST.items():
    FEEDS[f"Google News: {_ticker}"] = (
        f"https://news.google.com/rss/search?q={quote(_name + ' stock')}+when:2d&hl=en-US&gl=US&ceid=US:en"
    )

# ---------- Trust weights for news sources ----------
SOURCE_WEIGHTS = {
    # Top
    "wsj": 1.0, "wall street journal": 1.0, "bloomberg": 1.0, "reuters": 1.0,
    "financial times": 1.0, "cnbc": 1.0, "new york times": 1.0,
    # Solid
    "marketwatch": 0.7, "yahoo": 0.7, "forbes": 0.7, "barron": 0.7,
    "south china morning post": 0.7, "aol": 0.7,
    # Opinion
    "motley fool": 0.4, "seeking alpha": 0.4, "benzinga": 0.4, "fxleaders": 0.4,
    # Company press releases do not count (safety rule)
    "pr newswire": 0.0, "business wire": 0.0, "globenewswire": 0.0, "accesswire": 0.0,
}
UNKNOWN_SOURCE_WEIGHT = 0.2  # small blogs and sites not in the list


def source_weight(source):
    s = str(source).lower()
    for name, weight in SOURCE_WEIGHTS.items():
        if name in s:
            return weight
    return UNKNOWN_SOURCE_WEIGHT


# ---------- Market calendar ----------
def nyse_schedule(now):
    return mcal.get_calendar("NYSE").schedule(
        start_date=(now - timedelta(days=10)).date(), end_date=now.date()
    )


def is_trading_day(now):
    schedule = nyse_schedule(now)
    return not schedule.empty and schedule.index[-1].date() == now.date()


def last_close(now):
    """The most recent NYSE close, using the official calendar (holidays and early closes)."""
    closes = nyse_schedule(now)["market_close"]
    return closes[closes < pd.Timestamp(now)].iloc[-1].tz_convert(ET).to_pydatetime()


# ---------- 1. Collect news since the last market close ----------
def clean_title(title):
    title = re.sub(r"\s+-\s+[^-]+$", "", title)
    return re.sub(r"[^a-z0-9 ]", "", title.lower()).strip()


def collect_news(since):
    rows = []
    for feed_name, url in FEEDS.items():
        for item in feedparser.parse(url).entries:
            if not item.get("published_parsed"):
                continue
            published = datetime(*item.published_parsed[:6], tzinfo=ZoneInfo("UTC")).astimezone(ET)
            if published < since:
                continue
            source = item.get("source", {}).get("title") or feed_name
            rows.append({
                "published": published, "source": source, "title": item.title, "link": item.link,
                # True if the story only came in through our extra watchlist searches
                "from_search": feed_name.startswith("Google News: "),
            })
    df = pd.DataFrame(rows)
    if df.empty:
        return df
    df["key"] = df["title"].map(clean_title)
    # If a story came in through both a general feed and a watchlist search, keep the general one
    df = df.sort_values(["published", "from_search"]).drop_duplicates("key").drop(columns="key")
    return df.sort_values("published", ascending=False).reset_index(drop=True)


# ---------- Real list of US-listed stocks (to catch made-up tickers) ----------
def load_us_tickers():
    """Nasdaq's official list of US-listed stocks (NYSE and Nasdaq), funds excluded."""
    try:
        text = requests.get("https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqtraded.txt", timeout=30).text
        rows = [line.split("|") for line in text.splitlines()[1:] if line.count("|") > 6]
        return {r[1]: r[2] for r in rows if r[7] == "N" and r[5] == "N"}
    except Exception as e:
        print("Could not load the ticker list, skipping ticker checks:", e)
        return {}


US_TICKERS = {}

# ---------- 2. Llama reads each headline ----------
CF_ACCOUNT = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip().strip('"').strip("'").strip()
CF_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip().strip('"').strip("'").strip()
MODELS = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct"]


def ask_llama(prompt):
    last_error = None
    for model in MODELS:
        try:
            r = requests.post(
                f"https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT}/ai/run/{model}",
                headers={"Authorization": f"Bearer {CF_TOKEN}"},
                json={"messages": [{"role": "user", "content": prompt}], "max_tokens": 2000, "temperature": 0},
                timeout=90,
            )
            data = r.json()
            if not data.get("success"):
                raise RuntimeError(data.get("errors"))
            answer = data["result"]["response"]
            return answer if isinstance(answer, str) else json.dumps(answer)
        except Exception as e:
            last_error = e
    raise RuntimeError(f"Llama failed: {last_error}")


PROMPT = """You are a financial news analyst. For each numbered headline, return:
- "tickers": US stock tickers of public companies the story is mainly about (max 3). [] if none or if it is general news. Private companies (for example OpenAI, Stripe) get no ticker, never a similar-sounding one. But if a private company is in a story with a public company, still give the public company's ticker (for example "OpenAI sues Apple" gives ["AAPL"]).
- Judge "sentiment" from the point of view of the tickers you listed (for example being sued is bad for the company being sued).
- "sentiment": from -1.0 (very bad for those companies) to 1.0 (very good). 0 if neutral or unclear.
- "surprise": from 0.0 (old news, routine, opinion, listicle) to 1.0 (major unexpected event like an acquisition, lawsuit, earnings surprise, CEO change).
- A headline that only reports a price move that already happened ("Tesla stock up 5% this week") is not news: give it sentiment 0 and surprise 0.

Headlines:
{lines}

Answer with JSON only, like:
{{"items": [{{"i": 0, "tickers": ["NVDA"], "sentiment": 0.6, "surprise": 0.7}}]}}"""


def parse_answer(text):
    match = re.search(r"\{.*\}", text, re.DOTALL)
    try:
        items = json.loads(match.group(0)).get("items", []) if match else []
    except json.JSONDecodeError:
        items = []
    clean = {}
    for it in items:
        try:
            i = int(it["i"])
            tickers = [str(t).upper().strip() for t in it.get("tickers", [])]
            tickers = [t for t in tickers if re.fullmatch(r"[A-Z]{1,5}(\.[A-Z])?", t)]
            if US_TICKERS:
                tickers = [t for t in tickers if t in US_TICKERS]  # drop made-up tickers
            tickers = tickers[:3]
            sentiment = max(-1.0, min(1.0, float(it.get("sentiment", 0))))
            surprise = max(0.0, min(1.0, float(it.get("surprise", 0))))
            clean[i] = (tickers, sentiment, surprise)
        except (KeyError, TypeError, ValueError):
            continue  # never trust the model blindly: skip anything malformed
    return clean


def score_headlines(df, batch_size=10):
    results = {}
    batches = failed = 0
    for start in range(0, len(df), batch_size):
        batch = df.iloc[start:start + batch_size]
        lines = "\n".join(f"{n}. {t}" for n, t in enumerate(batch["title"]))
        batches += 1
        try:
            answer = ask_llama(PROMPT.format(lines=lines))
            parsed = parse_answer(answer)
            print(f"Batch {batches}: Llama read {len(parsed)} of {len(batch)} headlines")
            if not parsed:
                print("Llama answered, but I could not read it. Start of answer:", answer[:300])
                failed += 1
        except Exception as e:
            print("Batch skipped:", e)
            failed += 1
            parsed = {}
        for n, idx in enumerate(batch.index):
            results[idx] = parsed.get(n, ([], 0.0, 0.0))
        time.sleep(1)
    if batches and failed == batches:
        sys.exit("Llama failed on every batch, so nothing was saved. See the lines above.")
    df = df.copy()
    df["tickers"] = [results[i][0] for i in df.index]
    df["sentiment"] = [results[i][1] for i in df.index]
    df["surprise"] = [results[i][2] for i in df.index]
    return df


# ---------- 3. Weights: one score per company ----------
# Different share classes of one company count as one company, so a story is not counted twice.
SAME_COMPANY = {"BRK.A": "BRK.B", "GOOG": "GOOGL", "FOX": "FOXA", "NWS": "NWSA", "UA": "UAA"}

# Rules for the daily pick. Any US stock can win; the watchlist gets no head start.
MIN_INDEPENDENT_TRUSTED = 2  # trusted stories from the general feeds, not our watchlist searches
MIN_AVG_SCORE = 0.3          # average story score; one strong story can beat many weak ones
SURPRISE_WEIGHT = 0.75       # how much surprise matters (was 0.5): unexpected news moves prices most


def company_scores(df):
    df = df.copy()
    df["trust"] = df["source"].map(source_weight)
    # A story counts more if the source is trusted and the news is surprising.
    # With SURPRISE_WEIGHT = 0.75, fully expected news counts 25% and a total shock counts 100%.
    df["story_score"] = df["sentiment"] * df["trust"] * ((1 - SURPRISE_WEIGHT) + SURPRISE_WEIGHT * df["surprise"])
    df["trusted"] = df["trust"] >= 0.7
    df["independent_trusted"] = df["trusted"] & ~df["from_search"]

    per_company = df[df["tickers"].str.len() > 0].explode("tickers").rename(columns={"tickers": "ticker"})
    per_company["ticker"] = per_company["ticker"].replace(SAME_COMPANY)
    # the index is the story number: one story tagged BRK.A and BRK.B now counts once
    per_company = per_company.reset_index().drop_duplicates(["index", "ticker"])

    columns = ["score", "avg_score", "stories", "trusted_sources", "independent_trusted", "avg_surprise"]
    if per_company.empty:
        table = pd.DataFrame(columns=columns)
    else:
        table = per_company.groupby("ticker").agg(
            score=("story_score", "sum"),        # total: grows with the number of stories
            avg_score=("story_score", "mean"),   # average: fair to companies with few stories
            stories=("title", "count"),
            trusted_sources=("trusted", "sum"),
            independent_trusted=("independent_trusted", "sum"),
            avg_surprise=("surprise", "mean"),
        )
    # Always include the watchlist, even with no news today
    for ticker in WATCHLIST:
        if ticker not in table.index:
            table.loc[ticker] = [0.0, 0.0, 0, 0, 0, 0.0]
    int_cols = ["stories", "trusted_sources", "independent_trusted"]
    table[int_cols] = table[int_cols].astype(int)
    table["company"] = [US_TICKERS.get(t, "").split(" - ")[0][:30] for t in table.index]
    table["on_watchlist"] = table.index.isin(list(WATCHLIST))

    # The pick: any stock with 2+ independent trusted stories and a strong average score.
    table["pick_eligible"] = table["independent_trusted"] >= MIN_INDEPENDENT_TRUSTED
    candidates = table[table["pick_eligible"] & (table["avg_score"] >= MIN_AVG_SCORE)]
    order = candidates.sort_values(["avg_score", "score"], ascending=False).index
    if len(order) == 0:
        # Every scanned trading day still gets a top pick in the data itself,
        # so paper trading never sits out a day just because nothing passed
        # the strict rules. Fall back to the day's best average story scores
        # (positive scores first; on an all-negative day, the least bad),
        # matching the web dashboard's fallback in web/src/pick.ts.
        scored = table[table["stories"] > 0].sort_values(
            ["avg_score", "score"], ascending=False
        )
        positive = scored[scored["avg_score"] > 0]
        order = (positive if len(positive) else scored).head(3).index
    table["pick_rank"] = pd.Series(range(1, len(order) + 1), index=order)  # 1 = today's pick, empty = not picked

    table.index.name = "ticker"
    return table.sort_values("avg_score", ascending=False).round(3)


# ---------- 4. Save to the history ----------
def save_history(scores, scored_news, day):
    os.makedirs(os.path.join(DATA_DIR, "news"), exist_ok=True)
    scored_news.to_csv(os.path.join(DATA_DIR, "news", f"{day}.csv"), index=False)

    today = scores.reset_index()
    today.insert(0, "date", day)
    if os.path.exists(HISTORY_FILE):
        history = pd.read_csv(HISTORY_FILE)
        history = history[history["date"] != day]  # re-running the same day replaces it
        history = pd.concat([history, today], ignore_index=True)
    else:
        history = today
    history.to_csv(HISTORY_FILE, index=False)
    print(f"Saved {len(today)} companies for {day}. History now has {history['date'].nunique()} days.")


def main():
    global US_TICKERS
    now = datetime.now(ET)
    force = os.environ.get("FORCE_RUN") == "true"
    if not is_trading_day(now) and not force:
        print(f"{now:%a %b %d} is not a trading day. Nothing to do.")
        return
    if not (CF_ACCOUNT and CF_TOKEN):
        sys.exit("Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN secrets.")

    US_TICKERS = load_us_tickers()
    print(f"Loaded {len(US_TICKERS):,} real US stock tickers")

    since = last_close(now)
    print("Market closed last at:", since.strftime("%a %b %d, %I:%M %p ET"))
    news = collect_news(since)
    print(f"{len(news)} unique stories. Llama is reading them...")
    if news.empty:
        print("No news found. Nothing saved.")
        return

    scored = score_headlines(news)
    scores = company_scores(scored)
    print(f"Stories about a public company: {(scored['tickers'].str.len() > 0).sum()} of {len(scored)}")
    print("\nWATCHLIST\n", scores[scores["on_watchlist"]].to_string())
    print("\nTOP 15\n", scores.head(15).to_string())
    picks = scores[scores["pick_rank"].notna()].sort_values("pick_rank")
    if len(picks):
        top = picks.iloc[0]
        qualified = bool(top["pick_eligible"]) and top["avg_score"] >= MIN_AVG_SCORE
        print("\nTODAY'S PICK:", picks.index[0], "" if qualified else "(fallback: no stock passed the strict rules)")
    else:
        print("\nTODAY'S PICK: none (no company news today)")
    save_history(scores, scored, now.strftime("%Y-%m-%d"))


if __name__ == "__main__":
    main()
