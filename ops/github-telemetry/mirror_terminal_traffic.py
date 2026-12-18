#!/usr/bin/env python3
"""Opt-in same-host copy of strictly aggregate Terminal gateway telemetry."""
import json
import os
import pwd
import stat
import sys
import tempfile
import time

from osher_terminal_traffic import GATEWAY_DIR, GATEWAY_NAME, MIRROR_DIR, MIRROR_NAME, read_record, validate_record


def main():
    if os.geteuid() != 0 or len(sys.argv) != 2:
        raise SystemExit("Requires the explicitly approved gateway service account as its only argument.")
    uid = pwd.getpwnam(sys.argv[1]).pw_uid
    if uid == 0:
        raise SystemExit("Select the non-root Terminal gateway service account.")
    mirror = MIRROR_DIR.lstat()
    if not stat.S_ISDIR(mirror.st_mode) or mirror.st_uid != 0 or mirror.st_mode & 0o022:
        raise SystemExit("Evidence registry has unsafe ownership or permissions.")
    # Invalid/missing source is not copied or refreshed. The previous sample ages out.
    record = validate_record(read_record(GATEWAY_DIR, GATEWAY_NAME, uid), int(time.time() * 1000))
    if record is None:
        raise SystemExit("No validated aggregate was copied.")
    with tempfile.NamedTemporaryFile(mode="w", dir=MIRROR_DIR, delete=False) as target:
        try:
            json.dump(record, target, separators=(",", ":"))
            target.flush()
            os.fchmod(target.fileno(), 0o644)
            os.replace(target.name, MIRROR_DIR / MIRROR_NAME)
        finally:
            if os.path.exists(target.name):
                os.unlink(target.name)


if __name__ == "__main__":
    main()
