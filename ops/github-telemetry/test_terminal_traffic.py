import unittest
from unittest.mock import patch

from osher_terminal_traffic import (
    COUNTERS, HISTOGRAMS, INTERVAL, FRESH, SOURCE, read_terminal_traffic, summarize,
)

NOW = 1_800_000_000_000
ST = NOW // INTERVAL * INTERVAL


def record(**values):
    row = {"start_ms": ST, **dict.fromkeys(COUNTERS, 0), **{k: [0]*7 for k in HISTOGRAMS}}
    row.update(page_loads=4, http_2xx=4, http_4xx=1, http_5xx=1,
               ws_attempts=5, ws_accepted=4, ws_rejected=1, ws_completed=2,
               ws_errors=1, ws_client_bytes=15, ws_terminal_bytes=311,
               http_latency=[5, 0, 0, 0, 0, 0, 1], ws_duration=[0, 2, 0, 0, 0, 0, 0])
    return {"schema": 1, "source": SOURCE, "interval_ms": INTERVAL, "generated_at": NOW,
            "started_at": NOW - 600_000, "active_ws": 2, "buckets": [row], **values}


class TerminalTraffic(unittest.TestCase):
    def test_aggregate_counts_and_bounded_percentile(self):
        sample = summarize(record(), NOW)
        self.assertEqual(sample["state"], "measured")
        self.assertTrue(sample["partial"])
        self.assertEqual(sample["totals"]["page_loads"], 4)
        self.assertEqual(sample["totals"]["http_4xx"], 1)
        self.assertEqual(sample["totals"]["ws_terminal_bytes"], 311)
        self.assertEqual(sample["totals"]["http_latency_p95"], {"samples": 6, "upper_ms": None, "above_ms": 1000})
        self.assertEqual(sample["totals"]["ws_duration_p95"], {"samples": 2, "upper_ms": 10_000, "above_ms": 1000})
        self.assertFalse(summarize(record(started_at=NOW - 86_400_000), NOW)["partial"])

    def test_stale_invalid_and_zero_are_distinct(self):
        self.assertEqual(summarize(record(), NOW + FRESH + 1), {"state": "stale", "generated_at": NOW})
        self.assertEqual(summarize(record(buckets=[]), NOW)["totals"]["page_loads"], 0)
        self.assertIsNone(summarize(record(buckets=[]), NOW)["totals"]["http_latency_p95"])
        for invalid in (record(source="other"), record(generated_at=NOW+1), record(active_ws=3),
                        record(active_ws=True), record(buckets=[record()["buckets"][0]]*2)):
            self.assertIsNone(summarize(invalid, NOW))

    def test_reject_extra_fields_and_never_read_arbitrary_path(self):
        row = record()["buckets"][0]
        self.assertIsNone(summarize(record(buckets=[{**row, "username": "example"}]), NOW))
        self.assertIsNone(summarize(record(buckets=[{**row, "http_latency": [1]}]), NOW))
        self.assertIsNone(summarize(record(buckets=[{**row, "start_ms": ST - INTERVAL*288}]), NOW))
        with patch("osher_terminal_traffic.read_record", return_value=record()) as read:
            self.assertEqual(read_terminal_traffic(NOW//1000)["source"], SOURCE)
            read.assert_called_once()
            self.assertEqual(read.call_args.args[1:], ("traffic-v1.json", 0))
