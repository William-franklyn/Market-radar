"""Offline tests for radar.py pick ranking.

Run: python -m unittest discover tests
"""

import sys
import types
import unittest

# radar.py imports these at module load; the pick logic does not need them,
# so stub any that are missing in a bare test environment.
for _name in ("feedparser", "pandas_market_calendars", "requests"):
    if _name not in sys.modules:
        try:
            __import__(_name)
        except ImportError:
            sys.modules[_name] = types.ModuleType(_name)

import pandas as pd

import radar


def news(rows):
    """rows: (ticker, sentiment, source, from_search). Surprise fixed at 1,
    so story_score = sentiment * trust. 'Reuters' is trusted (1.0),
    an unknown source is not (below 0.7)."""
    return pd.DataFrame(
        [
            {
                "title": f"story {i}",
                "tickers": [ticker],
                "sentiment": sentiment,
                "surprise": 1.0,
                "source": source,
                "from_search": from_search,
            }
            for i, (ticker, sentiment, source, from_search) in enumerate(rows)
        ],
        columns=["title", "tickers", "sentiment", "surprise", "source", "from_search"],
    )


def ranked(table):
    picks = table[table["pick_rank"].notna()].sort_values("pick_rank")
    return list(picks.index)


class PickRankingTests(unittest.TestCase):
    def test_qualified_stock_wins(self):
        table = radar.company_scores(news([
            ("MU", 0.6, "Reuters", False),
            ("MU", 0.6, "Reuters", False),
            ("TSLA", 0.9, "Reuters", False),  # stronger but only 1 trusted story
        ]))
        self.assertEqual(ranked(table), ["MU"])

    def test_no_qualified_stock_still_ranks_top_pick(self):
        # Like 2026-12-30: best average score has only one trusted story.
        table = radar.company_scores(news([
            ("MRNA", 0.765, "Reuters", False),
            ("NRG", 0.56, "Reuters", False),
            ("ORCL", 0.438, "Reuters", False),
            ("AMD", -0.2, "Reuters", False),
        ]))
        self.assertEqual(ranked(table), ["MRNA", "NRG", "ORCL"])
        self.assertEqual(table.loc["MRNA", "pick_rank"], 1)

    def test_all_negative_day_ranks_least_bad(self):
        table = radar.company_scores(news([
            ("TSLA", -0.5, "Reuters", False),
            ("AMD", -0.1, "Reuters", False),
        ]))
        self.assertEqual(ranked(table)[0], "AMD")

    def test_no_company_news_no_pick(self):
        table = radar.company_scores(news([]))
        self.assertEqual(ranked(table), [])


if __name__ == "__main__":
    unittest.main()
