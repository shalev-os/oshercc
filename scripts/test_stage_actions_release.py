import importlib.util
from pathlib import Path
import stat
import sys
from email.message import Message
import tempfile
import unittest
import zipfile

path = Path(__file__).resolve().parents[1] / "ops/artifact-deployment/stage_actions_release.py"
spec = importlib.util.spec_from_file_location("stager", path)
stager = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stager)
sys.modules["osher_stage_actions_release"] = stager
notify_spec = importlib.util.spec_from_file_location("receiver", path.with_name("record_artifact_delivery.py"))
receiver = importlib.util.module_from_spec(notify_spec)
notify_spec.loader.exec_module(receiver)

class StagerTests(unittest.TestCase):
    def make_package(self, root, files):
        inner = root / "inner.zip"
        with zipfile.ZipFile(inner, "w") as z:
            for name, content in files:
                z.writestr(name, content)
        outer = root / "outer.zip"
        with zipfile.ZipFile(outer, "w") as z:
            z.write(inner, "site.zip")
        return outer

    def test_only_exact_main_success_is_selected(self):
        sha = "a" * 40
        run = dict(head_sha=sha, head_branch="main", event="push", id=1, run_attempt=2,
                   status="completed", conclusion="success", head_repository={"full_name": "owner/repo"})
        self.assertIs(stager.pick_run({"workflow_runs": [run]}, sha, "owner/repo"), run)
        for change in ({"event": "pull_request"}, {"head_sha": "b" * 40}, {"conclusion": "failure"},
                       {"head_repository": {"full_name": "fork/repo"}}):
            self.assertIsNone(stager.pick_run({"workflow_runs": [{**run, **change}]}, sha, "owner/repo"))

    def test_digest_and_expiration_are_mandatory(self):
        a = {"id": 1, "name": "site", "expired": False, "size_in_bytes": 42,
             "digest": "sha256:" + "b" * 64}
        self.assertEqual(stager.pick_artifact({"artifacts": [a]}, "site"), (1, "b" * 64, 42))
        for change in ({"expired": True}, {"digest": None}, {"name": "other"}, {"size_in_bytes": stager.LIMIT * 3}):
            with self.assertRaises(stager.ReleaseError):
                stager.pick_artifact({"artifacts": [{**a, **change}]}, "site")

    def test_unpacks_only_verified_static_shape(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            outer = self.make_package(root, [("index.html", "OK"), ("assets/app.js", "1 + 1")])
            dist = root / "source/dist"
            stager.unpack(outer, "site.zip", dist)
            self.assertEqual((dist / "index.html").read_text(), "OK")
            self.assertEqual((dist / "assets/app.js").read_text(), "1 + 1")

    def test_archive_rejects_bad_paths_and_links(self):
        link = zipfile.ZipInfo("evil")
        link.create_system = 3
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        for name in ("../escape", "/escape", "assets/web.config", "C:\\evil", link):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as d:
                root = Path(d)
                outer = self.make_package(root, [("index.html", "OK"), (name, "bad")])
                with self.assertRaises(stager.ReleaseError):
                    stager.unpack(outer, "site.zip", root / "source/dist")


class KeylessDeliveryTests(unittest.TestCase):
    def headers(self):
        headers = Message()
        headers["X-Osher-Run"] = "42"
        headers["X-Osher-Commit"] = "a" * 40
        for kind, aid in (("Site", "100"), ("Console", "101")):
            headers["X-Osher-" + kind + "-Id"] = aid
            headers["X-Osher-" + kind + "-Url"] = "https://productionresultssa1.blob.core.windows.net/artifacts/example?sig=sample"
        return headers

    def test_matched_delivery_and_expiration(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.assertTrue(receiver.record_delivery(self.headers(), "osher.cc", root, now=100))
            got = stager.read_delivery("deploy.osher.cc", root / "artifacts", now=110)
            self.assertEqual(got["artifact"], 101)
            self.assertEqual(got["run"], 42)
            self.assertIsNone(stager.read_delivery("deploy.osher.cc", root / "artifacts", now=157))
            self.assertEqual(stat.S_IMODE((root / "artifacts/osher.cc.json").stat().st_mode), 0o640)

    def test_each_single_delivery_writes_only_its_own_manifest(self):
        for keep, remove, target in (
            ("Site", "Console", "osher.cc"),
            ("Console", "Site", "deploy.osher.cc"),
        ):
            with self.subTest(target=target), tempfile.TemporaryDirectory() as d:
                root = Path(d)
                headers = self.headers()
                del headers["X-Osher-" + remove + "-Id"]
                del headers["X-Osher-" + remove + "-Url"]
                self.assertEqual(receiver.record_delivery(headers, "osher.cc", root, now=100), (target,))
                self.assertEqual({p.name for p in (root / "artifacts").iterdir()}, {target + ".json"})
                if keep == "Console":
                    with self.assertRaises(ValueError):
                        receiver.record_delivery(headers, "mazonhaosher.co.il", root, now=100)

    def test_incomplete_pair_writes_neither_manifest(self):
        with tempfile.TemporaryDirectory() as d:
            headers = self.headers()
            del headers["X-Osher-Site-Url"]
            with self.assertRaises(stager.ReleaseError):
                receiver.record_delivery(headers, "osher.cc", Path(d), now=100)
            self.assertFalse((Path(d) / "artifacts").exists())

    def test_rejects_cross_site_duplicates_and_untrusted_storage_origins(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            with self.assertRaises(ValueError):
                receiver.record_delivery(self.headers(), "mazonhaosher.co.il", root, now=100)
            dups = self.headers()
            dups["X-Osher-Run"] = "43"
            with self.assertRaises(ValueError):
                receiver.record_delivery(dups, "osher.cc", root, now=100)
            self.assertFalse((root / "artifacts").exists())
        for invalid in ("https://example.org/a?s=1", "http://productionresultssa1.blob.core.windows.net/a?s=1",
                        "https://productionresultssa1.blob.core.windows.net.evil.example/a?s=1",
                        "https://productionresultssa1.blob.core.windows.net@evil.example/a?s=1"):
            with self.subTest(invalid=invalid), self.assertRaises(stager.ReleaseError):
                stager.check_storage_url(invalid)
