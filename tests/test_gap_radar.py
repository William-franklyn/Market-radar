"""Offline checks for gap_radar.py. No internet needed: we feed it saved text.
Run with:  python -m unittest discover tests
"""

import os
import sys
import unittest
from datetime import date

import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import gap_radar as gr  # noqa: E402

# Shaped like an afx.kwayisi.org company page (tags, a headline price, a table).
PAGE = """
<html><head><script>var x = 1;</script></head><body>
<h1>KCB - KCB Group</h1>
<div class="t">KCB 1,846.39 &#9652; 4.97 (0.27%)</div>
<table><tr><th>Traded Volume</th><td>11.8M</td></tr>
<tr><th>Number of Deals</th><td>199</td></tr></table>
<p>The current share price of KCB Group (KCB) is UGX 1,846.39. KCB closed its last
trading day (Wednesday, August 11, 2021) at 1,503.12 UGX per share on the Uganda
Securities Exchange (USE).</p>
</body></html>
"""


def snap_row(group, exchange, usd, fresh, day="2026-12-14"):
    return {"date": day, "group": group, "exchange": exchange, "usd_price": usd, "fresh": fresh}


class ParseTests(unittest.TestCase):
    def test_reads_last_real_trade_not_headline(self):
        info = gr.parse_afx(PAGE)
        self.assertEqual(info["last_trade"], date(2021, 8, 11))
        self.assertEqual(info["price"], 1503.12)  # not the 1,846.39 headline estimate
        self.assertEqual(info["currency"], "UGX")
        self.assertEqual(info["volume"], 11_800_000)

    def test_page_without_trade_sentence(self):
        self.assertIsNone(gr.parse_afx("<p>No data</p>"))

    def test_cents_become_rand(self):
        old = gr.usd_rate
        gr.usd_rate = lambda c: {"ZAR": 18.0}[c]
        try:
            usd, cur = gr.to_usd(9000, "ZAC")  # 9000 cents = R90
        finally:
            gr.usd_rate = old
        self.assertEqual(cur, "ZAR")
        self.assertAlmostEqual(usd, 5.0)


class GapTests(unittest.TestCase):
    def test_huge_gap_is_flagged_not_traded(self):
        snap = pd.DataFrame([
            snap_row("Anglo American", "Johannesburg", 30.0, True),
            snap_row("Anglo American", "London", 3000.0, True),  # pence read as pounds
        ])
        o = gr.find_opportunities(snap).iloc[0]
        self.assertTrue(o["check_data"])
        self.assertFalse(o["paper_trade"])

    def test_equal_prices_give_no_row(self):
        snap = pd.DataFrame([
            snap_row("KCB Group", "Nairobi", 1.0, True),
            snap_row("KCB Group", "Kampala", 1.0, True),
        ])
        self.assertTrue(gr.find_opportunities(snap).empty)

    def test_stale_listing_is_ignored(self):
        snap = pd.DataFrame([
            snap_row("KCB Group", "Nairobi", 0.60, True),
            snap_row("KCB Group", "Kampala", 0.90, False),  # old price, 50% "gap" is fake
        ])
        self.assertTrue(gr.find_opportunities(snap).empty)

    def test_gap_after_costs(self):
        snap = pd.DataFrame([
            snap_row("KCB Group", "Nairobi", 1.00, True),
            snap_row("KCB Group", "Kampala", 1.10, True),
        ])
        o = gr.find_opportunities(snap).iloc[0]
        self.assertEqual((o["buy_on"], o["sell_on"]), ("Nairobi", "Kampala"))
        self.assertAlmostEqual(o["gap"], 0.10)
        self.assertAlmostEqual(o["net_gap"], 0.10 - gr.COST)
        self.assertTrue(o["paper_trade"])

    def test_blocked_group_never_trades(self):
        snap = pd.DataFrame([
            snap_row("Airtel Africa", "Lagos", 1.0, True),
            snap_row("Airtel Africa", "London", 2.0, True),
        ])
        o = gr.find_opportunities(snap).iloc[0]
        self.assertTrue(o["blocked"])
        self.assertFalse(o["paper_trade"])

    def test_paper_trade_settles_after_transfer(self):
        opps = pd.DataFrame([{
            "date": "2026-12-14", "group": "KCB Group", "buy_on": "Nairobi", "sell_on": "Kampala",
            "buy_usd": 1.00, "sell_usd": 1.10, "gap": 0.10, "net_gap": 0.06, "blocked": False,
            "paper_trade": True, "exit_date": None, "exit_sell_usd": None, "result": None,
        }])
        snaps = pd.DataFrame([
            snap_row("KCB Group", "Kampala", 1.10, True, "2026-12-14"),
            snap_row("KCB Group", "Kampala", 1.02, True, "2026-12-17"),  # gap shrank while shares moved
        ])
        # Too early: shares still moving.
        out = gr.settle_paper_trades(opps.copy(), snaps, date(2026, 12, 15))
        self.assertTrue(pd.isna(out.iloc[0]["result"]))
        # After the transfer: sold at the later price, minus costs.
        out = gr.settle_paper_trades(opps.copy(), snaps, date(2026, 12, 17))
        self.assertEqual(out.iloc[0]["exit_date"], "2026-12-17")
        self.assertAlmostEqual(out.iloc[0]["result"], 1.02 / 1.00 - 1 - gr.COST)


class AlertTests(unittest.TestCase):
    def test_alert_only_for_tradable_gaps(self):
        import tempfile
        d = tempfile.mkdtemp()
        old = gr.ALERT_FILE
        gr.ALERT_FILE = os.path.join(d, "alert.md")
        try:
            snap = pd.DataFrame([
                {**snap_row("KCB Group", "Nairobi", 1.00, True), "local_price": 130.0, "currency": "KES", "last_trade": "2026-12-14"},
                {**snap_row("KCB Group", "Kampala", 1.10, True), "local_price": 4070.0, "currency": "UGX", "last_trade": "2026-12-14"},
            ])
            opps = gr.find_opportunities(snap)
            gr.write_alert(opps, snap, date(2026, 12, 14))
            text = open(gr.ALERT_FILE).read()
            self.assertIn("KCB Group", text)
            self.assertIn("buy on Nairobi, sell on Kampala", text)
            gr.write_alert(opps.iloc[0:0], snap, date(2026, 12, 15))  # no gaps: no file
            self.assertFalse(os.path.exists(gr.ALERT_FILE))
        finally:
            gr.ALERT_FILE = old


if __name__ == "__main__":
    unittest.main()
