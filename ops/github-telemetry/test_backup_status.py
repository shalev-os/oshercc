import unittest
from unittest.mock import patch
from collect import read_backup_status, collect

class BackupStatusTest(unittest.TestCase):
    def test_sanitizes_and_expires_independent_checks(self):
        now = 1700000000
        record = {"source":"standby-monitor", "secret":"not forwarded",
            "tunnel":{"state":"online","observed_at":now*1000, "secret":"not forwarded"},
            "terminal":{"state":"online","observed_at":now*1000-301000},
            "sync":{"observed_at":now*1000,"completed":4,"total":4,"log":"not forwarded"}}
        with patch("collect.read_terminal_record", return_value=record):
            self.assertEqual(read_backup_status(now), {"source":"standby-monitor",
                "tunnel":{"state":"online","observed_at":now*1000},
                "sync":{"observed_at":now*1000,"completed":4,"total":4}})
        with patch("collect.read_terminal_record", return_value={"source":"fake"}):
            self.assertIsNone(read_backup_status(now))

    def test_absent_record_does_not_reuse_previous_sample(self):
        old = {"blocked_until":2000,"interfaces":{"osher-backup":{"source":"standby-monitor"}}}
        result = collect(old, 1000, backup=lambda _:None)
        self.assertNotIn("osher-backup", result["interfaces"])
