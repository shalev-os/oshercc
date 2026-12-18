#!/usr/bin/env python3
"""Collect public GitHub build summaries for two fixed repositories. No tokens."""
import json
import os
import re
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

REPOS = ("shalev-os/oshercc", "shalev-os/mazonhaosher")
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
    for row in rows:
        if not isinstance(row, dict):
            continue
        path = str(row.get("path", "")).split("@")[0]
        rid, sha = row.get("id"), row.get("head_sha")
        head = row.get("head_repository")
        event, status = row.get("event"), row.get("status")
        if (type(rid) is not int or not 0 < rid <= 2**53-1 or not isinstance(sha, str)
            or not re.fullmatch(r"[a-f0-9]{40}", sha) or path not in WORKFLOWS
            or row.get("head_branch") != "main" or not isinstance(head, dict) or head.get("full_name") != repo
            or event not in ("push", "workflow_dispatch", "schedule", "workflow_run") or status not in STATUSES):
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

def collect(old, now, get=request):
    entries = {k:v for k,v in old.get("repos", {}).items() if k in REPOS and isinstance(v, dict)}
    block = int(old.get("blocked_until", 0))
    for repo in REPOS:
        entry = entries.get(repo, {})
        recent = entry.get("runs", [])
        active = any(run.get("status") in ACTIVE for run in recent)
        if now < block or now - entry.get("checked_at", 0) < (30 if active or not recent else 180):
            continue
        try:
            payload, backoff = get("/repos/" + repo + "/actions/runs?branch=main&per_page=12")
            block = max(block, backoff)
            if payload is None:
                continue
            raw = payload.get("workflow_runs")
            if not isinstance(raw, list):
                raise ValueError("schema")
            runs = runs_for(repo, raw[:12])
            jobs = []
            for workflow in sorted(BUILD_WORKFLOWS):
                current = next((r for r in runs if r["path"] == workflow and r["status"] == "in_progress"), None)
                if current and now >= block:
                    try:
                        detail, backoff = get(f'/repos/{repo}/actions/runs/{current["id"]}/jobs?per_page=12')
                        block = max(block, backoff)
                        if detail:
                            current_job = next((j for j in detail.get("jobs", []) if j.get("status") == "in_progress"), None)
                            step = next((s for s in (current_job or {}).get("steps", []) if s.get("status") == "in_progress"), None)
                            if step:
                                name = step.get("name")
                                jobs.append({"run_id":current["id"],"steps":[{"status":"in_progress","name":name if name in STEPS else ""}]})
                    except (OSError, ValueError, TypeError, AttributeError):
                        pass
            entries[repo] = {"runs":runs,"job":jobs[0] if jobs else None,"jobs":jobs,"fetched":now*1000,"checked_at":now}
        except (OSError, ValueError, TypeError, AttributeError):
            entries[repo] = {**entry,"checked_at":now}
    return {"schema":1,"repos":entries,"blocked_until":block}

def main(path):
    try:
        old = json.loads(path.read_text())
    except (OSError, ValueError):
        old = {}
    obj = collect(old, int(time.time()))
    with tempfile.NamedTemporaryFile(dir=path.parent, mode="w", delete=False) as f:
        try:
            json.dump(obj, f, separators=(",", ":"))
            f.flush()
            os.fchmod(f.fileno(), 0o644)
            os.replace(f.name, path)
        finally:
            Path(f.name).unlink(missing_ok=True)

if __name__ == "__main__":
    main(Path(sys.argv[1]))
