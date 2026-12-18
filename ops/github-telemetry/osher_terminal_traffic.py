"""Strict reader for the authenticated gateway's aggregate-only traffic format."""
import json
import os
import stat
from pathlib import Path

SOURCE = "authenticated-terminal-gateway"
INTERVAL = 300_000
LIMIT = 288
FRESH = 180_000
FILE_CAP = 196_608
GATEWAY_DIR = Path("/var/lib/osher-terminal-traffic")
MIRROR_DIR = Path("/var/lib/osher-terminal-release/traffic")
GATEWAY_NAME, MIRROR_NAME = "traffic.json", "traffic-v1.json"
COUNTERS = (
    "page_loads", "http_2xx", "http_3xx", "http_4xx", "http_5xx", "http_aborted",
    "ws_attempts", "ws_accepted", "ws_rejected", "ws_completed", "ws_errors",
    "ws_client_bytes", "ws_terminal_bytes",
)
HISTOGRAMS = {
    "http_latency": (10, 50, 100, 250, 500, 1000, None),
    "ws_duration": (1000, 10_000, 60_000, 300_000, 900_000, 3_600_000, None),
}


def read_record(directory, name, uid, *, file_mode, dir_mode=None):
    """Never traverse a symlink or follow a record outside its pinned directory."""
    dirfd, fd = None, None
    try:
        dirfd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
        root = os.fstat(dirfd)
        if (root.st_uid != uid or root.st_mode & 0o022
            or dir_mode is not None and stat.S_IMODE(root.st_mode) != dir_mode):
            return None
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=dirfd)
        record = os.fstat(fd)
        if (record.st_uid != uid or record.st_nlink != 1 or stat.S_IMODE(record.st_mode) != file_mode
            or not stat.S_ISREG(record.st_mode) or not 0 < record.st_size <= FILE_CAP):
            return None
        with os.fdopen(fd, "rb", closefd=False) as stream:
            raw = stream.read(FILE_CAP + 1)
        return json.loads(raw) if len(raw) <= FILE_CAP else None
    except (OSError, ValueError, TypeError, RecursionError):
        return None
    finally:
        if fd is not None:
            os.close(fd)
        if dirfd is not None:
            os.close(dirfd)


def count(value, maximum=10**12):
    return type(value) is int and 0 <= value <= maximum


def validate_record(record, now_ms):
    if not isinstance(record, dict) or set(record) != {
        "schema", "source", "interval_ms", "generated_at", "started_at", "active_ws", "buckets"
    }:
        return None
    end, started = record["generated_at"], record["started_at"]
    if (type(record["schema"]) is not int or record["schema"] != 1
        or record["source"] != SOURCE or record["interval_ms"] != INTERVAL
        or not count(end, now_ms) or not count(started, end) or started == 0
        or not count(record["active_ws"], 2) or not isinstance(record["buckets"], list)
        or len(record["buckets"]) > LIMIT):
        return None
    newest = end // INTERVAL * INTERVAL
    cut = newest - (LIMIT - 1) * INTERVAL
    seen = set()
    for item in record["buckets"]:
        if not isinstance(item, dict) or set(item) != {"start_ms", *COUNTERS, *HISTOGRAMS}:
            return None
        stamp = item["start_ms"]
        if not count(stamp, newest) or stamp < cut or stamp % INTERVAL or stamp in seen:
            return None
        seen.add(stamp)
        for field in COUNTERS:
            if not count(item[field]):
                return None
        for field in HISTOGRAMS:
            data = item[field]
            if not isinstance(data, list) or len(data) != 7 or not all(count(n) for n in data):
                return None
        responses = sum(item[field] for field in ("http_2xx", "http_3xx", "http_4xx", "http_5xx"))
        if sum(item["http_latency"]) > responses or item["page_loads"] > responses:
            return None
    return record


def percentile(hist, bounds):
    total = sum(hist)
    if total == 0:
        return None
    target = (total * 95 + 99) // 100
    cumulative = 0
    for i, n in enumerate(hist):
        cumulative += n
        if cumulative >= target:
            return {"samples": total, "upper_ms": bounds[i], "above_ms": bounds[i-1] if i else None}
    return None


def summarize(record, now_ms):
    record = validate_record(record, now_ms)
    if record is None:
        return None
    end, started = record["generated_at"], record["started_at"]
    if now_ms - end > FRESH:
        return {"state": "stale", "generated_at": end}
    start = end // INTERVAL * INTERVAL - (LIMIT - 1) * INTERVAL
    buckets = record["buckets"]
    sum_field = lambda field: sum(row[field] for row in buckets)
    result = {field: sum_field(field) for field in COUNTERS}
    for field, bounds in HISTOGRAMS.items():
        histogram = [sum(row[field][i] for row in buckets) for i in range(len(bounds))]
        result[field + "_p95"] = percentile(histogram, bounds)
    return {"state": "measured", "source": SOURCE, "generated_at": end,
            "window_start": start, "process_started": started,
            "partial": started > start, "active_ws": record["active_ws"], "totals": result}


def read_terminal_traffic(now, registry=MIRROR_DIR):
    return summarize(read_record(registry, MIRROR_NAME, 0, file_mode=0o640), now * 1000 + 999)
