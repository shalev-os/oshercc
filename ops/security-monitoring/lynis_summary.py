"""Report only three aggregate counters; never export raw findings or paths."""
import os
import re
import stat
from datetime import datetime, timezone

REPORT = "/var/lib/osher-lynis/report.dat"
MAX_BYTES = 1024 * 1024


def scan_event(path=REPORT):
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as report:
            info = os.fstat(report.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077 or info.st_size > MAX_BYTES:
                return None
            raw = report.read(MAX_BYTES + 1)
            if len(raw) > MAX_BYTES:
                return None
        stamp = datetime.fromtimestamp(info.st_mtime, timezone.utc)
    except (OSError, ValueError, OverflowError):
        return None
    lines = raw.decode("utf-8", errors="replace").splitlines()
    scores = [line for line in lines if line.startswith("hardening_index=")]
    if len(scores) != 1:
        return None
    match = re.fullmatch(r"hardening_index=([0-9]{1,3})", scores[0])
    if not match or int(match[1]) > 100:
        return None
    warnings = sum(line.startswith("warning[]=") for line in lines)
    suggestions = sum(line.startswith("suggestion[]=") for line in lines)
    return {
        "time": stamp.isoformat(), "site": "server", "component": "Lynis",
        "level": "warning" if warnings else "success", "message": "Local hardening audit completed",
        "details": {"warningCount": warnings, "suggestionCount": suggestions, "hardeningIndex": int(match[1])},
    }
