#!/usr/bin/env python3
"""Check the approved Terminal package on disk without authenticating or deploying."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import time

FILES = ("index.html", "terminal.css", "terminal.mjs", "connection.mjs")
PUBLIC = Path("/opt/osher-web-terminal/public")
MANIFEST = Path("/etc/osher-terminal-release.json")
GATEWAY_SOCKET = Path("/run/osher-web-terminal/gateway.sock")
RESULT_DIR = Path("/var/lib/osher-terminal-fallback")
UNITS = ("osher-web-terminal.service", "osher-terminal-pty.service")
D_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
F_FLAGS = os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW | os.O_CLOEXEC
MAX_ASSET = 2 * 1024 * 1024


def signature(st):
    return st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns


def fixed_read(dir_fd, name, limit, owner=None):
    fd = os.open(name, F_FLAGS, dir_fd=dir_fd)
    with os.fdopen(fd, "rb") as stream:
        before = os.fstat(fd)
        if not stat.S_ISREG(before.st_mode) or not 0 < before.st_size <= limit:
            raise ValueError("Not a bounded regular file")
        if owner is not None and (before.st_uid != owner or before.st_mode & 0o022):
            raise ValueError("Untrusted file owner or mode")
        data = stream.read(limit + 1)
        if len(data) != before.st_size or signature(before) != signature(os.fstat(fd)):
            raise ValueError("File changed before verification")
        still_named = os.stat(name, dir_fd=dir_fd, follow_symlinks=False)
        if signature(still_named) != signature(before):
            raise ValueError("File was replaced during verification")
        return data, signature(before)


def read_manifest(path, owner):
    fd = os.open(path.parent, D_FLAGS)
    try:
        parent = os.fstat(fd)
        if parent.st_uid != owner or parent.st_mode & 0o022:
            raise ValueError("Untrusted manifest directory")
        data, snapshot = fixed_read(fd, path.name, 4096, owner)
    finally:
        os.close(fd)
    record = json.loads(data)
    if (type(record) is not dict or set(record) != {"schema", "release", "assets"}
            or type(record["schema"]) is not int or record["schema"] != 1
            or type(record["release"]) is not str or not re.fullmatch(r"[0-9a-f]{40}", record["release"])):
        raise ValueError("Invalid approved package")
    assets = record["assets"]
    if (type(assets) is not dict or set(assets) != set(FILES)
            or any(type(value) is not str or not re.fullmatch(r"[0-9a-f]{64}", value) for value in assets.values())):
        raise ValueError("Invalid approved asset list")
    return record, snapshot


def scan(public):
    fd = os.open(public, D_FLAGS)
    try:
        values = {}
        states = {}
        for name in FILES:
            data, states[name] = fixed_read(fd, name, MAX_ASSET)
            values[name] = hashlib.sha256(data).hexdigest()
        for name, expected in states.items():
            if signature(os.stat(name, dir_fd=fd, follow_symlinks=False)) != expected:
                raise ValueError("Partial package change observed")
        visible = os.stat(public, follow_symlinks=False)
        if (visible.st_dev, visible.st_ino) != (os.fstat(fd).st_dev, os.fstat(fd).st_ino):
            raise ValueError("Public directory replaced during verification")
        return values
    finally:
        os.close(fd)


def active(unit):
    return subprocess.run(("/usr/bin/systemctl", "--quiet", "is-active", unit),
                          stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL, timeout=3, check=False).returncode == 0


def verify_installed(manifest=MANIFEST, public=PUBLIC, socket_path=GATEWAY_SOCKET,
                     *, units_active=active, trusted_uid=0, clock=time.time):
    """Observation only; no writes, network activity or authentication."""
    result, release = "unverified", None
    try:
        expected, snapshot = read_manifest(manifest, trusted_uid)
        local = scan(public)
        if snapshot != signature(os.stat(manifest, follow_symlinks=False)):
            raise ValueError("Approved package changed during verification")
        release = expected["release"]
        if local != expected["assets"]:
            result = "drift"
        elif all(units_active(unit) for unit in UNITS) and stat.S_ISSOCK(socket_path.lstat().st_mode):
            result = "matched"
    except (OSError, ValueError, subprocess.TimeoutExpired):
        pass
    return {"schema": 1, "source": "verified-installed-origin",
            "checked_at": int(clock() * 1000), "result": result, "release": release}


def write_result(data, directory=RESULT_DIR, *, trusted_uid=0):
    fd = os.open(directory, D_FLAGS)
    try:
        st = os.fstat(fd)
        if st.st_uid != trusted_uid or st.st_mode & 0o022:
            raise ValueError("Untrusted fallback state directory")
        name = None
        try:
            with tempfile.NamedTemporaryFile(dir=directory, mode="wb", delete=False) as temp:
                name = Path(temp.name).name
                temp.write(json.dumps(data, separators=(",", ":")).encode("ascii") + b"\n")
                temp.flush()
                os.fchmod(temp.fileno(), 0o644)
                os.fsync(temp.fileno())
            os.replace(name, "fallback.json", src_dir_fd=fd, dst_dir_fd=fd)
            os.fsync(fd)
        finally:
            if name is not None:
                try:
                    os.unlink(name, dir_fd=fd)
                except FileNotFoundError:
                    pass
    finally:
        os.close(fd)


if __name__ == "__main__":
    state = verify_installed()
    write_result(state)
    print("Terminal installed-origin check:", state["result"])
