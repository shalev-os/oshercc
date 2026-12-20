"""Exercise systemd lifecycle trust and the exported collector document."""
import importlib.util
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("collector", Path(__file__).with_name("collect-deployment-events.py"))
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)

BUILD = "osher-site-build@osher.cc.service"
DEPLOY = "osher-site-deploy@deploy.osher.cc.service"
START, FINISH, FAIL = tuple(collector.MANAGER_PHASES)


def journal(unit=BUILD, **fields):
    return {
        "UNIT": unit, "_PID": "1", "_UID": "0", "MESSAGE_ID": START,
        "JOB_ID": "481", "_BOOT_ID": "0" * 32,
        "__REALTIME_TIMESTAMP": str(int(datetime.now(timezone.utc).timestamp() * 1_000_000)),
        "MESSAGE": "private-cmd: /hidden/token",
        **fields,
    }


class ManagerEvents(unittest.TestCase):
    def test_classifies_official_lifecycle_from_structured_fields(self):
        self.assertEqual(collector.deployment_manager_phase(journal(), BUILD), (
            "info", "Build start job started", {"phase": "started", "trigger": "systemd", "jobId": 481}))
        finish = journal(DEPLOY, MESSAGE_ID=FINISH, JOB_TYPE="start", JOB_RESULT="done")
        self.assertEqual(collector.deployment_manager_phase(finish, DEPLOY)[2]["phase"], "finished")
        failure = journal(DEPLOY, MESSAGE_ID=FAIL, JOB_RESULT="timeout")
        self.assertEqual(collector.deployment_manager_phase(failure, DEPLOY)[0], "error")
        self.assertNotIn("jobId", collector.deployment_manager_phase(journal(JOB_ID="4294967296"), BUILD)[2])
        self.assertNotIn("published", collector.deployment_manager_phase(finish, DEPLOY)[2])

    def test_rejects_service_text_other_units_and_inconsistent_fields(self):
        wrong = [
            journal(_PID="405"), journal(_UID="65534"), journal(DEPLOY),
            journal(MESSAGE_ID=["unexpected"]), journal(MESSAGE_ID=None, MESSAGE="Starting something"),
            journal(JOB_TYPE="reload"), journal(JOB_RESULT="timeout"), journal(MESSAGE_ID=FINISH, JOB_RESULT="timeout"),
            journal(MESSAGE_ID=FAIL, JOB_RESULT="done"), journal(UNIT=None, _SYSTEMD_UNIT=BUILD),
        ]
        for row in wrong:
            self.assertIsNone(collector.deployment_manager_phase(row, BUILD), row)
        aide = "osher-integrity-check.service"
        self.assertIsNone(collector.deployment_manager_phase(journal(aide), aide))
        self.assertIsNone(collector.describe("Failed to start this string", "Build"))

    def test_ai_service_exports_manager_fields_only(self):
        unit = "osher-ai.service"
        good = journal(unit, MESSAGE_ID=FINISH, JOB_TYPE="start", JOB_RESULT="done")
        untrusted = journal(unit, _PID="12", MESSAGE="private prompt")
        with patch.object(collector, "load_proof", return_value=None), patch.object(
            collector.subprocess, "check_output", side_effect=lambda args, **kw:
            "\n".join(map(json.dumps, (good, untrusted))) if args[-1] == unit else ""
        ):
            rows = collector.collect()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["component"], "AI service")
        self.assertEqual(rows[0]["details"]["phase"], "finished")
        self.assertNotIn("prompt", json.dumps(rows))

    def test_main_exports_manager_rows_and_preserves_publish_contract(self):
        plain = journal(DEPLOY, _SYSTEMD_UNIT=DEPLOY, _PID="581", MESSAGE="Deployed deploy.osher.cc at " + "a" * 40)
        rollback = journal(DEPLOY, _SYSTEMD_UNIT=DEPLOY, _PID="581", MESSAGE="Health check failed /hidden/token")
        old = {"time": collector.iso_now(), "site": "deploy.osher.cc", "component": "Deploy",
               "level": "error", "message": "Deploy failed", "details": {"phase": "failed", "trigger": "systemd"}}

        def journalctl(args, **kwargs):
            self.assertIn("_UID", str(args))
            self.assertIn("JOB_ID", str(args))
            self.assertNotIn("_CMDLINE", str(args))
            unit = args[-1]
            fixtures = {
                BUILD: [journal(), journal(MESSAGE_ID=FINISH, JOB_RESULT="done"),
                        journal(_PID="42"), journal(JOB_ID="bad", __REALTIME_TIMESTAMP="broken")],
                DEPLOY: [journal(DEPLOY, MESSAGE_ID=FAIL, JOB_RESULT="exit-code"), plain, rollback],
            }
            return "\n".join(map(json.dumps, fixtures.get(unit, [])))

        with tempfile.TemporaryDirectory() as directory, patch.multiple(
            collector, DIRECTORY=Path(directory), load_proof=lambda: None, host_events=lambda: [],
            audit_events=lambda: [], visit_events=lambda: [], security_metrics=lambda: {},
        ), patch.object(collector.subprocess, "check_output", side_effect=journalctl):
            (Path(directory) / "events.json").write_text(json.dumps([old]))
            collector.main()
            events = json.loads((Path(directory) / "events.json").read_text())
        self.assertEqual(len(events), 5)
        self.assertEqual({row["details"].get("phase") for row in events}, {"started", "finished", "failed", None})
        self.assertTrue(any(event["details"].get("outcome") == "published" for event in events))
        self.assertTrue(any(event["details"].get("rollback") == "restored" for event in events))
        exported = json.dumps(events)
        self.assertNotIn("private-cmd", exported)
        self.assertNotIn("/hidden/token", exported)


if __name__ == "__main__":
    unittest.main()
