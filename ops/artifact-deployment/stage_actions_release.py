#!/usr/bin/env python3
"""Fetch a validated Actions artifact into the existing systemd publisher's staging area."""
import hashlib
import json
import os
import re
import shutil
import stat
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

API = "https://api.github.com"
LIMIT = 100 * 1024 * 1024
MAX_FILE = 50 * 1024 * 1024
MAX_ITEMS = 20000
SHA = re.compile(r"[a-f0-9]{40}")
DIGEST = re.compile(r"sha256:([a-f0-9]{64})")
TARGETS = {
    "osher.cc": ("shalev-os/oshercc", "site"),
    "deploy.osher.cc": ("shalev-os/oshercc", "console"),
    "mazonhaosher.co.il": ("shalev-os/mazonhaosher", "site"),
}

class ReleaseError(Exception):
    pass

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

OPENER = urllib.request.build_opener(NoRedirect())

def log(phase):
    print(f"osher artifact phase: {phase}", flush=True)

def api(path, token=None):
    if not re.fullmatch(r"/repos/[A-Za-z0-9_./?=&-]+", path):
        raise ReleaseError("Invalid GitHub API path")
    req = urllib.request.Request(API + path, headers={
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "osher-artifact-stager",
    })
    if token is not None:
        req.add_unredirected_header("Authorization", f"Bearer {token}")
    return OPENER.open(req, timeout=12)

def object_at(path, token=None):
    with api(path, token) as res:
        body = res.read(4 * 1024 * 1024 + 1)
    if len(body) > 4 * 1024 * 1024:
        raise ReleaseError("GitHub metadata was too large")
    value = json.loads(body)
    if not isinstance(value, dict):
        raise ReleaseError("Unexpected GitHub metadata")
    return value

def main_sha(repo, token=None):
    value = object_at(f"/repos/{repo}/git/ref/heads/main", token)
    sha = (value.get("object") or {}).get("sha", "")
    if value.get("ref") != "refs/heads/main" or not SHA.fullmatch(sha):
        raise ReleaseError("No verified main revision")
    return sha

def pick_run(data, sha, repo, requested=None):
    for item in data.get("workflow_runs", []):
        if (item.get("head_sha") == sha and item.get("head_branch") == "main"
            and item.get("event") in ("push", "workflow_dispatch")
            and (item.get("head_repository") or {}).get("full_name") == repo
            and item.get("status") == "completed" and item.get("conclusion") == "success"
            and type(item.get("id")) is int and item["id"] > 0
            and (requested is None or item["id"] == requested)
            and type(item.get("run_attempt")) is int and item["run_attempt"] > 0):
            return item
    return None

def pick_artifact(data, name):
    rows = [item for item in data.get("artifacts", []) if item.get("name") == name and item.get("expired") is False]
    if len(rows) != 1:
        raise ReleaseError("Expected a single current artifact")
    item = rows[0]
    digest = DIGEST.fullmatch(item.get("digest") or "")
    size = item.get("size_in_bytes")
    if not digest or type(item.get("id")) is not int or item["id"] <= 0 or type(size) is not int or not 0 < size <= LIMIT + 65536:
        raise ReleaseError("Invalid artifact digest or size")
    return item["id"], digest.group(1), size

STORAGE_HOST = re.compile(r"productionresultssa[0-9a-z]{1,28}\.blob\.core\.windows\.net")

def check_storage_url(url):
    if not isinstance(url, str) or len(url) > 3072 or any(ord(c) < 33 for c in url):
        raise ReleaseError("Invalid artifact storage URL")
    parsed = urllib.parse.urlsplit(url)
    if (parsed.scheme != "https" or not STORAGE_HOST.fullmatch(parsed.hostname or "")
        or parsed.username or parsed.password or parsed.port not in (None, 443)
        or parsed.fragment or not parsed.path.startswith("/") or not parsed.query):
        raise ReleaseError("Unrecognized GitHub artifact storage")
    return url

def download(url, artifact, dest):
    _, digest, size = artifact
    url = check_storage_url(url)
    hasher = hashlib.sha256()
    total = 0
    # The signed storage URL is short-lived. Do not forward GitHub credentials.
    with OPENER.open(url, timeout=25) as src, dest.open("xb") as f:
        while buf := src.read(1024 * 1024):
            total += len(buf)
            if total > size:
                raise ReleaseError("Artifact exceeded expected size")
            hasher.update(buf)
            f.write(buf)
    if total != size or hasher.hexdigest() != digest:
        raise ReleaseError("Artifact checksum or file size did not match GitHub")

def unpack(outer, bundle, dist):
    def file_kind(info):
        kind = stat.S_IFMT(info.external_attr >> 16)
        if kind not in (0, stat.S_IFREG, stat.S_IFDIR):
            raise ReleaseError("Unexpected archive entry type")
        return kind
    with zipfile.ZipFile(outer) as z:
        entries = z.infolist()
        if len(entries) != 1 or entries[0].filename != bundle or not 0 < entries[0].file_size <= LIMIT or file_kind(entries[0]) == stat.S_IFDIR:
            raise ReleaseError("Unexpected Actions archive layout")
        inner = outer.parent / "bundle.zip"
        with z.open(entries[0]) as src, inner.open("xb") as out:
            shutil.copyfileobj(src, out, 1024 * 1024)
    with zipfile.ZipFile(inner) as z:
        entries = z.infolist()
        if not entries or len(entries) > MAX_ITEMS:
            raise ReleaseError("Unexpected static file count")
        total = 0
        seen = set()
        for info in entries:
            raw = info.filename.removesuffix("/") if info.is_dir() else info.filename
            parts = raw.split("/")
            if (not raw or raw in seen or any(x in ("", ".", "..") for x in parts)
                or "\\" in raw or ":" in raw or any(ord(c) < 32 for c in raw)
                or parts[-1].lower() == "web.config"):
                raise ReleaseError("Invalid static archive path")
            kind = file_kind(info)
            if (kind == stat.S_IFDIR) != info.is_dir() and kind != 0:
                raise ReleaseError("Invalid static archive entry type")
            seen.add(raw)
            total += info.file_size
            if total > LIMIT or info.file_size > MAX_FILE or info.is_dir() and info.file_size:
                raise ReleaseError("Static asset size limit exceeded")
            dest = dist.joinpath(*parts)
            if info.is_dir():
                dest.mkdir(parents=True, exist_ok=True, mode=0o755)
            else:
                dest.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
                with z.open(info) as src, dest.open("xb") as out:
                    shutil.copyfileobj(src, out, 1024 * 1024)
    if not (dist / "index.html").is_file() or (dist / "index.html").stat().st_size == 0:
        raise ReleaseError("Missing static index")

def read_delivery(domain, inbox, now=None):
    now = time.time() if now is None else now
    path = inbox / (domain + ".json")
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except FileNotFoundError:
        return None
    with os.fdopen(fd, "rb") as file:
        info = os.fstat(file.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size > 8192 or info.st_mode & 0o022:
            raise ReleaseError("Unexpected delivery metadata permissions")
        data = json.loads(file.read(8193))
    if not isinstance(data, dict) or data.keys() != {"sha", "run", "artifact", "url", "created"}:
        raise ReleaseError("Unexpected delivery metadata shape")
    if type(data["created"]) is not int or data["created"] > now + 5 or now - data["created"] > 55:
        return None
    if not SHA.fullmatch(data["sha"]) or any(type(data[k]) is not int or data[k] <= 0 for k in ("run", "artifact")):
        raise ReleaseError("Invalid delivery identifiers")
    check_storage_url(data["url"])
    return data

def stage(domain, work, inbox):
    repo, prefix = TARGETS[domain]
    (work / "ready").unlink(missing_ok=True)
    delivery = read_delivery(domain, inbox)
    if delivery is None:
        print("No current GitHub delivery; keeping the serving release.", flush=True)
        return
    log("checkingCI")
    sha = main_sha(repo)
    if delivery["sha"] != sha:
        raise ReleaseError("Delivery does not match current main")
    served = Path("/var/lib/osher-site-releases", domain)
    if served.exists() and served.read_text().strip() == sha:
        return
    candidate = object_at(f"/repos/{repo}/actions/runs/{delivery['run']}")
    workflow = str(candidate.get("path", "")).split("@")[0]
    allowed = {".github/workflows/deploy.yml"}
    if domain == "deploy.osher.cc":
        allowed.add(".github/workflows/deploy-dashboard.yml")
    if workflow not in allowed:
        raise ReleaseError("Workflow was not approved for this target")
    run = pick_run({"workflow_runs": [candidate]}, sha, repo, requested=delivery["run"])
    if not run or run["id"] != delivery["run"]:
        raise ReleaseError("Delivery does not match the successful main run")
    metadata = object_at(f"/repos/{repo}/actions/runs/{run['id']}/artifacts?per_page=100")
    artifact = pick_artifact(metadata, f"{prefix}-{sha}-{run['run_attempt']}")
    if artifact[0] != delivery["artifact"]:
        raise ReleaseError("Delivery does not match the verified artifact")
    with tempfile.TemporaryDirectory(prefix=".stage-", dir=work) as location:
        tmp = Path(location)
        bundle = tmp / "download.zip"
        log("downloading")
        download(delivery["url"], artifact, bundle)
        log("verifyingArtifact")
        source = tmp / "source"
        unpack(bundle, prefix + ".zip", source / "dist")
        if main_sha(repo) != sha:
            raise ReleaseError("Main advanced while staging the artifact")
        old = work / "source"
        if old.is_symlink():
            raise ReleaseError("Unexpected staging symlink")
        if old.exists():
            shutil.rmtree(old)
        os.replace(source, old)
        ready = tmp / "ready"
        ready.write_text(sha + "\n")
        os.replace(ready, work / "ready")
    log("artifactReady")

def main():
    if len(sys.argv) != 2 or sys.argv[1] not in TARGETS:
        raise ReleaseError("Unsupported deployment target")
    os.umask(0o022)
    stage(sys.argv[1], Path(os.environ["CACHE_DIRECTORY"]),
          Path("/run/osher-site-notify/artifacts"))

if __name__ == "__main__":
    try:
        main()
    except ReleaseError as err:
        sys.exit(str(err))
    except urllib.error.HTTPError as err:
        # Never echo upstream error URLs or request headers.
        sys.exit(f"GitHub artifact request failed (HTTP {err.code})")
    except (OSError, ValueError, KeyError, TypeError, RuntimeError, zipfile.BadZipFile, urllib.error.URLError):
        sys.exit("GitHub artifact staging failed; previous release unchanged.")
