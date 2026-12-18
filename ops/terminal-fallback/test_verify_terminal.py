from hashlib import sha256
import json
import os
from pathlib import Path
import socket
from tempfile import TemporaryDirectory
import unittest

from verify_terminal import FILES, UNITS, verify_installed, write_result


class FallbackTests(unittest.TestCase):
    def setUp(self):
        scratch = TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.public = self.root / "public"
        self.public.mkdir()
        self.manifest = self.root / "approved.json"
        self.state = self.root / "state"
        self.state.mkdir()
        self.path = self.root / "gateway.sock"
        self.gateway = socket.socket(socket.AF_UNIX)
        self.addCleanup(self.gateway.close)
        self.gateway.bind(str(self.path))
        self.calls = []
        assets = {}
        for name in FILES:
            bytes_ = ("sample:" + name).encode()
            (self.public / name).write_bytes(bytes_)
            assets[name] = sha256(bytes_).hexdigest()
        self.record = {"schema": 1, "release": "c" * 40, "assets": assets}
        self.write_manifest()

    def write_manifest(self):
        self.manifest.write_text(json.dumps(self.record))

    def check(self, working=True):
        def unit(name):
            self.calls.append(name)
            return working
        return verify_installed(self.manifest, self.public, self.path, units_active=unit,
                                trusted_uid=os.getuid(), clock=lambda: 3000)

    def test_matching_package_is_not_authenticated_or_interactive_evidence(self):
        record = self.check()
        self.assertEqual(record, {"schema": 1, "source": "verified-installed-origin",
                                  "checked_at": 3000000, "result": "matched", "release": "c"*40})
        self.assertEqual(self.calls, list(UNITS))

    def test_mixed_release_is_drift(self):
        (self.public / FILES[0]).write_text("different")
        self.assertEqual(self.check()["result"], "drift")
        self.assertEqual(self.calls, [])

    def test_missing_asset_and_symlink_are_unverified(self):
        asset = self.public / FILES[0]
        asset.unlink()
        self.assertEqual(self.check()["result"], "unverified")
        asset.symlink_to(self.public / FILES[1])
        self.assertEqual(self.check()["result"], "unverified")

    def test_service_or_socket_failure_does_not_attest(self):
        self.assertEqual(self.check(working=False)["result"], "unverified")
        self.path.unlink()
        self.path.write_text("not a socket")
        self.assertEqual(self.check()["result"], "unverified")

    def test_untrusted_approval_never_validates(self):
        self.manifest.chmod(0o666)
        self.assertEqual(self.check()["result"], "unverified")
        self.assertIsNone(self.check()["release"])
        self.manifest.chmod(0o644)
        self.record["assets"]["extra"] = "0" * 64
        self.write_manifest()
        self.assertEqual(self.check()["result"], "unverified")

    def test_sanitized_atomic_write_only_in_distinct_state_dir(self):
        before = self.manifest.read_bytes()
        record = self.check()
        output = self.state / "fallback.json"
        output.symlink_to(self.manifest)
        write_result(record, self.state, trusted_uid=os.getuid())
        self.assertFalse(output.is_symlink())
        self.assertEqual(output.stat().st_mode & 0o777, 0o644)
        self.assertEqual(json.loads(output.read_bytes()), record)
        self.assertEqual(self.manifest.read_bytes(), before)
        self.assertEqual(sorted(self.state.iterdir()), [output])

    def test_links_and_untrusted_state_directory_rejected(self):
        link = self.root / "state-link"
        link.symlink_to(self.state, target_is_directory=True)
        with self.assertRaises(OSError):
            write_result(self.check(), link, trusted_uid=os.getuid())
        self.state.chmod(0o777)
        with self.assertRaises(ValueError):
            write_result(self.check(), self.state, trusted_uid=os.getuid())
