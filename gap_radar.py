"""Gap Radar: looks for price gaps in the same share listed on more than one exchange.

Many African companies trade on two or more stock exchanges, in different
currencies. After converting to US dollars, the price should be the same
everywhere. When it isn't, buying the cheap listing and selling the expensive
one could be a profit (arbitrage). Most gaps are fake, though: a listing that
hasn't traded for months still shows its old price. So this script:

  1. Reads the last real trade (date + price) for every listing.
  2. Converts every price to US dollars with that day's exchange rates.
  3. Ignores stale listings (no trade in the last few days).
  4. Compares the fresh ones, subtracts an assumed trading cost, and records
     any gap that is still positive as a PAPER trade.
  5. A few days later (the time it takes to move shares between exchanges)
     it checks what that paper trade would really have made.

Runs once a day after African markets close. Paper trading only, not advice.
"""

import os
import re
import time
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pandas as pd
import requests
import yfinance as yf

ET = ZoneInfo("America/New_York")
DATA = "data"
SNAP_FILE = os.path.join(DATA, "gap_snapshots.csv")
OPP_FILE = os.path.join(DATA, "gap_opportunities.csv")
# Written only when today has a gap worth acting on. The workflow turns it into
# a phone alert (a GitHub issue that mentions you, plus ntfy if set up).
ALERT_FILE = "gap_alert.md"

# ---------- assumptions you can change ----------
# Round-trip cost of one arbitrage, as a fraction of the money used: broker fees
# on both exchanges, currency conversion, and moving the shares. 0.04 = 4%.
# This is a guess. Replace it with your brokers' real fees once you know them.
COST = 0.04
# A listing whose last trade is older than this many days is "stale": its price
# is just an old number, so it is never used for a gap.
FRESH_DAYS = 4
# Days to move shares from one exchange's depository to the other before you
# can sell. East Africa says 24 to 48 hours; we allow 3 days to be safe.
TRANSFER_DAYS = 3
# A gap bigger than this is far more likely to be bad data (wrong units, a share
# split, a typo on the page) than free money. It is saved but never traded.
SUSPICIOUS_GAP = 0.5

# ---------- what to watch ----------
# Each group is ONE security listed on several exchanges.
#   source "afx": a page on afx.kwayisi.org, which shows each listing's last trade
#   source "yahoo": a Yahoo Finance ticker (used for London)
#   ratio: how many shares on that exchange equal one "unit" (1 unless a
#          depositary receipt bundles several shares)
#   blocked: True where getting money in or out is known to be very hard, so
#            the gap is tracked for learning but never counted as a trade
GROUPS = [
    {"group": "KCB Group", "blocked": False, "note": "Nairobi vs Kampala. Dar es Salaam to be added.",
     "listings": [
         {"exchange": "Nairobi", "source": "afx", "path": "nse/kcb"},
         {"exchange": "Kampala", "source": "afx", "path": "use/kcb"},
     ]},
    {"group": "East African Breweries", "blocked": False, "note": "",
     "listings": [
         {"exchange": "Nairobi", "source": "afx", "path": "nse/eabl"},
         {"exchange": "Kampala", "source": "afx", "path": "use/eabl"},
     ]},
    {"group": "Equity Group", "blocked": False, "note": "",
     "listings": [
         {"exchange": "Nairobi", "source": "afx", "path": "nse/eqty"},
         {"exchange": "Kampala", "source": "afx", "path": "use/ebl"},
     ]},
    {"group": "Jubilee Holdings", "blocked": False, "note": "",
     "listings": [
         {"exchange": "Nairobi", "source": "afx", "path": "nse/jub"},
         {"exchange": "Kampala", "source": "afx", "path": "use/jhl"},
     ]},
    {"group": "Nation Media Group", "blocked": False, "note": "",
     "listings": [
         {"exchange": "Nairobi", "source": "afx", "path": "nse/nmg"},
         {"exchange": "Kampala", "source": "afx", "path": "use/nmg"},
     ]},
    {"group": "Kenya Airways", "blocked": False, "note": "",
     "listings": [
         {"exchange": "Nairobi", "source": "afx", "path": "nse/kq"},
         {"exchange": "Kampala", "source": "afx", "path": "use/ka"},
     ]},
    # NewGold: each unit is backed by about 1/100 of an ounce of gold, so we
    # can also compare every listing with the real gold price (see GOLD below).
    {"group": "NewGold gold ETF", "blocked": False, "note": "Compared with the gold price too.",
     "gold": True,
     "listings": [
         {"exchange": "Johannesburg", "source": "afx", "path": "jse/gld"},
         {"exchange": "Nairobi", "source": "afx", "path": "nse/gld"},
         {"exchange": "Gaborone", "source": "afx", "path": "bse/newg"},
         {"exchange": "Accra", "source": "afx", "path": "gse/gld"},
     ]},
    {"group": "Ecobank Transnational", "blocked": False,
     "note": "Lagos and Accra have capital controls; the BRVM side uses the euro-pegged CFA franc.",
     "listings": [
         {"exchange": "Lagos", "source": "afx", "path": "ngx/eti"},
         {"exchange": "Accra", "source": "afx", "path": "gse/eti"},
         {"exchange": "BRVM", "source": "afx", "path": "brvm/etit"},
     ]},
    {"group": "Anglo American", "blocked": False, "note": "",
     "listings": [
         {"exchange": "Johannesburg", "source": "afx", "path": "jse/agl"},
         {"exchange": "Gaborone", "source": "afx", "path": "bse/angl"},
         {"exchange": "London", "source": "yahoo", "ticker": "AAL.L"},
     ]},
    # Outside Africa: a small EU market. One London GDR = one Vilnius share, and
    # money moves freely inside the EU, so a gap here would be a real one.
    {"group": "Ignitis Group (Lithuania)", "blocked": False, "note": "Vilnius share vs London GDR, 1 to 1.",
     "listings": [
         {"exchange": "Vilnius", "source": "yahoo", "ticker": "IGN1L.VS"},
         {"exchange": "London", "source": "yahoo", "ticker": "IGN.L"},
     ]},
    # Known traps: big gaps that exist BECAUSE money can't move freely.
    {"group": "Airtel Africa", "blocked": True, "note": "Trap: dollars are hard to get out of Nigeria.",
     "listings": [
         {"exchange": "Lagos", "source": "afx", "path": "ngx/airtelafri"},
         {"exchange": "London", "source": "yahoo", "ticker": "AAF.L"},
     ]},
    {"group": "Seplat Energy", "blocked": True, "note": "Trap: dollars are hard to get out of Nigeria.",
     "listings": [
         {"exchange": "Lagos", "source": "afx", "path": "ngx/seplat"},
         {"exchange": "London", "source": "yahoo", "ticker": "SEPL.L"},
     ]},
]

GOLD_TICKER = "GC=F"  # gold futures, US dollars per ounce
GOLD_OUNCES_PER_UNIT = 0.01

# Prices quoted in cents or pence instead of whole currency units.
MINOR_UNITS = {"ZAC": ("ZAR", 100), "GBX": ("GBP", 100), "GBp": ("GBP", 100)}
# Currencies fixed to another one, used if Yahoo has no direct rate.
PEGS = {"XOF": ("EUR", 655.957), "NAD": ("ZAR", 1.0)}

AFX_URL = "https://afx.kwayisi.org/{path}.html"
HEADERS = {"User-Agent": "market-radar gap tracker (personal research, one visit per page per day)"}

LAST_TRADE_RE = re.compile(
    r"closed its last trading day \(\w+, ([A-Z][a-z]+ \d{1,2}, \d{4})\) at ([\d,]+(?:\.\d+)?) ([A-Za-z]{3})"
)
VOLUME_RE = re.compile(r"Traded Volume\s*([\d.,]+)\s*([KMB]?)")


def page_text(html):
    """Turn HTML into plain text with spaces where the tags were."""
    text = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", html, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("&nbsp;", " ").replace("&amp;", "&")
    return re.sub(r"\s+", " ", text)


def parse_afx(html):
    """Read the last real trade from an afx.kwayisi.org company page.

    We use the sentence "X closed its last trading day (Weekday, Month D, YYYY)
    at PRICE CUR", not the big headline number. The headline can be an
    estimate even when nobody has traded for years.
    """
    text = page_text(html)
    m = LAST_TRADE_RE.search(text)
    if not m:
        return None
    day = datetime.strptime(m.group(1), "%B %d, %Y").date()
    price = float(m.group(2).replace(",", ""))
    currency = m.group(3)
    volume = None
    v = VOLUME_RE.search(text)
    if v:
        volume = float(v.group(1).replace(",", "")) * {"": 1, "K": 1e3, "M": 1e6, "B": 1e9}[v.group(2)]
    return {"last_trade": day, "price": price, "currency": currency, "volume": volume}


def fetch_afx(path):
    try:
        r = requests.get(AFX_URL.format(path=path), headers=HEADERS, timeout=20)
        r.raise_for_status()
    except Exception as e:
        print(f"  {path}: could not load page ({e})")
        return None
    info = parse_afx(r.text)
    if not info:
        print(f"  {path}: page loaded but no last-trade sentence found")
    return info


def fetch_yahoo(ticker):
    try:
        t = yf.Ticker(ticker)
        h = t.history(period="15d", auto_adjust=False)
        currency = (t.fast_info.get("currency") or "").strip()
    except Exception as e:
        print(f"  {ticker}: could not load ({e})")
        return None
    if h is None or h.empty or "Volume" not in h or "Close" not in h:
        print(f"  {ticker}: no recent trades")
        return None
    h = h[h["Volume"] > 0]  # only days with real trades
    if h.empty or not currency:
        print(f"  {ticker}: no recent trades")
        return None
    last = h.iloc[-1]
    return {
        "last_trade": pd.Timestamp(h.index[-1]).date(),
        "price": float(last["Close"]),
        "currency": currency,
        "volume": float(last["Volume"]),
    }


_fx_cache = {}


def usd_rate(currency):
    """How many units of `currency` one US dollar buys today (None if unknown)."""
    if currency == "USD":
        return 1.0
    if currency in _fx_cache:
        return _fx_cache[currency]
    rate = None
    try:
        h = yf.Ticker(f"USD{currency}=X").history(period="10d")
        if not h.empty:
            rate = float(h["Close"].iloc[-1])
    except Exception:
        pass
    if rate is None:
        # Yahoo often blocks GitHub Actions IPs. Free no-key fallback.
        try:
            r = requests.get("https://open.er-api.com/v6/latest/USD", timeout=15)
            r.raise_for_status()
            rate = float(r.json()["rates"][currency])
        except Exception:
            pass
    if rate is None and currency in PEGS:
        base, per_base = PEGS[currency]
        base_rate = usd_rate(base)
        rate = base_rate * per_base if base_rate else None
    _fx_cache[currency] = rate
    if rate is None:
        print(f"  no exchange rate for {currency}")
    return rate


def to_usd(price, currency):
    """Convert a local price to US dollars. Returns (usd, whole-unit currency)."""
    if currency in MINOR_UNITS:
        currency, per_unit = MINOR_UNITS[currency]
        price = price / per_unit
    rate = usd_rate(currency)
    return (price / rate if rate else None), currency


def gold_unit_usd():
    try:
        h = yf.Ticker(GOLD_TICKER).history(period="10d")
        return float(h["Close"].iloc[-1]) * GOLD_OUNCES_PER_UNIT if not h.empty else None
    except Exception:
        return None


def snapshot(today):
    """One row per listing: its last trade, converted to dollars, fresh or stale."""
    rows = []
    gold = gold_unit_usd()
    for g in GROUPS:
        print(g["group"])
        for l in g["listings"]:
            info = fetch_afx(l["path"]) if l["source"] == "afx" else fetch_yahoo(l["ticker"])
            if l["source"] == "afx":
                time.sleep(1)  # be polite to the free site
            if not info:
                continue
            usd, currency = to_usd(info["price"] / l.get("ratio", 1), info["currency"])
            age = (today - info["last_trade"]).days
            rows.append({
                "date": today.isoformat(),
                "group": g["group"],
                "exchange": l["exchange"],
                "symbol": l.get("path") or l.get("ticker"),
                "currency": currency,
                "local_price": info["price"],
                "last_trade": info["last_trade"].isoformat(),
                "days_since_trade": age,
                "volume": info["volume"],
                "usd_price": round(usd, 6) if usd else None,
                "fresh": usd is not None and age <= FRESH_DAYS,
                "gold_value_usd": round(gold, 6) if g.get("gold") and gold else None,
            })
            print(f"  {l['exchange']:13} {info['price']:>12,.2f} {info['currency']}  "
                  f"last trade {info['last_trade']} ({age} days)  = ${usd if usd else float('nan'):.4f}")
    return pd.DataFrame(rows, columns=SNAP_COLUMNS)


OPP_COLUMNS = ["date","group","buy_on","sell_on","buy_usd","sell_usd","gap","net_gap",
               "blocked","check_data","paper_trade","exit_date","exit_sell_usd","result"]
SNAP_COLUMNS = ["date","group","exchange","symbol","currency","local_price","last_trade",
                "days_since_trade","volume","usd_price","fresh","gold_value_usd"]


def find_opportunities(snap):
    """For each group, compare the cheapest and dearest FRESH listings."""
    out = []
    for name, rows in snap.groupby("group"):
        fresh = rows[rows["fresh"] == True]  # noqa: E712 (pandas needs ==)
        if len(fresh) < 2:
            continue
        cheap = fresh.loc[fresh["usd_price"].idxmin()]
        dear = fresh.loc[fresh["usd_price"].idxmax()]
        if cheap.name == dear.name:
            continue  # every fresh listing has the same price: no gap
        gap = dear["usd_price"] / cheap["usd_price"] - 1
        blocked = next(g["blocked"] for g in GROUPS if g["group"] == name)
        out.append({
            "date": cheap["date"],
            "group": name,
            "buy_on": cheap["exchange"],
            "sell_on": dear["exchange"],
            "buy_usd": cheap["usd_price"],
            "sell_usd": dear["usd_price"],
            "gap": round(gap, 5),
            "net_gap": round(gap - COST, 5),
            "blocked": blocked,
            "check_data": gap > SUSPICIOUS_GAP,
            "paper_trade": (gap - COST) > 0 and not blocked and gap <= SUSPICIOUS_GAP,
            "exit_date": None,
            "exit_sell_usd": None,
            "result": None,
        })
    return pd.DataFrame(out, columns=OPP_COLUMNS)


def settle_paper_trades(opps, snaps, today):
    """After TRANSFER_DAYS, check what each paper trade would really have made.

    We bought on the cheap exchange on the trade date, then had to wait for the
    shares to move. We sell at the first FRESH price on the dear exchange on or
    after that day. Result = what we got back, minus the cost, as a fraction.
    """
    if opps.empty:
        return opps
    for i, o in opps.iterrows():
        if not o["paper_trade"] or pd.notna(o["result"]):
            continue
        ready = date.fromisoformat(o["date"]) + timedelta(days=TRANSFER_DAYS)
        if ready > today:
            continue
        later = snaps[
            (snaps["group"] == o["group"])
            & (snaps["exchange"] == o["sell_on"])
            & (snaps["fresh"] == True)  # noqa: E712
            & (snaps["date"] >= ready.isoformat())
        ].sort_values("date")
        if later.empty:
            continue
        exit_row = later.iloc[0]
        opps.at[i, "exit_date"] = exit_row["date"]
        opps.at[i, "exit_sell_usd"] = exit_row["usd_price"]
        opps.at[i, "result"] = round(exit_row["usd_price"] / o["buy_usd"] - 1 - COST, 5)
    return opps


def append_today(path, new, today):
    """Add today's rows to a CSV, replacing any rows already saved for today."""
    if os.path.exists(path) and os.path.getsize(path) > 0:
        try:
            old = pd.read_csv(path)
        except Exception:
            old = pd.DataFrame(columns=new.columns)
        if "date" in old:
            old = old[old["date"] != today.isoformat()]
            new = pd.concat([old, new], ignore_index=True)
    return new


def write_alert(todays, snap, today):
    """Write a short message about today's tradable gaps, or nothing if there are none."""
    if os.path.exists(ALERT_FILE):
        os.remove(ALERT_FILE)
    if todays.empty or "paper_trade" not in todays:
        return
    hits = todays[todays["paper_trade"] == True]  # noqa: E712
    if hits.empty:
        return
    lines = [f"Gap Radar found {len(hits)} gap(s) on {today.isoformat()} that beat the assumed "
             f"{COST:.0%} cost. Paper trading only, not financial advice. Check prices yourself first.", ""]
    for _, o in hits.iterrows():
        lines.append(f"**{o['group']}**: buy on {o['buy_on']}, sell on {o['sell_on']}. "
                     f"Gap {o['gap']:+.1%}, after costs {o['net_gap']:+.1%}.")
        rows = snap[(snap["group"] == o["group"]) & (snap["exchange"].isin([o["buy_on"], o["sell_on"]]))]
        for _, r in rows.iterrows():
            lines.append(f"- {r['exchange']}: {r['local_price']:,.2f} {r['currency']} "
                         f"(about ${r['usd_price']:.4f}), last trade {r['last_trade']}")
        lines.append("")
    with open(ALERT_FILE, "w") as f:
        f.write("\n".join(lines))
    print(f"Alert written to {ALERT_FILE}")


def main():
    today = datetime.now(ET).date()
    snap = snapshot(today)
    if snap.empty:
        print("No prices found at all, nothing saved.")
        return
    snaps = append_today(SNAP_FILE, snap, today)
    opps = append_today(OPP_FILE, find_opportunities(snap), today)
    opps = settle_paper_trades(opps, snaps, today)
    os.makedirs(DATA, exist_ok=True)
    snaps.to_csv(SNAP_FILE, index=False)
    opps.to_csv(OPP_FILE, index=False)
    todays = opps[opps["date"] == today.isoformat()]
    write_alert(todays, snap, today)
    print(f"\nSaved {len(snap)} listings. Gaps today:")
    for _, o in todays.iterrows():
        tag = ("TRAP" if o["blocked"] else "CHECK DATA" if o["check_data"]
               else "PAPER TRADE" if o["paper_trade"] else "too small")
        print(f"  {o['group']:24} buy {o['buy_on']:12} sell {o['sell_on']:12} gap {o['gap']:+.1%}  "
              f"after costs {o['net_gap']:+.1%}  [{tag}]")


if __name__ == "__main__":
    main()
