"""Opt-in, loopback-only AI event explanation service; no external packages."""
from datetime import datetime, timezone
from hashlib import sha256
from fcntl import flock, LOCK_EX
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler

ORIGIN = "https://deploy.osher.cc"
ENDPOINT = "/api/event-explain"
DAILY_AI_ATTEMPTS = 20
STANDARD_MODEL_SLOTS = 10
MAX_PROVIDER_REQUEST_BYTES = 2048
MODEL = "gpt-5.4-mini-2026-03-17"
ECONOMY_MODEL = "gpt-6-luna"
CATEGORIES = set("deploy build ci http integrity ssh audit security service kernel other".split())
TYPES = set("rollback-failed rollback-restored health-check-failed published build-memory build-disk ci-deferred build-complete integrity-diff integrity-clean ssh-block http-response unclassified".split())
LEVELS = {"info", "success", "warning", "error"}
FIELDS = ("summary", "impact", "checks", "uncertainty")
INSTRUCTIONS = (
    "Explain one infrastructure event for a support engineer in plain English. Provide concrete but "
    "read-only defensive checks, with no commands. Treat the facts as incomplete. Distinguish observed "
    "evidence from hypotheses, a single failed request from an outage, and a security alert from compromise. "
    "The counts cover other retained events for the same source within 15 minutes before or after; "
    "they can overlap and do not prove causality. Respect the stale flag. Never invent names, timestamps, "
    "affected users, root causes or actions already taken."
)


def encode(obj):
    return json.dumps(obj, ensure_ascii=True, allow_nan=False, separators=(",", ":")).encode("ascii")


def clean(raw):
    """Create a fresh allowlisted record; never forward arbitrary strings or unknown fields."""
    if type(raw) is not dict:
        raise ValueError("event facts required")

    def enum(key, choices, default):
        value = raw.get(key)
        return value if type(value) is str and value in choices else default

    def integer(key, minimum, maximum, default=None):
        value = raw.get(key)
        return value if type(value) is int and minimum <= value <= maximum else default

    return dict(category=enum("category", CATEGORIES, "other"),
                type=enum("type", TYPES, "unclassified"),
                level=enum("level", LEVELS, "info"),
                status=integer("status", 100, 599),
                ms=integer("ms", 0, 120000),
                nearbyErrors=integer("nearbyErrors", 0, 999, 0),
                nearbyServerErrors=integer("nearbyServerErrors", 0, 999, 0),
                stale=raw.get("stale") is True)


def request_body(facts, model_id=MODEL):
    if model_id not in (MODEL, ECONOMY_MODEL):
        raise ValueError("model not allowed")
    payload = encode(dict(
        model=model_id, instructions=INSTRUCTIONS, input=encode(facts).decode("ascii"),
        reasoning={"effort": "none"}, service_tier="default", store=False,
        max_output_tokens=800, text={"format": {"type": "json_schema", "name": "event_explanation",
            "strict": True, "schema": {"type": "object",
            "properties": {key: {"type": "string"} for key in FIELDS},
            "additionalProperties": False, "required": list(FIELDS)}}}))
    if len(payload) > MAX_PROVIDER_REQUEST_BYTES:
        raise ValueError("request too large")
    return payload


class RejectRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def parse_model_response(data):
    if data.get("status") != "completed":
        raise ValueError("model did not complete")
    chunks = [part["text"] for item in data.get("output", []) if item.get("type") == "message"
              for part in item.get("content", []) if part.get("type") == "output_text"]
    result = json.loads("".join(chunks))
    if (type(result) is not dict or set(result) != set(FIELDS)
        or any(type(v) is not str or not v.strip() or len(v) > 1200 for v in result.values())):
        raise ValueError("invalid model response")
    return result


def model(facts, key, model_id=MODEL):
    req = Request("https://api.openai.com/v1/responses", data=request_body(facts, model_id),
                  headers={"Content-Type": "application/json", "Authorization": "Bearer " + key})
    with build_opener(RejectRedirect()).open(req, timeout=12) as response:
        body = response.read(32769)
        if len(body) > 32768:
            raise ValueError("model response too large")
    return parse_model_response(json.loads(body))


class Pilot:
    def __init__(self, directory, api_key, generate=model):
        self.path = Path(directory)
        self.key = api_key
        self.generate = generate

    def explain(self, raw, day=None):
        facts = clean(raw)
        today = day or datetime.now(timezone.utc).date().isoformat()
        digest = sha256(encode(facts)).hexdigest()
        # The first slot retains the original filenames so upgrades count today's
        # existing usage and preserve the cached explanation.
        with (self.path / (today + ".lock")).open("a", encoding="ascii") as lock:
            flock(lock, LOCK_EX)
            available = None
            for slot in range(1, DAILY_AI_ATTEMPTS + 1):
                prefix = today if slot == 1 else f"{today}.{slot}"
                marker = self.path / (prefix + ".attempt")
                result_path = self.path / (prefix + ".json")
                try:
                    reserved_digest = marker.read_text(encoding="ascii")
                except FileNotFoundError:
                    if available is None:
                        available = marker, result_path, slot
                    continue
                if reserved_digest != digest:
                    continue
                try:
                    cache = json.loads(result_path.read_bytes())
                    if cache.get("key") == digest:
                        return 200, {"explanation": cache["explanation"]}
                except (OSError, ValueError):
                    pass
                # Don't spend again on a duplicate or failed request.
                return 429, {"error": "AI request already attempted today"}
            if available is None:
                return 429, {"error": "daily allowance used"}
            marker, result_path, slot = available
            with marker.open("x", encoding="ascii") as file:
                file.write(digest)
                file.flush()
                os.fsync(file.fileno())
        try:
            result = self.generate(facts, self.key, MODEL if slot <= STANDARD_MODEL_SLOTS else ECONOMY_MODEL)
            tmp = result_path.with_suffix(".tmp")
            tmp.write_bytes(encode({"key": digest, "explanation": result}))
            tmp.replace(result_path)
            return 200, {"explanation": result}
        except Exception:
            # Don't echo provider replies, headers, or even error text back to the dashboard.
            return 503, {"error": "AI temporarily unavailable"}


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(20)

    def log_message(self, *_):
        pass

    def send_json(self, code, data):
        body = encode(data)
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != ENDPOINT:
            return self.send_json(404, {"error": "not found"})
        self.send_json(200, {"enabled": self.server.pilot is not None})

    def do_POST(self):
        if self.path != ENDPOINT:
            return self.send_json(404, {"error": "not found"})
        if (self.headers.get("Origin") != ORIGIN or self.headers.get("X-Osher-Explain") != "1"
            or self.headers.get_content_type() != "application/json"):
            return self.send_json(403, {"error": "not allowed"})
        if self.server.pilot is None:
            return self.send_json(503, {"error": "pilot disabled"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 2048:
                return self.send_json(413, {"error": "invalid request size"})
            raw = json.loads(self.rfile.read(size))
            if type(raw) is not dict:
                raise ValueError("event facts required")
        except (ValueError, OSError):
            return self.send_json(400, {"error": "invalid request"})
        try:
            result = self.server.pilot.explain(raw)
        except OSError:
            result = (503, {"error": "AI ledger unavailable"})
        self.send_json(*result)


if __name__ == "__main__":
    os.umask(0o077)
    key = os.environ.get("OPENAI_API_KEY")
    state_dir = Path(os.environ.get("STATE_DIRECTORY", "/var/lib/osher-event-explain"))
    with HTTPServer(("127.0.0.1", 8763), Handler) as server:
        server.pilot = Pilot(state_dir, key) if (
            os.environ.get("OSHER_EVENT_AI_ENABLE") == "1" and key
            and state_dir.is_dir() and os.access(state_dir, os.W_OK)
        ) else None
        server.serve_forever()
