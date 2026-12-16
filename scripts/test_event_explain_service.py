from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from event_explain_service import (CATEGORIES, ECONOMY_MODEL, LEVELS, MAX_PROVIDER_REQUEST_BYTES, MODEL, TYPES,
                                   clean, encode, Pilot, request_body, parse_model_response)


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
            # Simulate a successful first request made by the previous release.
            day = "2030-01-01"
            digest = sha256(encode(clean({"status": 503}))).hexdigest()
            (Path(path) / f"{day}.attempt").write_text(digest)
            (Path(path) / f"{day}.json").write_text(json.dumps({"key": digest, "explanation": result}))
            for status in (503, *range(200, 219)):
                fresh = Pilot(path, "placeholder", fake)
                self.assertEqual(fresh.explain({"status": status}, day), (200, {"explanation": result}))
            self.assertEqual(fresh.explain({"status": 219}, day)[0], 429)
            self.assertEqual(fresh.explain({"status": 202}, day)[0], 200)
            self.assertEqual([call[2] for call in calls], [MODEL] * 9 + [ECONOMY_MODEL] * 10)
            self.assertEqual(fresh.explain({"status": 201}, "2030-01-02")[0], 200)
            self.assertEqual(len(calls), 20)
            self.assertEqual(calls[-1][2], MODEL)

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
            self.assertEqual(service.explain({"status": 200}, "2030-01-01")[0], 503)
            self.assertTrue((Path(path) / "2030-01-01.2.attempt").exists())

    def test_largest_allowed_facts_fit_tightened_request_budget(self):
        longest = lambda values: max(values, key=len)
        facts = clean(dict(category=longest(CATEGORIES), type=longest(TYPES), level=longest(LEVELS),
                           status=599, ms=120000, nearbyErrors=999, nearbyServerErrors=999, stale=False))
        self.assertLessEqual(len(request_body(facts)), MAX_PROVIDER_REQUEST_BYTES)
        self.assertEqual(json.loads(request_body(facts, ECONOMY_MODEL))["model"], ECONOMY_MODEL)
        self.assertEqual(json.loads(request_body(facts, ECONOMY_MODEL))["max_output_tokens"], 800)
        with self.assertRaises(ValueError):
            request_body(facts, "arbitrary-model")
        with self.assertRaises(ValueError):
            request_body({"invalid": "x" * MAX_PROVIDER_REQUEST_BYTES})

    def test_review_maintains_shared_budget_and_privacy(self):
        calls = []
        def fake(facts, key, model):
            calls.append((facts, model))
            return {"order": [1, 0], "rationale": "A measured error comes first."}
        one = {"mode": "review", "candidates": [{"status": 200, "path": "/private"}, {"status": 503}]}
        two = {"mode": "review", "candidates": [{"status": 404}]}
        with TemporaryDirectory() as path:
            day = "2030-02-03"
            service = Pilot(path, "placeholder", fake)
            self.assertEqual(service.explain(one, day)[0], 200)
            fresh = Pilot(path, "placeholder", fake)
            self.assertEqual(fresh.explain(one, day)[1]["review"]["order"], [1, 0])
            self.assertEqual(fresh.explain(two, day)[0], 429)
            self.assertEqual(len(calls), 1)
            self.assertEqual(calls[0][1], ECONOMY_MODEL)
            self.assertNotIn(b"/private", request_body(calls[0][0], ECONOMY_MODEL))
            self.assertLessEqual(len(request_body({"mode": "review", "candidates": calls[0][0]["candidates"] * 1 + [calls[0][0]["candidates"][0]]}, ECONOMY_MODEL)), MAX_PROVIDER_REQUEST_BYTES)
            self.assertTrue((Path(path) / f"{day}.attempt").exists())
            self.assertTrue((Path(path) / f"{day}.review").exists())
            with self.assertRaises(ValueError):
                service.explain({"mode": "review", "candidates": [{}, {}, {}, {}]}, day)

    def test_review_response_rejects_duplicate_or_out_of_range_indices(self):
        def provider(order):
            return {"status": "completed", "output": [{"type": "message", "content":
                    [{"type": "output_text", "text": json.dumps({"order": order, "rationale": "Evidence."})}]}]}
        self.assertEqual(parse_model_response(provider([1, 0]), 2)["order"], [1, 0])
        for order in ([1, 1], [2, 0], [True, 0], [0]):
            with self.assertRaises(ValueError):
                parse_model_response(provider(order), 2)

    def test_rejects_incomplete_model_output(self):
        with self.assertRaises(ValueError):
            parse_model_response({"status": "incomplete", "output": []})


if __name__ == "__main__":
    unittest.main()
