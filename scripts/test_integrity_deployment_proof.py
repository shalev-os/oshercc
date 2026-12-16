import copy
import unittest
from integrity_deployment_proof import reconcile, SAFE_COVERAGE


class DeploymentProofTests(unittest.TestCase):
    def setUp(self):
        def state(sha):
            return {"sha256": sha * 64, "mode": 0o644, "uid": 0, "gid": 0}
        rows = [
            {"path": "/var/www/osher.cc/index.html", "before": state("a"), "after": state("b")},
            {"path": "/var/www/osher.cc/assets/app.js", "before": None, "after": state("c")},
        ]
        self.scan = {"complete": True, "coverage": SAFE_COVERAGE, "scanTimestampMicros": 400, "scanStartedMicros": 300,
                     "baselineTimestampMicros": 100, "servingCommit": "d" * 40, "changes": rows}
        self.release = {"validated": True, "coverage": SAFE_COVERAGE, "publishedMicros": 200, "healthCheck": "passed",
                        "commit": "d" * 40, "source": "validated-deployment", "changes": copy.deepcopy(rows)}

    def test_exact_release_matches_without_disclosing_paths_or_guessing_dot(self):
        self.release["actor"] = "dot"
        proof = reconcile(self.scan, self.release)
        self.assertEqual(proof["verifiedFiles"], 2)
        self.assertEqual(proof["actor"], "unknown")
        self.assertEqual(proof["scanTimestampMicros"], 400)
        self.assertNotIn("/var/www", str(proof))

    def test_timestamp_alone_and_incomplete_records_are_not_proof(self):
        self.scan.pop("changes")
        self.assertIsNone(reconcile(self.scan, self.release))

    def test_partial_or_mismatched_sets_are_not_proof(self):
        self.scan["changes"].pop()
        self.assertIsNone(reconcile(self.scan, self.release))
        self.scan["changes"] = copy.deepcopy(self.release["changes"])
        self.scan["changes"][0]["before"]["sha256"] = "e" * 64
        self.assertIsNone(reconcile(self.scan, self.release))

    def test_metadata_mismatch_and_incomplete_coverage_are_not_proof(self):
        self.scan["changes"][0]["before"]["mode"] = 0o600
        self.assertIsNone(reconcile(self.scan, self.release))
        self.scan["changes"][0]["before"]["mode"] = 0o644
        self.scan["coverage"] = "unknown"
        self.assertIsNone(reconcile(self.scan, self.release))

    def test_changed_config_or_late_or_wrong_release_fails_closed(self):
        self.scan["changes"][0]["path"] = self.release["changes"][0]["path"] = "/etc/nginx/config"
        self.assertIsNone(reconcile(self.scan, self.release))
        self.scan["changes"][0]["path"] = self.release["changes"][0]["path"] = "/var/www/osher.cc/index.html"
        self.release["publishedMicros"] = 300
        self.assertIsNone(reconcile(self.scan, self.release))
        self.release["publishedMicros"] = 200
        self.scan["servingCommit"] = "e" * 40
        self.assertIsNone(reconcile(self.scan, self.release))


if __name__ == "__main__":
    unittest.main()
