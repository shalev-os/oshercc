import hashlib
import io
import unittest
from unittest.mock import patch

import register_terminal_release as registrar

REVISION = "c"*40
EXPECTED = {file:hashlib.sha256(file.encode()).hexdigest() for file in registrar.FILES}

class RegistrarTest(unittest.TestCase):
    def test_authentic_fixture_requires_all_three_byte_sources(self):
        def pinned(revision,file):
            self.assertEqual(revision,REVISION)
            return EXPECTED[file]
        proof = registrar.verify(REVISION,990,EXPECTED,1000,get=pinned,local=lambda:EXPECTED.copy())
        self.assertEqual(proof["source"],"verified-origin")
        self.assertEqual(proof["release"],REVISION)
        self.assertEqual(proof["observed_at"],990000)
        with self.assertRaises(ValueError):
            registrar.verify(REVISION,990,{**EXPECTED, "index.html":"0"*64},1000,get=pinned,local=lambda:EXPECTED)
        with self.assertRaises(ValueError):
            registrar.verify(REVISION,990,EXPECTED,1000,get=pinned,local=lambda:{**EXPECTED,"terminal.mjs":"0"*64})
        with self.assertRaises(ValueError):
            registrar.verify(REVISION,699,EXPECTED,1000,get=pinned,local=lambda:EXPECTED)
        with self.assertRaises(ValueError):
            registrar.verify(REVISION,1001,EXPECTED,1000,get=pinned,local=lambda:EXPECTED)
        with self.assertRaises(ValueError):
            registrar.verify("main",990,EXPECTED,1000,get=pinned,local=lambda:EXPECTED)

    def test_manifest_never_allows_extra_duplicate_or_path_assets(self):
        manifest = "\n".join(f"{digest}  {file}" for file,digest in EXPECTED.items())
        self.assertEqual(registrar.read_digest_list(io.StringIO(manifest)),EXPECTED)
        with self.assertRaises(ValueError):
            registrar.read_digest_list(io.StringIO(manifest+"\n"+"a"*64+"  terminal.css"))
        with self.assertRaises(ValueError):
            registrar.read_digest_list(io.StringIO(manifest+"\n"+"a"*64+"  ../../private"))
        with self.assertRaises(ValueError):
            registrar.read_digest_list(io.StringIO(manifest.splitlines()[0]))

    def test_fixed_immutable_origin_has_no_credentials_or_selected_url(self):
        response = io.BytesIO(b"index.html")
        response.status = 200
        with patch("register_terminal_release.build_opener") as builder:
            builder.return_value.open.return_value=response
            self.assertEqual(registrar.immutable_digest(REVISION,"index.html"),EXPECTED["index.html"])
            req = builder.return_value.open.call_args.args[0]
            self.assertEqual(req.full_url,registrar.SOURCE+REVISION+"/public/index.html")
            self.assertNotIn("Authorization",dict(req.header_items()))
        with self.assertRaises(ValueError):
            registrar.immutable_digest("../../private","index.html")
        with self.assertRaises(ValueError):
            registrar.immutable_digest(REVISION,"../private")
