from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from event_explain_service import clean, Pilot, request_body, parse_model_response


class EventExplanationTests(unittest.TestCase):
    def test_excludes_private_fields_and_arbitrary_text(self):
        facts = clean({"category": "http", "type": "http-response", "level": "error",
                       "status": 503, "ms": 120, "nearbyErrors": "SECRET",
                       "message": "SECRET", "path": "/private", "clientIp": "192.0.2.42"})
        body = request_body(facts)
        self.assertEqual(facts["status"], 503)
        self.assertEqual(facts["nearbyErrors"], 0)
        for value in (b"SECRET", b"/private", b"192.0.2.42", b"clientIp", b'"tools"'):
            self.assertNotIn(value, body)

    def test_cache_and_persistent_day_limit(self):
        result = dict(summary="What", impact="Unknown", checks="Compare", uncertainty="Limited")
        calls = []
        with TemporaryDirectory() as path:
            def fake(*args):
                calls.append(args)
                return result
            pilot = Pilot(path, "placeholder", fake)
            self.assertEqual(pilot.explain({"status": 503}, "2030-01-01"), (200, {"explanation": result}))
            fresh = Pilot(path, "placeholder", fake)
            self.assertEqual(fresh.explain({"status": 503}, "2030-01-01")[0], 200)
            self.assertEqual(fresh.explain({"status": 500}, "2030-01-01")[0], 429)
            self.assertEqual(len(calls), 1)

    def test_failed_request_spends_reservation(self):
        with TemporaryDirectory() as path:
            def fail(*_):
                raise RuntimeError("secret")
            service = Pilot(path, "placeholder", fail)
            status, result = service.explain({}, "2030-01-01")
            self.assertEqual(status, 503)
            self.assertNotIn("secret", str(result))
            self.assertEqual(service.explain({}, "2030-01-01")[0], 429)
            self.assertTrue((Path(path) / "2030-01-01.attempt").exists())

    def test_rejects_incomplete_model_output(self):
        with self.assertRaises(ValueError):
            parse_model_response({"status": "incomplete", "output": []})


if __name__ == "__main__":
    unittest.main()
