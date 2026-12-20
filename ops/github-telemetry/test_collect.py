import json
import stat
from types import SimpleNamespace
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from collect import collect, REPOS, TERMINAL_REPO, TERMINAL_WORKFLOW, read_terminal_publication, read_terminal_availability, read_terminal_fallback, read_terminal_timer, read_terminal_service_health, terminal_gateway_listening, runs_for, read_ai_listener

from register_terminal_availability import verified_availability

class CollectorTest(unittest.TestCase):
    def test_ai_checks_only_fixed_local_listener_and_sanitizes(self):
        def checked(state, loaded="loaded"):
            def run(command, **kwargs):
                self.assertEqual(command[2], "osher-ai.service")
                return SimpleNamespace(returncode=0, stdout=f"LoadState={loaded}\nActiveState={state}\n")
            return run

        class Listener:
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return None

        def connect(address, *, timeout):
            self.assertEqual((address, timeout), (("127.0.0.1", 8074), 1))
            return Listener()

        self.assertEqual(read_ai_listener(100, run=checked("active"), connect=connect),
                         {"state":"online", "observed_at":100000, "source":"local-service-listener"})
        self.assertEqual(read_ai_listener(100, run=checked("failed"), connect=connect)["state"], "offline")
        self.assertIsNone(read_ai_listener(100, run=checked("activating"), connect=connect))
        self.assertIsNone(read_ai_listener(100, run=checked("inactive", "not-found"), connect=connect))
        self.assertIsNone(read_ai_listener(100, run=checked("active"),
                          connect=lambda *a, **kw: (_ for _ in ()).throw(OSError("private detail"))))

    def test_terminal_host_health_requires_both_exact_service_states(self):
        def observe(raw, code=0):
            return read_terminal_service_health(1000,run=lambda *args, **kwargs: SimpleNamespace(returncode=code,stdout=raw),listener=lambda:True)
        self.assertEqual(observe("active\nactive\n"),{"active":True,"observed_at":1000000,"source":"terminal-origin-listener"})
        self.assertIsNone(observe("active\ninactive\n",3))
        self.assertIsNone(observe("active\n"))
        self.assertIsNone(observe("active\nactivating\n"))

    def test_only_active_listening_gateway_route_is_counted(self):
        with TemporaryDirectory() as dirname:
            path = Path(dirname) / "unix"
            valid = "0000: 00000002 00000000 00010000 0001 01 55 /run/osher-web-terminal/gateway.sock"
            path.write_text(valid)
            self.assertTrue(terminal_gateway_listening(path))
            for bad in (valid.replace("00010000","00000000"), valid + ".bak", valid.replace("0001 01","0001 03")):
                path.write_text(bad)
                self.assertFalse(terminal_gateway_listening(path))
        self.assertIsNone(read_terminal_service_health(1000,run=lambda *a, **kw: SimpleNamespace(returncode=0,stdout="active\nactive\n"),listener=lambda:False))

    def test_terminal_timer_requires_enabled_active_and_future_run(self):
        base = "LoadState=loaded\nActiveState=active\nUnitFileState=enabled\n"
        scheduled = "NextElapseUSecRealtime=Thu 1970-01-01 00:20:00 UTC\n"
        def observe(raw, code=0):
            return read_terminal_timer(1000,run=lambda *args, **kwargs: SimpleNamespace(returncode=code,stdout=raw))
        self.assertEqual(observe(base+scheduled),{"active":True,"observed_at":1000000,"next_at":1200000})
        self.assertEqual(observe(base.replace("enabled","disabled")+scheduled)["active"],False)
        self.assertIsNone(observe(base+"NextElapseUSecRealtime=n/a\n"))
        self.assertIsNone(observe(base+scheduled,1))
        self.assertIsNone(observe(base.replace("LoadState=loaded","LoadState=not-found")+scheduled))

    def test_terminal_origin_result_rejects_future_old_and_untrusted(self):
        data = dict(schema=1,source="verified-installed-origin",checked_at=100000000,result="matched",release="a"*40)
        with patch("collect.read_terminal_record",return_value=data):
            self.assertEqual(read_terminal_fallback(100000)["release"],"a"*40)
            self.assertIsNone(read_terminal_fallback(99999))
            self.assertIsNone(read_terminal_fallback(100000+26*3600+1))
        with patch("collect.read_terminal_record",return_value={**data,"source":"github"}):
            self.assertIsNone(read_terminal_fallback(100000))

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
        saved=collect(old, 1100, down)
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

    def test_run_lists_are_fair_and_dont_consume_the_optional_job_budget(self):
        calls=[]
        old={}
        for instant in range(1000,11_800,15):
            def fetch(path):
                repo=next(r for r in REPOS if path.startswith("/repos/"+r+"/"))
                is_job="/jobs?" in path
                calls.append((instant,repo,is_job))
                if is_job:
                    return {"jobs":[{"status":"in_progress","steps":[{"status":"in_progress","name":"Build site"}]}]},0
                rid=10+REPOS.index(repo)+100*(instant//270)
                run=dict(id=rid,head_sha="a"*40,head_repository={"full_name":repo},head_branch="main",
                         path=TERMINAL_WORKFLOW if repo==TERMINAL_REPO else ".github/workflows/deploy.yml",
                         event="push",status="in_progress")
                return {"workflow_runs":[run]},0
            old=collect(old,instant,fetch)
        for repo in REPOS:
            times=[t for t,r,job in calls if r==repo and not job]
            self.assertGreater(len(times),30)
            self.assertTrue(all(b-a>=270 for a,b in zip(times,times[1:])))
            self.assertEqual(times,[t for t,r,job in calls if r==REPOS[0] and not job])
        for t,_,_ in calls:
            last_hour=[entry for entry in calls if t-3600 < entry[0]<=t]
            self.assertLessEqual(len(last_hour),48)
            self.assertLessEqual(sum(job for _,_,job in last_hour),6)
        self.assertFalse(any(r==TERMINAL_REPO for _,r,is_job in calls if is_job))

    def test_rate_limit_rotates_to_oldest_repo_and_fresh_job_proof_ages_out(self):
        checked=[]
        def backoff(path):
            checked.append(path)
            return None,1100
        saved=collect({},1000,backoff)
        def ok(path):
            checked.append(path)
            return {"workflow_runs":[]},0
        result=collect(saved,1110,ok)
        self.assertEqual(len(checked),3)
        self.assertTrue(checked[0].startswith("/repos/"+REPOS[0]+"/"))
        self.assertTrue(checked[1].startswith("/repos/"+REPOS[1]+"/"))
        self.assertTrue(checked[2].startswith("/repos/"+TERMINAL_REPO+"/"))
        self.assertNotIn("fetched",result["repos"][REPOS[0]])

        repo=REPOS[0]
        runs=[{"id":50,"status":"in_progress","path":".github/workflows/deploy.yml"}]
        job={"run_id":50,"observed_at":1000,"steps":[{"status":"in_progress","name":"Build site"}]}
        snapshot={"repos":{repo:{"runs":runs,"fetched":1_000_000,"checked_at":1000,"job":job,"jobs":[job]}},
                  "blocked_until":1300,"job_checks":[[50,1000]]}
        self.assertEqual(collect(snapshot,1119,ok)["repos"][repo]["job"],job)
        self.assertIsNone(collect(snapshot,1120,ok)["repos"][repo]["job"])
