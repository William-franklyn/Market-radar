# Market Radar

**A daily, automated news-sentiment pipeline for US stocks, with a React + TypeScript trading-terminal dashboard and honest paper-trading evaluation.**

[Live Dashboard](https://market-radar-jet.vercel.app/) · Python · GitHub Actions · Llama 3.3 70B on Cloudflare Workers AI · React · TypeScript · Vite · Vitest · Vercel

![Market Radar dashboard](header.PNG)

> **Paper trading only. Not financial advice.** This is a research and engineering project. No real money is traded.

---

## What it does

Every weekday at **8:30 a.m. Eastern**, before the US market opens, Market Radar:

1. **Collects** hundreds of business headlines from major feeds plus targeted searches for the watchlist (AAPL, NVDA, TSLA).
2. **Reads** every headline with a large language model (Llama 3.3 70B), which returns the companies involved, a **sentiment** score and a **surprise** score.
3. **Weights** each story by how trustworthy its source is, then adds the stories up into one score per company.
4. **Picks** a top stock every trading day: a stock passing the strict safety rules ranks first, otherwise the day's best average story score is the top pick.
5. **Checks itself.** After each trading day, it compares every score against what the price actually did, and tracks a $10,000 paper portfolio against simply holding the market (SPY).
6. **Publishes** everything to a live dashboard that updates by itself.

The key question the project is built to answer with data, not opinion:

> **Does news sentiment, especially from trusted sources, actually predict same-day price moves after trading costs?**

---

## Gap Radar: African cross-listings

A second, separate tracker (`gap_radar.py`, run by `.github/workflows/gap.yml` every weekday after African markets close) asks a different question:

> **When the same share trades on two African exchanges, are there price gaps big enough to beat trading costs?**

For each company listed on several exchanges (KCB, EABL, Equity, Jubilee, Nation Media and Kenya Airways in Nairobi and Kampala; the NewGold gold ETF in Johannesburg, Nairobi, Gaborone and Accra; Ecobank in Lagos, Accra and the BRVM; Anglo American in Johannesburg, Gaborone and London; Ignitis Group in Vilnius and London, a small EU market outside Africa; plus Airtel Africa and Seplat in Lagos and London as known traps), it:

1. Reads each listing's **last real trade** (date and price), not the headline price, which can be an old number.
2. Converts everything to **US dollars** with that day's exchange rates.
3. **Ignores stale listings** (no trade in the last 4 days). Most "gaps" in African cross-listings are just old prices.
4. Compares the cheapest and dearest fresh listings and subtracts an **assumed 4% round-trip cost** (`COST` in the script; replace it with real broker fees).
5. Records a **paper trade** when the gap still beats the cost, then **3 days later** (the time to move shares between depositories) checks what selling would really have made.
   An **Accounts** card at the top of the dashboard shows both pretend accounts (Market Radar's news picks and Gap Radar's price gaps), each started with $10,000, with what they're worth now and the profit or loss. The dashboard runs every paper trade through a pretend **$10,000 account**: each trade uses $1,000, the money comes back (with the profit or loss) when the trade is sold, and trades are skipped if no cash is free.
6. **Alerts your phone** on days with a gap that beats the cost: it opens a GitHub issue that @mentions you (the GitHub mobile app sends the notification), and, if you add a repo secret called `NTFY_TOPIC`, also sends a push through the free [ntfy](https://ntfy.sh) app subscribed to that topic. No gap, no alert.
7. Never trades **blocked** markets (where money can't move freely) or gaps over 50% (almost always bad data).

Results are saved to `data/gap_snapshots.csv` and `data/gap_opportunities.csv` and shown in the **Gap Radar** panel on the dashboard. Offline tests: `python -m unittest discover tests`. Prices come from the free pages at afx.kwayisi.org (one visit per page per day) and Yahoo Finance. Dar es Salaam is not covered yet.

---

## System architecture

```mermaid
flowchart LR
    subgraph Sources["News sources"]
        GN["Google News Business"]
        YF["Yahoo Finance"]
        CN["CNBC"]
        MW["MarketWatch"]
        WS["Watchlist searches: AAPL, NVDA, TSLA"]
    end

    subgraph Actions["GitHub Actions, weekdays 8:30 a.m. ET"]
        R["radar.py: collect, score, aggregate"]
        S["scorecard.py: check scores vs real prices"]
        P["prices.py: save 3 months of prices"]
    end

    subgraph AI["Cloudflare Workers AI"]
        L1["Llama 3.3 70B"]
        L2["Llama 3.1 8B fallback"]
    end

    subgraph Data["data/ folder in this repo"]
        D1["daily_scores.csv"]
        D2["news/DATE.csv"]
        D3["scorecard.csv"]
        D4["prices.csv"]
    end

    YFin["yfinance price data"]
    UI["React + TypeScript dashboard on Vercel"]

    Sources --> R
    R <--> L1
    L1 -. "on failure" .-> L2
    R --> D1
    R --> D2
    YFin --> S
    YFin --> P
    D1 --> S
    S --> D3
    P --> D4
    Data -- "raw.githubusercontent.com" --> UI
```

There is **no server and no database**. The repo itself is the data store: the bot commits new CSV files every morning, and the dashboard reads them straight from GitHub. This keeps the system free to run, fully versioned and easy to audit.

---

## The daily pipeline

```mermaid
sequenceDiagram
    participant Cron as GitHub cron
    participant Gate as Time gate
    participant Radar as radar.py
    participant Llama as Llama on Cloudflare
    participant Card as scorecard.py
    participant Prices as prices.py
    participant Repo as GitHub repo
    participant Web as Dashboard

    Cron->>Gate: 12:30 and 13:30 UTC
    Gate->>Gate: Is it 8:00 to 9:29 a.m. ET?
    Gate->>Radar: Yes, run
    Radar->>Radar: Check NYSE calendar for holidays
    Radar->>Llama: Headlines in batches of 10
    Llama-->>Radar: tickers, sentiment, surprise
    Radar->>Repo: daily_scores.csv and news/DATE.csv
    Card->>Repo: scorecard.csv with real returns
    Prices->>Repo: prices.csv
    Repo-->>Web: Dashboard loads fresh data
```

**Why two cron times?** GitHub schedules run in UTC, and US daylight saving time shifts 8:30 a.m. ET between 12:30 and 13:30 UTC. Both run, and a gate step lets only the one inside the 8:00 to 9:29 a.m. ET window continue. A manual **Run workflow** button skips the gate for testing.

---

## How a story is scored

Each headline goes to Llama, which returns JSON:

| Field | Range | Meaning |
|---|---|---|
| `tickers` | up to 3 | US-listed companies the story is mainly about |
| `sentiment` | -1 to +1 | How good or bad the news is for those companies |
| `surprise` | 0 to 1 | How unexpected the news is |

Every ticker is checked against **Nasdaq's official list of about 7,400 US stocks**, so made-up or wrong tickers are thrown away.

**Story score:**

```
story_score = sentiment × source_weight × (0.5 + 0.5 × surprise)
```

**Company score** = the sum of its story scores for the day.

The surprise term matters because markets already price in expected news. A fully expected story counts at half strength, and a total shock counts at full strength.

```mermaid
flowchart TD
    H["Headline"] --> LL["Llama reads it"]
    LL --> T["Tickers checked against Nasdaq list"]
    LL --> SE["Sentiment -1 to +1"]
    LL --> SU["Surprise 0 to 1"]
    H --> SW["Source weight from trust table"]
    SE --> F["sentiment × weight × (0.5 + 0.5 × surprise)"]
    SU --> F
    SW --> F
    T --> AG["Add up per company"]
    F --> AG
    AG --> OUT["daily_scores.csv"]
```

![Headline feed with AI sentiment and surprise scores](news.PNG)

### Source trust weights

| Weight | Sources |
|---|---|
| **1.0** | Wall Street Journal, Bloomberg, Reuters, Financial Times, CNBC, New York Times |
| **0.7** | MarketWatch, Yahoo Finance, Forbes, Barron's, SCMP, AOL |
| **0.4** | Motley Fool, Seeking Alpha, Benzinga, and similar |
| **0.2** | Any unknown source |
| **0.0** | Press-release wires. A company praising itself is not news. |

These weights are a **starting guess**. The scorecard exists so they can later be learned from real results instead of assumed.

### Example: why the prompt matters

On Nov 27, 2026, the Financial Times reported *"OpenAI countersues Apple for stealing trade secrets."* The first prompt told Llama to give private companies (like OpenAI) no ticker, so the model dropped **Apple** too, and the story never reached Apple's score. After the prompt was fixed to keep the public company in mixed stories, the story was tagged `AAPL` with sentiment -0.8, and Apple's score moved from **+0.29 to -0.56**. One trusted, surprising story changed the picture.

---

## Safety rules for the daily pick

A stock can be **Today's Pick** only if all of these hold:

1. **Score of 0.5 or more.** Weak news is ignored.
2. **Two or more trusted sources.** One outlet is not enough.
3. **Press releases count for nothing.**
4. **It is a real, listed US stock.**

Every trading day trades. If nothing passes the strict rules, the day's best average story score still becomes the top pick (positive scores first), and the paper portfolio trades it at that day's real open-to-close prices. Days with no scan at all have no scores, so no pick is invented for them.

---

## Honest evaluation

### Scorecard

`scorecard.py` takes every scored row and records:

| Column | Meaning |
|---|---|
| `day_return` | That stock's move from the market open to the close |
| `market_return` | The same move for SPY, the whole market |
| `beat_market` | Stock return minus market return |
| `hit` | Did the price move in the direction the score said? |

The scan runs **before the open**, so the score is known before the price moves. This is **forward testing**: the system cannot accidentally see the future.

### Paper trading

```mermaid
flowchart LR
    A["Start: $10,000 pretend money"] --> B{"Pick today?"}
    B -- "Yes" --> C["Buy at open, sell at close"]
    C --> D["Subtract 0.1% trading cost"]
    B -- "No" --> E["Stay in cash"]
    D --> F["Compare with holding SPY"]
    E --> F
```

### Analysis panel

Computed in the browser from the scorecard:

- **Direction hit rate**, compared with the 50% of a coin flip
- **Trusted vs untrusted**, which tests whether source quality matters
- **Score vs return correlation** (Pearson)
- **Results per company**

---

## Dashboard

Built to feel like a professional trading terminal: dark panels, dense data, green and red for direction, monospace numbers. A light mode is one click away.

![Watchlist score history and price chart](chart.PNG)

![All companies in the news, ranked by score](companies.PNG)

| Panel | What it shows |
|---|---|
| Today's Pick | The day's top pick: a stock passing every safety rule if there is one, otherwise the best average story score |
| Watchlist | Score, story count, trusted sources and eligibility for AAPL, NVDA, TSLA |
| Prices | Open-to-close move per stock and a 3-month % chart vs SPY |
| All companies | Every company in the day's news, ranked by score |
| Score history | Watchlist scores over time |
| Headline feed | Every headline with source, tickers, sentiment and surprise |
| Paper trading | $10,000 strategy vs holding the market |
| Analysis | Hit rate, trusted vs untrusted, correlation, per company |

Other features:

- **Date picker** to view any past day
- **Last scan time** in the top bar
- **Click to expand** on charts and long tables, with Esc to close
- **Dark and light mode**, remembered between visits

---

## Tech stack

| Layer | Tools |
|---|---|
| Pipeline | Python 3.11, feedparser, pandas, pandas_market_calendars, requests, yfinance |
| AI | Llama 3.3 70B Instruct (fallback Llama 3.1 8B) on Cloudflare Workers AI |
| Automation | GitHub Actions on a cron schedule |
| Frontend | React 18, TypeScript (strict), Vite, Recharts, PapaParse |
| Testing | Vitest unit tests for all analysis maths |
| CI | GitHub Actions: install, test, type-check, build on every web change |
| Hosting | Vercel |

---

## Repository structure

```
Market-radar/
├── radar.py              # collect news, score with Llama, aggregate per company
├── scorecard.py          # compare scores with real price moves
├── prices.py             # save recent prices for the dashboard
├── requirements.txt
├── data/
│   ├── daily_scores.csv  # one row per company per day
│   ├── scorecard.csv     # scores joined with real returns
│   ├── prices.csv        # 3 months of daily prices
│   └── news/DATE.csv     # every scored headline for that day
├── web/
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── types.ts      # typed shapes of every CSV
│       ├── format.ts     # shared number formatting
│       ├── maximize.ts   # click-to-expand panels
│       ├── styles.css    # dark and light terminal themes
│       ├── data/load.ts  # loads CSVs from GitHub
│       ├── analysis/
│       │   ├── stats.ts       # hit rate, correlation, splits
│       │   └── stats.test.ts  # unit tests
│       └── components/   # one file per panel
└── .github/workflows/
    ├── morning.yml       # daily pipeline
    └── web.yml           # dashboard CI
```

---

## Engineering decisions

- **Git as the database.** Free, versioned and auditable. Every day's data is a commit you can inspect.
- **Batches of 10 headlines.** With 25 per request, the model sometimes returned partial answers and whole companies got 0 stories. Smaller batches fixed it, and the log prints how many headlines each batch actually read.
- **Fail loudly.** If every Llama batch fails, the run exits with an error and saves nothing, rather than saving empty scores that look real.
- **Model fallback.** If the 70B model fails, the 8B model takes over.
- **Market calendar.** The NYSE calendar handles holidays and early closes.
- **Re-runs are safe.** Running twice in one day replaces that day's rows instead of duplicating them.
- **Pure analysis functions.** The maths is kept separate from the UI so it can be unit tested.
- **Strict TypeScript.** Every CSV row has a type, so a misspelled column fails the build, not the live site.

---

## Running it yourself

### Pipeline

1. Fork the repo.
2. Add two **GitHub Actions secrets**: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (Workers AI permission).
3. Open **Actions → Morning scan → Run workflow** to test.

Locally:

```bash
pip install -r requirements.txt
export CLOUDFLARE_ACCOUNT_ID=...
export CLOUDFLARE_API_TOKEN=...
FORCE_RUN=true python radar.py
python scorecard.py
python prices.py
```

### Dashboard

```bash
cd web
npm install
npm test        # run unit tests
npm run dev     # local dev server
npm run build   # type-check and build
```

To deploy on Vercel, import the repo and set the **Root Directory** to `web`.

---

## Limitations

- **Small sample.** Live data starts Nov 30, 2026. Weeks of results are needed before any number means much.
- **Headlines only.** The model reads titles, not full articles.
- **Same-day horizon.** Only open-to-close moves are tested so far.
- **Simple cost model.** A flat 0.1% per trade, with no slippage modelling.
- **Hand-set weights.** Source weights are assumptions until they are learned from data.

## Roadmap

- [ ] Compare each company's news volume to its own normal level
- [ ] Multi-day horizons (1 day, 5 days) to test whether news effects drift
- [ ] Learn source weights from results, tested only on unseen days
- [ ] More trusted feeds (for example Reuters directly)
- [ ] Morning email summary

---

## Author

**William Frank Mahunda**, Computer Science, Alfred University
[GitHub](https://github.com/William-franklyn) · [LinkedIn](https://www.linkedin.com/in/william-frank-mahunda) · [Portfolio](https://william-frank-mahunda.vercel.app/)

## Disclaimer

Market Radar is an educational research project. Nothing here is financial advice. Scores and picks are experimental and tested with paper trading only.
