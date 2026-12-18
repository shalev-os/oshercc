#!/usr/bin/env python3
"""Trusted main-branch Actions job: deliver only short-lived, signed artifact URLs."""
from contextlib import contextmanager
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

from stage_actions_release import api, check_storage_url, main_sha, object_at, pick_artifact, pick_run

DEST = {
    "shalev-os/oshercc": "https://osher.cc/_ops/deploy",
    "shalev-os/mazonhaosher": "https://mazonhaosher.co.il/_ops/deploy",
}

BUILDS = {
    ("shalev-os/oshercc", "Build Osher Portfolio"): ("deploy.yml", "site", "Site"),
    ("shalev-os/oshercc", "Build Deployment Console"): ("deploy-dashboard.yml", "console", "Console"),
    ("shalev-os/mazonhaosher", "Validate static site"): ("deploy.yml", "site", "Site"),
}

@contextmanager
def http_phase(label):
    try:
        yield
    except urllib.error.HTTPError as e:
        # Permit only fixed categories and a validated correlation ID in logs.
        # Never emit raw headers, URLs, response bodies, or credentials.
        if label == "Osher receiver":
            challenge = e.headers.get("CF-Mitigated", "").lower() == "challenge"
            ray = e.headers.get("CF-Ray", "")
            if re.fullmatch(r"[0-9a-f]{12,32}-[A-Z]{3}", ray):
                print(f"Cloudflare correlation ID: {ray}", file=sys.stderr)
            if challenge:
                print("Cloudflare explicitly returned a challenge.", file=sys.stderr)
        raise SystemExit(f"Artifact delivery failed at {label} (HTTP {e.code}).") from None

def signed_url(repo, artifact_id, credential):
    try:
        with api(f"/repos/{repo}/actions/artifacts/{artifact_id}/zip", credential):
            raise ValueError("Unexpected direct response")
    except urllib.error.HTTPError as e:
        if e.code != 302:
            raise
        url = e.headers.get("Location", "")
        e.close()
    return check_storage_url(url)

def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    dest = DEST[repo]
    credential = os.environ["GH_ARTIFACT_READ_TOKEN"]
    requested = int(os.environ["BUILD_RUN_ID"])
    workflow, prefix, field = BUILDS[(repo, os.environ["BUILD_WORKFLOW"])]
    with http_phase("GitHub build lookup"):
        sha = main_sha(repo, credential)
        run = pick_run(object_at(f"/repos/{repo}/actions/workflows/{workflow}/runs?branch=main&head_sha={sha}&per_page=20",
                                 credential), sha, repo)
    if not run or run["id"] != requested:
        print("The triggering build is no longer the successful build for main. Nothing sent.")
        return
    with http_phase("GitHub artifact listing"):
        packed = object_at(f"/repos/{repo}/actions/runs/{requested}/artifacts?per_page=100", credential)
    headers = {"X-Osher-Run": str(requested), "X-Osher-Commit": sha}
    # Mint OIDC first so artifact links are only minted once the request is ready to send.
    oidc_uri = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"] + "&" + urllib.parse.urlencode({"audience": dest})
    oidc_req = urllib.request.Request(oidc_uri, headers={
        "Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"],
    })
    with http_phase("GitHub OIDC"), urllib.request.urlopen(oidc_req, timeout=8) as f:
        import json
        oidc = json.load(f)["value"]
    aid, _, _ = pick_artifact(packed, f"{prefix}-{sha}-{run['run_attempt']}")
    headers["X-Osher-" + field + "-Id"] = str(aid)
    with http_phase("GitHub signed URL"):
        headers["X-Osher-" + field + "-Url"] = signed_url(repo, aid, credential)
    # Block redirects; do not send signed URLs or OIDC to any other origin.
    from stage_actions_release import OPENER
    req = urllib.request.Request(dest, headers=headers, data=b"", method="POST")
    req.add_unredirected_header("Authorization", "Bearer " + oidc)
    with http_phase("Osher receiver"), OPENER.open(req, timeout=15) as f:
        if f.status != 202:
            raise ValueError("Delivery not accepted")
    print("GitHub artifact delivery accepted by deployment receiver.")

if __name__ == "__main__":
    try:
        main()
    except urllib.error.HTTPError as e:
        sys.exit(f"Artifact delivery failed (HTTP {e.code}).")
    except Exception:
        # Never print a signed URL, bearer credential, or upstream request details.
        sys.exit("Artifact delivery failed; previous release remains available.")
