import json
import stat
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from collect import collect, REPOS, TERMINAL_REPO, TERMINAL_WORKFLOW, read_terminal_publication, read_terminal_availability, runs_for

from register_terminal_availability import verified_availability

class CollectorTest(unittest.TestCase):
    def test_filters_sources_and_steps_then_reuses_cache(self):
        calls=[]
        def fetch(path):
            calls.append(path)
            repo=next(r for r in REPOS if path.startswith('/repos/'+r+'/'))
            if '/jobs?' in path:
                return {"jobs":[{"status":"in_progress","steps":[{"status":"in_progress","name":"Install dependencies"}]}]}, 0
            good=dict(id=3, head_sha="a"*40, head_repository={"full_name":repo},head_branch="main",
                path=TERMINAL_WORKFLOW if repo == TERMINAL_REPO else ".github/workflows/deploy.yml",event="push",status="in_progress",secret="must not escape")
            return {"workflow_runs":[good,{**good,"head_repository":{"full_name":"fork/repo"}}]}, 0
        saved=collect({}, 1000, fetch)
        self.assertEqual(len(calls),5)
        for item in saved["repos"].values():
            self.assertEqual(len(item["runs"]),1)
            self.assertNotIn("secret",item["runs"][0])
            if item is saved["repos"][TERMINAL_REPO]:
                self.assertIsNone(item["job"])
            else:
                self.assertEqual(item["job"]["steps"][0]["name"],"Install dependencies")
        self.assertEqual(saved,collect(saved,1010,fetch))
        self.assertEqual(len(calls),5)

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

    def test_terminal_packaging_matches_only_exact_main_workflow(self):
        row = dict(id=10, head_sha="a"*40, head_repository={"full_name":TERMINAL_REPO},
            head_branch="main",path=TERMINAL_WORKFLOW,event="push",status="completed",conclusion="success")
        self.assertEqual(len(runs_for(TERMINAL_REPO,[row])),1)
        self.assertEqual(runs_for(TERMINAL_REPO,[{**row,"path":".github/workflows/deploy.yml"},
            {**row,"head_branch":"feature"},{**row,"event":"pull_request"}]),[])
        self.assertEqual(runs_for(REPOS[0],[{**row,"head_repository":{"full_name":REPOS[0]}}]),[])

    def test_terminal_evidence_requires_root_owned_recent_record(self):
        data=dict(schema=1,source="verified-origin",release="a"*40,observed_at=999000,
                  assets={n:"b"*64 for n in ("index.html","terminal.css","terminal.mjs","connection.mjs")})
        def read(now,data,owner=0,mode=0o644):
            raw=json.dumps(data).encode()
            directory=SimpleNamespace(st_uid=0,st_mode=stat.S_IFDIR|0o755)
            file=SimpleNamespace(st_uid=owner,st_mode=stat.S_IFREG|mode,st_nlink=1,st_size=len(raw))
            with patch("collect.os.open",side_effect=[11,12]), patch("collect.os.fstat",side_effect=[directory,file]), patch("collect.os.read",return_value=raw), patch("collect.os.close"):
                return read_terminal_publication(now)
        expected={"source":"verified-origin","verified":True,"release":"a"*40,"observed_at":999000}
        self.assertEqual(read(1000,data),expected)
        self.assertIsNone(read(1300,data))
        self.assertIsNone(read(998,data))
        self.assertIsNone(read(1000,data,owner=1000))
        self.assertIsNone(read(1000,data,mode=0o664))
        self.assertIsNone(read(1000,{**data,"source":"github"}))
        self.assertIsNone(read(1000,{**data,"release":"not-a-sha"}))
        self.assertIsNone(read(1000,{**data,"assets":{}}))
        self.assertEqual(collect({"blocked_until":1200},1000,publication=lambda now:expected)["interfaces"],
                         {"osher-terminal":expected})
        self.assertEqual(collect({"blocked_until":1200,"interfaces":{"osher-terminal":expected}},1000,
                                 publication=lambda now:None)["interfaces"],{})

    def test_only_fresh_independent_terminal_health_counts(self):
        good = verified_availability("online",999,1000)
        self.assertEqual(good["source"],"authenticated-terminal-roundtrip")
        with self.assertRaises(ValueError):
            verified_availability("online",879,1000)
        with self.assertRaises(ValueError):
            verified_availability("online",1001,1000)
        def read(data,now):
            with patch("collect.read_terminal_record",return_value=data) as get:
                result = read_terminal_availability(now)
                self.assertEqual(get.call_args.args[1],"availability.json")
                return result
        expected = {k:v for k,v in good.items() if k != "schema"}
        self.assertEqual(read(good,1000),expected)
        self.assertEqual(read({**good,"state":"offline"},1000)["state"],"offline")
        self.assertIsNone(read(good,1120))
        self.assertIsNone(read({**good,"source":"verified-origin"},1000))
        vals = collect({"blocked_until":1300},1000,publication=lambda _:None,availability=lambda _:expected)
        self.assertEqual(vals["interfaces"],{"osher-terminal":{"availability":expected}})
        stale = collect(vals,1100,publication=lambda _:None,availability=lambda _:None)
        self.assertEqual(stale["interfaces"],{})
