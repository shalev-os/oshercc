import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from collect import main as save_dashboard_cache, prepare_private_traffic_cache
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
            self.assertEqual(read.call_args.kwargs, {"file_mode": 0o640})

    def test_cache_requires_explicit_verified_nonroot_group_and_mode(self):
        self.assertFalse(prepare_private_traffic_cache(17, None))
        with patch("collect.grp.getgrnam", return_value=SimpleNamespace(gr_gid=200)), \
             patch("collect.os.getegid", return_value=100), patch("collect.os.getgroups", return_value=[]):
            self.assertFalse(prepare_private_traffic_cache(17, "dashboard-reader"))
        with patch("collect.grp.getgrnam", return_value=SimpleNamespace(gr_gid=200)), \
             patch("collect.os.getgroups", return_value=[200]), patch("collect.os.fchown") as chown, \
             patch("collect.os.fchmod") as chmod, \
             patch("collect.os.fstat", return_value=SimpleNamespace(st_gid=200, st_mode=0o100640)):
            self.assertTrue(prepare_private_traffic_cache(17, "dashboard-reader"))
            chown.assert_called_once_with(17, -1, 200)
            chmod.assert_called_once_with(17, 0o640)
            chown.side_effect = OSError("denied")
            self.assertFalse(prepare_private_traffic_cache(17, "dashboard-reader"))
            chown.side_effect = None
            chmod.side_effect = OSError("denied")
            self.assertFalse(prepare_private_traffic_cache(17, "dashboard-reader"))

    def test_denied_cache_permission_setup_never_reads_or_emits_private_evidence(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "status.json"
            def fake_collect(old, now, *, traffic, backup):
                self.assertIsNone(traffic(now))
                self.assertIsNone(backup(now))
                return {"schema": 1, "repos": {}, "interfaces": {}}
            with patch("collect.collect", side_effect=fake_collect), patch("collect.read_terminal_traffic") as reader, \
                 patch("collect.read_backup_status") as backup_reader, \
                 patch("collect.prepare_private_traffic_cache", return_value=False):
                save_dashboard_cache(path, "denied-group")
                reader.assert_not_called()
                backup_reader.assert_not_called()
            self.assertEqual(json.loads(path.read_text())["interfaces"], {})
            self.assertEqual(path.stat().st_mode & 0o777, 0o644)
