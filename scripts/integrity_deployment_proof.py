"""Fail-closed reconciliation of trusted scan changes and validated deployment receipts.

The collector sees only a count, a release ID and a UTC scan timestamp. Paths
and hashes are read from local, administrator-owned evidence and never exported.
This helper never changes a file or an integrity baseline.
"""
import json
import os
import re
import stat
from pathlib import PurePosixPath

SITES = ("/var/www/osher.cc/", "/var/www/mazonhaosher.co.il/", "/var/www/deploy.osher.cc/")
SHA = re.compile(r"[0-9a-f]{64}")
COMMIT = re.compile(r"[0-9a-f]{40}")
MAX_CHANGES = 1000
MAX_EVIDENCE_BYTES = 512 * 1024
EVIDENCE_DIRECTORY = "/var/lib/osher-integrity-evidence"
SAFE_COVERAGE = "regular-file-sha256-mode-uid-gid-v1"


def _hash(value):
    return type(value) is str and SHA.fullmatch(value) is not None


def _file_state(value):
    if type(value) is not dict or set(value) != {"sha256", "mode", "uid", "gid"}:
        return False
    return (_hash(value["sha256"]) and type(value["mode"]) is int and 0 <= value["mode"] <= 0o7777
            and all(type(value[k]) is int and 0 <= value[k] <= 4294967294 for k in ("uid", "gid")))


def _changes(items):
    if type(items) is not list or not 0 < len(items) <= MAX_CHANGES:
        return None
    result = {}
    for row in items:
        if type(row) is not dict or set(row) != {"path", "before", "after"}:
            return None
        p, before, after = row["path"], row["before"], row["after"]
        if (type(p) is not str or len(p) > 512 or str(PurePosixPath(p)) != p
            or not any(p.startswith(root) and len(p) > len(root) for root in SITES)
            or any(part in ("..", ".") for part in p.split("/")) or p in result
            or any(ord(c) < 32 or ord(c) == 127 for c in p)
            or (before is not None and not _file_state(before))
            or (after is not None and not _file_state(after)) or before == after):
            return None
        result[p] = before, after
    return result


def reconcile(scan, receipt):
    if type(scan) is not dict or type(receipt) is not dict:
        return None
    required = ("scanTimestampMicros", "scanStartedMicros", "baselineTimestampMicros")
    audit_time, started, baseline = (scan.get(k) for k in required)
    published = receipt.get("publishedMicros")
    if (any(type(t) is not int or not 0 < t < 10 ** 16 for t in (audit_time, started, baseline, published))
        or not baseline <= published < started <= audit_time
        or scan.get("complete") is not True or receipt.get("validated") is not True
        or scan.get("coverage") != SAFE_COVERAGE or receipt.get("coverage") != SAFE_COVERAGE
        or receipt.get("healthCheck") != "passed" or receipt.get("source") != "validated-deployment"):
        return None
    commit = receipt.get("commit")
    if type(commit) is not str or not COMMIT.fullmatch(commit) or scan.get("servingCommit") != commit:
        return None
    observed, expected = _changes(scan.get("changes")), _changes(receipt.get("changes"))
    if observed is None or expected is None or observed != expected:
        return None
    # This source attests the validated release, not the identity of whoever requested it.
    return {"scanTimestampMicros": audit_time, "status": "verified", "commit": commit,
            "verifiedFiles": len(observed), "source": "validated-deployment", "actor": "unknown"}


def _read_root_json(directory, name):
    try:
        with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory), "rb") as f:
            info = os.fstat(f.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022
                or info.st_size > MAX_EVIDENCE_BYTES):
                return None
            content = f.read(MAX_EVIDENCE_BYTES + 1)
            if len(content) > MAX_EVIDENCE_BYTES:
                return None
            return json.loads(content)
    except (OSError, ValueError):
        return None


def load_proof():
    try:
        fd = os.open(EVIDENCE_DIRECTORY, os.O_RDONLY | os.O_NOFOLLOW | os.O_DIRECTORY)
    except OSError:
        return None
    try:
        info = os.fstat(fd)
        if info.st_uid != 0 or info.st_mode & 0o022:
            return None
        return reconcile(_read_root_json(fd, "latest-complete-scan.json"),
                         _read_root_json(fd, "latest-validated-release.json"))
    finally:
        os.close(fd)
