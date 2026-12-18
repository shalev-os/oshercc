#!/usr/bin/env python3
"""Privileged registrar for short-lived evidence from the authenticated terminal origin."""
import argparse
import hashlib
import json
import os
import re
import stat
import tempfile
import time
from pathlib import Path
from urllib.request import HTTPRedirectHandler, Request, build_opener

FILES = ("index.html", "terminal.css", "terminal.mjs", "connection.mjs")
SOURCE = "https://raw.githubusercontent.com/shalev-os/osher-terminal/"
PUBLIC_DIRECTORY = Path("/opt/osher-web-terminal/public")
REGISTRY = Path("/var/lib/osher-terminal-release")
MAX_ASSET = 2 * 1024 * 1024

class DenyRedirect(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None

def read_digest_list(stream):
    values = {}
    for line in stream:
        fields = re.fullmatch(r"([a-f0-9]{64})  ([A-Za-z.]+)", line.rstrip("\n"))
        if not fields or fields[2] not in FILES or fields[2] in values:
            raise ValueError("Invalid served asset digest list")
        values[fields[2]] = fields[1]
    if set(values) != set(FILES):
        raise ValueError("All four exact served assets are required")
    return values

def immutable_digest(revision, name):
    if not re.fullmatch(r"[a-f0-9]{40}", revision) or name not in FILES:
        raise ValueError("Unsupported asset or revision")
    opener = build_opener(DenyRedirect)
    url = SOURCE + revision + "/public/" + name
    with opener.open(Request(url, headers={"User-Agent":"OsherReleaseVerification"}), timeout=10) as response:
        if response.status != 200:
            raise ValueError("Unable to obtain the immutable asset")
        data = response.read(MAX_ASSET + 1)
        if not 0 < len(data) <= MAX_ASSET:
            raise ValueError("Immutable asset exceeds limits")
        return hashlib.sha256(data).hexdigest()

def read_local_digests(public=PUBLIC_DIRECTORY):
    folder = os.open(public, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        found = {}
        for name in FILES:
            fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=folder)
            with os.fdopen(fd,"rb") as f:
                st = os.fstat(f.fileno())
                if not stat.S_ISREG(st.st_mode) or not 0 < st.st_size <= MAX_ASSET:
                    raise ValueError("Unavailable or invalid production asset")
                data = f.read(MAX_ASSET + 1)
                if len(data) != st.st_size:
                    raise ValueError("Production asset changed while checking")
                found[name] = hashlib.sha256(data).hexdigest()
        return found
    finally:
        os.close(folder)

def verify(revision, observed_at, served, now, *, get=immutable_digest, local=read_local_digests):
    if not isinstance(revision,str) or not re.fullmatch(r"[a-f0-9]{40}",revision):
        raise ValueError("Full approved Git revision required")
    if type(observed_at) is not int or not now - 300 <= observed_at <= now:
        raise ValueError("A fresh authenticated origin observation is required")
    if set(served) != set(FILES) or any(not re.fullmatch(r"[a-f0-9]{64}", h) for h in served.values()):
        raise ValueError("Incomplete served hashes")
    expected = {file:get(revision,file) for file in FILES}
    if served != expected or local() != expected:
        raise ValueError("Served, installed and immutable assets must all match")
    return {"schema":1,"source":"verified-origin","release":revision,
            "observed_at":observed_at*1000,"assets":expected}

def write_evidence(data, directory=REGISTRY, name_to_write="evidence.json"):
    if name_to_write not in ("evidence.json","availability.json"):
        raise ValueError("Unexpected registry record name")
    directory.mkdir(mode=0o755, exist_ok=True)
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        st = os.fstat(fd)
        if st.st_uid != 0 or st.st_mode & 0o022:
            raise ValueError("Registry must be root-owned and not writable by anyone else")
        with tempfile.NamedTemporaryFile(dir=directory, mode="w", delete=False) as temp:
            name = Path(temp.name).name
            try:
                json.dump(data,temp,separators=(",",":"))
                temp.flush()
                os.fchmod(temp.fileno(),0o644)
                os.fsync(temp.fileno())
                os.replace(name,name_to_write,src_dir_fd=fd,dst_dir_fd=fd)
                os.fsync(fd)
            finally:
                try:
                    os.unlink(name, dir_fd=fd)
                except FileNotFoundError:
                    pass
    finally:
        os.close(fd)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release",required=True)
    parser.add_argument("--observed-at",type=int,required=True,help="Unix seconds when the protected HTTPS files were fetched")
    parser.add_argument("--served-digests",type=Path,required=True)
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.exit(1,"An authorized local administrator must register the release.\n")
    try:
        fd = os.open(args.served_digests,os.O_RDONLY|os.O_NONBLOCK|os.O_CLOEXEC|os.O_NOFOLLOW)
        with os.fdopen(fd,encoding="ascii") as f:
            st = os.fstat(f.fileno())
            if not stat.S_ISREG(st.st_mode) or not 0 < st.st_size <= 1024:
                raise ValueError("Unexpected digest file")
            served = read_digest_list(f)
        data = verify(args.release,args.observed_at,served,int(time.time()))
        if int(time.time())*1000-data["observed_at"] > 300_000:
            raise ValueError("Origin observation expired before registration")
        write_evidence(data)
    except (OSError, ValueError, TypeError):
        parser.exit(1,"Terminal evidence not registered: verify clock, approved SHA and all served/installed asset hashes.\n")
    print("Verified terminal release registered: " + data["release"])

if __name__ == "__main__":
    main()
