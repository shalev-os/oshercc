#!/usr/bin/env python3
"""Collect public GitHub build summaries for fixed allowlisted repositories. No tokens."""
import grp
import hashlib
import json
import os
import re
import socket
import stat
import subprocess
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from osher_terminal_traffic import read_terminal_traffic

TERMINAL_REPO = "shalev-os/osher-terminal"
TERMINAL_WORKFLOW = ".github/workflows/package-terminal-design.yml"
REPOS = ("shalev-os/oshercc", "shalev-os/mazonhaosher", TERMINAL_REPO)
BUILD_WORKFLOWS = {".github/workflows/deploy.yml", ".github/workflows/deploy-dashboard.yml"}
WORKFLOWS = BUILD_WORKFLOWS | {".github/workflows/trigger-linux-deploy.yml"}
ACTIVE = {"queued", "in_progress", "requested", "pending", "waiting"}
STATUSES = ACTIVE | {"completed"}
CONCLUSIONS = {"success", "failure", "cancelled", "skipped", "neutral", "timed_out", "action_required", "startup_failure", "stale"}
STEPS = {"Set up job", "Check out source", "Set up Node.js", "Install dependencies", "Build and validate site", "Build", "Build site", "Build deployment console", "Build the standalone deployment console", "Upload site artifact", "Upload console artifact", "Deliver expiring GitHub artifact links"}

class RejectRedirect(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None

def timestamp(s):
    return s if isinstance(s, str) and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", s) else ""

def runs_for(repo, rows):
    result = []
    paths = {TERMINAL_WORKFLOW} if repo == TERMINAL_REPO else WORKFLOWS
    events = ("push", "workflow_dispatch") if repo == TERMINAL_REPO else ("push", "workflow_dispatch", "schedule", "workflow_run")
    for row in rows:
        if not isinstance(row, dict):
            continue
        path = str(row.get("path", "")).split("@")[0]
        rid, sha = row.get("id"), row.get("head_sha")
        head = row.get("head_repository")
        event, status = row.get("event"), row.get("status")
        if (type(rid) is not int or not 0 < rid <= 2**53-1 or not isinstance(sha, str)
            or not re.fullmatch(r"[a-f0-9]{40}", sha) or path not in paths
            or row.get("head_branch") != "main" or not isinstance(head, dict) or head.get("full_name") != repo
            or event not in events or status not in STATUSES):
            continue
        conclusion = row.get("conclusion")
        title = row.get("display_title")
        by_run = re.fullmatch(r"Deliver build ([1-9][0-9]{0,15})", title) if isinstance(title, str) and event == "workflow_run" and path.endswith("/trigger-linux-deploy.yml") else None
        result.append(dict(source_run_id=int(by_run.group(1)) if by_run and int(by_run.group(1)) <= 2**53-1 else None, id=rid, head_sha=sha, head_branch="main", head_repository={"full_name": repo},
            path=path,event=event,status=status,conclusion=conclusion if conclusion in CONCLUSIONS else None,
            created_at=timestamp(row.get("created_at")),run_started_at=timestamp(row.get("run_started_at"))))
    return result

def request(path):
    req = Request("https://api.github.com" + path, headers={"User-Agent":"Osher-Deployment-Console",
        "Accept":"application/vnd.github+json"})
    try:
        with build_opener(RejectRedirect).open(req, timeout=5) as response:
            remaining = int(response.headers.get("X-RateLimit-Remaining", "60"))
            reset = int(response.headers.get("X-RateLimit-Reset", "0"))
            raw = response.read(2_000_001)
            if len(raw) > 2_000_000:
                raise ValueError("oversized")
            return json.loads(raw), (reset if remaining <= 8 else 0)
    except HTTPError as exc:
        if exc.code in (403, 429):
            try:
                wait = int(exc.headers.get("Retry-After", "0"))
                reset = int(exc.headers.get("X-RateLimit-Reset", "0"))
            except ValueError:
                wait, reset = 0, 0
            return None, max(reset, int(time.time()) + max(wait, 300))
        raise

TERMINAL_PUBLICATION_DIR = Path("/var/lib/osher-terminal-release")
TERMINAL_ASSETS = {"index.html", "terminal.css", "terminal.mjs", "connection.mjs"}

def read_terminal_record(registry, name):
    """Read only a bounded root-owned record from the pinned registry."""
    dir_fd = None
    file_fd = None
    try:
        dir_fd = os.open(registry, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
        st = os.fstat(dir_fd)
        if st.st_uid != 0 or st.st_mode & 0o022:
            return None
        file_fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=dir_fd)
        st = os.fstat(file_fd)
        if not stat.S_ISREG(st.st_mode) or st.st_uid != 0 or st.st_nlink != 1 or st.st_mode & 0o022 or not 0 < st.st_size <= 4096:
            return None
        raw = os.read(file_fd, 4097)
        if len(raw) > 4096:
            return None
        data = json.loads(raw)
        return data
    except (OSError, ValueError, TypeError, AttributeError):
        return None
    finally:
        if file_fd is not None:
            os.close(file_fd)
        if dir_fd is not None:
            os.close(dir_fd)

BACKUP_REGISTRY = Path("/var/lib/osher-backup-status")

def read_backup_status(now, registry=BACKUP_REGISTRY):
    """Return only bounded monitor measurements, never raw logs or credentials."""
    record = read_terminal_record(registry, "status.json")
    if not isinstance(record, dict) or record.get("source") != "standby-monitor":
        return None
    clean = {"source": "standby-monitor"}
    def valid_time(value, ttl):
        return type(value) is int and 0 < value <= now*1000 and now*1000-value <= ttl
    for field in ("tunnel", "terminal"):
        observation = record.get(field)
        if (isinstance(observation, dict) and observation.get("state") in ("online", "offline")
            and valid_time(observation.get("observed_at"), 5 * 60_000)):
            clean[field] = {"state": observation["state"], "observed_at": observation["observed_at"]}
    sync = record.get("sync")
    if (isinstance(sync, dict) and valid_time(sync.get("observed_at"), 7 * 86400_000)
        and type(sync.get("completed")) is int and type(sync.get("total")) is int
        and 1 <= sync["total"] <= 1000 and 0 <= sync["completed"] <= sync["total"]):
        clean["sync"] = {key: sync[key] for key in ("observed_at", "completed", "total")}
    return clean if len(clean) > 1 else None

def read_terminal_publication(now, registry=TERMINAL_PUBLICATION_DIR):
    data = read_terminal_record(registry,"evidence.json")
    if not isinstance(data, dict) or set(data) != {"schema", "source", "release", "observed_at", "assets"}:
        return None
    t = data["observed_at"]
    release = data["release"]
    assets = data["assets"]
    if (type(data["schema"]) is not int or data["schema"] != 1 or data["source"] != "verified-origin"
        or type(t) is not int or not now * 1000 - 300_000 <= t <= now * 1000
        or not isinstance(release, str) or not re.fullmatch(r"[a-f0-9]{40}", release)
        or not isinstance(assets, dict) or set(assets) != TERMINAL_ASSETS
        or any(not isinstance(h, str) or not re.fullmatch(r"[a-f0-9]{64}", h) for h in assets.values())):
        return None
    return {"source": "verified-origin", "verified": True, "release": release, "observed_at": t}


def read_terminal_availability(now, registry=TERMINAL_PUBLICATION_DIR):
    data = read_terminal_record(registry,"availability.json")
    if not isinstance(data, dict) or set(data) != {"schema","source","state","observed_at"}:
        return None
    t = data["observed_at"]
    if (type(data["schema"]) is not int or data["schema"] != 1
        or data["source"] != "authenticated-terminal-roundtrip" or data["state"] not in ("online","offline")
        or type(t) is not int or not now*1000-120_000 <= t <= now*1000):
        return None
    return {"source":"authenticated-terminal-roundtrip","state":data["state"],"observed_at":t}

TERMINAL_FALLBACK_DIR = Path("/var/lib/osher-terminal-fallback")
TERMINAL_FALLBACK_UNIT = "osher-terminal-fallback.timer"

def read_terminal_fallback(now, registry=TERMINAL_FALLBACK_DIR):
    record = read_terminal_record(registry, "fallback.json")
    if not isinstance(record, dict) or set(record) != {"schema", "source", "checked_at", "result", "release"}:
        return None
    at, result, sha = record["checked_at"], record["result"], record["release"]
    if (type(record["schema"]) is not int or record["schema"] != 1
        or record["source"] != "verified-installed-origin" or type(at) is not int
        or not now*1000-26*3600_000 <= at <= now*1000
        or result not in ("matched", "drift", "unverified")
        or (result in ("matched", "drift") and not (isinstance(sha, str) and re.fullmatch(r"[a-f0-9]{40}", sha)))
        or (sha is not None and not (isinstance(sha, str) and re.fullmatch(r"[a-f0-9]{40}", sha)))):
        return None
    return {k: record[k] for k in ("source", "checked_at", "result", "release")}

def read_terminal_timer(now, run=subprocess.run):
    try:
        result = run(["/usr/bin/systemctl", "show", "--no-pager", "--timestamp=utc",
                      "--property=LoadState,ActiveState,UnitFileState,NextElapseUSecRealtime", TERMINAL_FALLBACK_UNIT],
                     env={"PATH":"/usr/bin:/bin","LANG":"C","LC_ALL":"C","TZ":"UTC"},
                     capture_output=True, text=True, timeout=2, check=False)
        if result.returncode != 0:
            return None
        fields = dict(line.split("=", 1) for line in result.stdout.splitlines() if "=" in line)
        if fields.get("LoadState") != "loaded":
            return None
        active = fields.get("ActiveState") == "active" and fields.get("UnitFileState") == "enabled"
        if not active:
            return {"observed_at":now*1000, "active":False, "next_at":None}
        raw_next = fields.get("NextElapseUSecRealtime", "")
        formatted = re.fullmatch(r"[A-Za-z]{3} (\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) UTC", raw_next)
        if not formatted:
            return None
        next_at = datetime.fromisoformat(formatted.group(1) + "+00:00")
        next_ms = int(next_at.timestamp() * 1000)
        if not now*1000 < next_ms <= now*1000+48*3600_000:
            return None
        return {"observed_at":now*1000, "active":True, "next_at":next_ms}
    except (OSError, ValueError, TypeError, KeyError, subprocess.TimeoutExpired):
        return None

def terminal_gateway_listening(table=Path("/proc/net/unix")):
    endpoint = b"/run/osher-web-terminal/gateway.sock"
    try:
        with table.open("rb") as stream:
            bounded = stream.read(512_001)
        if len(bounded) > 512_000:
            return False
        for line in bounded.splitlines():
            fields = line.split(maxsplit=7)
            if (len(fields) == 8 and fields[7] == endpoint and fields[4:6] == [b"0001", b"01"]
                and re.fullmatch(rb"[0-9a-fA-F]{8}", fields[3])
                and int(fields[3], 16) & 0x10000):
                return True
    except OSError:
        pass
    return False

def read_terminal_service_health(now, run=subprocess.run, listener=terminal_gateway_listening):
    units = ("osher-web-terminal.service", "osher-terminal-pty.service")
    try:
        response = run(["/usr/bin/systemctl", "is-active", *units], capture_output=True,
                       text=True, timeout=2, check=False)
        states = response.stdout.splitlines()
        if response.returncode != 0 or states != ["active", "active"] or not listener():
            return None
        return {"source":"terminal-origin-listener", "observed_at":now*1000, "active":True}
    except (OSError, subprocess.TimeoutExpired):
        return None

def read_ai_listener(now, run=subprocess.run, connect=socket.create_connection):
    """Only report the fixed private origin listener; do not send a request."""
    try:
        result = run(["/usr/bin/systemctl", "show", "osher-ai.service", "-p",
                      "LoadState", "-p", "ActiveState"], capture_output=True,
                     text=True, timeout=2, check=False)
        state = dict(line.split("=", 1) for line in result.stdout.splitlines() if "=" in line)
        if result.returncode or state.get("LoadState") != "loaded":
            return None
        if state.get("ActiveState") not in {"active", "inactive", "failed"}:
            return None
        online = False
        if state["ActiveState"] == "active":
            try:
                with connect(("127.0.0.1", 8074), timeout=1):
                    online = True
            except OSError:
                return None  # Do not turn an unconfirmed connection failure into an outage.
        return {"source": "local-service-listener", "observed_at": now * 1000,
                "state": "online" if online else "offline"}
    except (OSError, subprocess.TimeoutExpired):
        return None


AI_ASSETS = ("index.html", "app.css", "app.js")


def read_ai_ui_revision(root=Path("/opt/osher-ai")):
    """Return only a revision that matches all three approved UI assets."""
    record = read_terminal_record(root, ".dashboard-ui-release.json")
    if not isinstance(record, dict):
        return None
    sha, expected = record.get("revision"), record.get("assets")
    if not isinstance(sha, str) or not re.fullmatch("[a-f0-9]{40}", sha):
        return None
    if not isinstance(expected, dict) or set(expected) != set(AI_ASSETS):
        return None
    try:
        fd = os.open(root / "static", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
        try:
            directory = os.fstat(fd)
            if directory.st_uid != 0 or directory.st_mode & 0o022:
                return None
            for name in AI_ASSETS:
                with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=fd), "rb") as asset:
                    st = os.fstat(asset.fileno())
                    if not stat.S_ISREG(st.st_mode) or st.st_uid != 0 or st.st_mode & 0o022 or not 0 < st.st_size <= 262144:
                        return None
                    if hashlib.sha256(asset.read(262145)).hexdigest() != expected[name]:
                        return None
        finally:
            os.close(fd)
    except OSError:
        return None
    return sha


RUN_SPACING = 270  # At most 14 requests/repository in any rolling hour.
JOB_HOUR_CAP = 6
JOB_REVISIT = 300
JOB_EVIDENCE_AGE = 120

def checked(entry):
    value = entry.get("checked_at")
    return value if type(value) is int and value >= 0 else 0

def active_runs(entry, now):
    fetched = entry.get("fetched")
    if type(fetched) is not int or not now*1000-300_000 < fetched <= now*1000:
        return {}
    runs = entry.get("runs")
    if not isinstance(runs, list):
        return {}
    return {row["id"]:row for row in runs if isinstance(row, dict) and type(row.get("id")) is int
            and row.get("status") == "in_progress" and row.get("path") in BUILD_WORKFLOWS}

def remember_job_checks(old, now):
    values = old.get("job_checks")
    if not isinstance(values, list):
        return []
    return [v for v in values if isinstance(v, list) and len(v)==2 and type(v[0]) is int and
            0 < v[0] <= 2**53-1 and type(v[1]) is int and now-3600 < v[1] <= now][-JOB_HOUR_CAP:]

def collect(old, now, get=request, publication=read_terminal_publication, availability=read_terminal_availability,
            fallback=read_terminal_fallback, timer=read_terminal_timer, host_health=read_terminal_service_health, traffic=lambda now: None, ai_listener=read_ai_listener, ai_revision=read_ai_ui_revision, backup=lambda now: None):
    if not isinstance(old, dict):
        old = {}
    raw_entries = old.get("repos")
    entries = {k:dict(v) for k,v in raw_entries.items() if k in REPOS and isinstance(v, dict)} if isinstance(raw_entries, dict) else {}
    block = old.get("blocked_until",0)
    block = block if type(block) is int and block >= 0 else 0
    job_checks = remember_job_checks(old, now)

    # Always give the longest-waiting repo first choice. Failed attempts count
    # against the same cadence; never speed up for empty or active run lists.
    for repo in sorted(REPOS, key=lambda name: checked(entries.get(name,{}))):
        entry = entries.get(repo,{})
        if now < block:
            break
        if entry and now - checked(entry) < RUN_SPACING:
            continue
        entry["checked_at"] = now
        entries[repo] = entry
        try:
            suffix = ("/actions/workflows/package-terminal-design.yml/runs" if repo == TERMINAL_REPO else "/actions/runs")
            payload, backoff = get("/repos/" + repo + suffix + "?branch=main&per_page=12")
            block = max(block,backoff)
            if payload is None:
                continue
            raw = payload.get("workflow_runs")
            if not isinstance(raw, list):
                raise ValueError("schema")
            entry.update(runs=runs_for(repo, raw[:12]),fetched=now*1000)
        except (OSError, ValueError, TypeError, AttributeError):
            pass

    # Details never consume a repo's run-list budget, and are optional if no
    # fresh active run exists. A failed detail consumes budget as well.
    last_job = {run_id:max(at for rid,at in job_checks if rid==run_id) for run_id,_ in job_checks}
    eligible = []
    for repo,entry in entries.items():
        if repo == TERMINAL_REPO:
            active = {}
        else:
            active = active_runs(entry,now)
        cached = entry.get("jobs")
        jobs = [j for j in cached if isinstance(j,dict) and type(j.get("run_id")) is int and j["run_id"] in active
                and type(j.get("observed_at")) is int and now-JOB_EVIDENCE_AGE < j["observed_at"] <= now] if isinstance(cached,list) else []
        if "fetched" in entry or "job" in entry or "jobs" in entry:
            entry["jobs"] = jobs
            entry["job"] = jobs[0] if jobs else None
        for run_id in active:
            previous = last_job.get(run_id)
            if previous is None or now-previous >= JOB_REVISIT:
                eligible.append((previous or 0,repo,run_id))

    for _,repo,run_id in sorted(eligible):
        if now < block or len(job_checks) >= JOB_HOUR_CAP:
            break
        job_checks.append([run_id,now])
        try:
            detail, backoff = get(f'/repos/{repo}/actions/runs/{run_id}/jobs?per_page=12')
            block = max(block,backoff)
            if not detail:
                continue
            current_job = next((j for j in detail.get("jobs", []) if j.get("status")=="in_progress"),None)
            step = next((s for s in (current_job or {}).get("steps",[]) if s.get("status")=="in_progress"),None)
            if step:
                name = step.get("name")
                rows = entries[repo]["jobs"]
                rows.append({"run_id":run_id,"observed_at":now,"steps":[{"status":"in_progress","name":name if name in STEPS else ""}]})
                entries[repo]["job"] = rows[0]
        except (OSError, ValueError, TypeError, AttributeError):
            pass
    proof = publication(now) or {}
    health = availability(now)
    if health:
        proof = {**proof,"availability":health}
    fallback_result, timer_result = fallback(now), timer(now)
    if fallback_result:
        proof["fallback"] = fallback_result
    service_health = host_health(now)
    if service_health:
        proof["host_health"] = service_health
    if timer_result:
        proof["timer"] = timer_result
    gateway_traffic = traffic(now)
    if gateway_traffic:
        proof["traffic"] = gateway_traffic
    interfaces = {"osher-terminal": proof} if proof else {}
    ai = ai_listener(now)
    if ai:
        revision = ai_revision()
        interfaces["osher-ai"] = {**ai, **({"ui_revision": revision} if revision else {})}
    standby = backup(now)
    if standby:
        interfaces["osher-backup"] = standby
    return {"schema":1,"repos":entries,"blocked_until":block,"job_checks":job_checks,
            "interfaces": interfaces}

def prepare_private_traffic_cache(fd, web_group):
    if not web_group:
        return False
    try:
        gid = grp.getgrnam(web_group).gr_gid
        if gid == 0 or gid not in {os.getegid(), *os.getgroups()}:
            return False
        os.fchown(fd, -1, gid)
        os.fchmod(fd, 0o640)
        installed = os.fstat(fd)
        return installed.st_gid == gid and stat.S_IMODE(installed.st_mode) == 0o640
    except (KeyError, OSError, ValueError):
        return False


def main(path, web_group=None):
    try:
        old = json.loads(path.read_text())
    except (OSError, ValueError):
        old = {}
    with tempfile.NamedTemporaryFile(dir=path.parent, mode="w", delete=False) as f:
        try:
            private_cache = prepare_private_traffic_cache(f.fileno(), web_group)
            if not private_cache:
                os.fchmod(f.fileno(), 0o644)
            reader = read_terminal_traffic if private_cache else lambda now: None
            obj = collect(old, int(time.time()), traffic=reader,
                          backup=read_backup_status if private_cache else lambda now: None)
            json.dump(obj, f, separators=(",", ":"))
            f.flush()
            os.replace(f.name, path)
        finally:
            Path(f.name).unlink(missing_ok=True)

if __name__ == "__main__":
    group = sys.argv[3] if len(sys.argv) == 4 and sys.argv[2] == "--traffic-web-group" else None
    main(Path(sys.argv[1]), group)
