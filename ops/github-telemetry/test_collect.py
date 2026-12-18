import unittest
from collect import collect, REPOS, runs_for

class CollectorTest(unittest.TestCase):
    def test_filters_sources_and_steps_then_reuses_cache(self):
        calls=[]
        def fetch(path):
            calls.append(path)
            repo=next(r for r in REPOS if path.startswith('/repos/'+r+'/'))
            if '/jobs?' in path:
                return {"jobs":[{"status":"in_progress","steps":[{"status":"in_progress","name":"Install dependencies"}]}]}, 0
            good=dict(id=3, head_sha="a"*40, head_repository={"full_name":repo},head_branch="main",
                path=".github/workflows/deploy.yml",event="push",status="in_progress",secret="must not escape")
            return {"workflow_runs":[good,{**good,"head_repository":{"full_name":"fork/repo"}}]}, 0
        saved=collect({}, 1000, fetch)
        self.assertEqual(len(calls),4)
        for item in saved["repos"].values():
            self.assertEqual(len(item["runs"]),1)
            self.assertNotIn("secret",item["runs"][0])
            self.assertEqual(item["job"]["steps"][0]["name"],"Install dependencies")
        self.assertEqual(saved,collect(saved,1010,fetch))
        self.assertEqual(len(calls),4)

    def test_only_validated_delivery_build_id_is_retained(self):
        repo = REPOS[0]
        row = dict(id=10, head_sha="a"*40, head_repository={"full_name":repo}, head_branch="main",
            path=".github/workflows/trigger-linux-deploy.yml", event="workflow_run",
            status="completed", conclusion="success", display_title="Deliver build 42")
        self.assertEqual(runs_for(repo, [row])[0]["source_run_id"], 42)
        self.assertIsNone(runs_for(repo, [{**row, "display_title":"untrusted text"}])[0]["source_run_id"])
        self.assertNotIn("display_title", runs_for(repo, [row])[0])

    def test_rate_limit_skips_other_repository(self):
        calls=[]
        def throttled(path):
            calls.append(path)
            return None, 1300
        saved=collect({}, 1000, throttled)
        self.assertEqual(len(calls),1)
        self.assertEqual(saved["blocked_until"],1300)
        self.assertEqual(collect(saved,1150,throttled),saved)
        self.assertEqual(len(calls),1)

    def test_error_does_not_refresh_last_success(self):
        old={"repos":{r:{"runs":[],"fetched":800000,"checked_at":800} for r in REPOS}}
        def down(_): raise OSError("network")
        saved=collect(old, 1000, down)
        self.assertTrue(all(v["fetched"]==800000 for v in saved["repos"].values()))
