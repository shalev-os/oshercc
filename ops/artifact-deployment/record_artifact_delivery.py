"""Called only after the installed notifier validates GitHub OIDC for the selected site."""
import json
import os
import re
import tempfile
import time
from pathlib import Path

from osher_stage_actions_release import check_storage_url

FIELDS = ("Run", "Commit", "Site-Id", "Site-Url", "Console-Id", "Console-Url")

def record_delivery(headers, site, runtime_dir, now=None, *, group_id=None):
    # Nginx supplies site; callers cannot select arbitrary roots or filenames.
    if site not in ("osher.cc", "mazonhaosher.co.il"):
        return False
    values = {}
    for field in FIELDS:
        supplied = headers.get_all("X-Osher-" + field, [])
        if len(supplied) > 1:
            raise ValueError("Repeated delivery header")
        values[field] = supplied[0] if supplied else ""
    if not any(values.values()):
        return False
    if not re.fullmatch(r"[1-9][0-9]{0,18}", values["Run"]) or not re.fullmatch(r"[a-f0-9]{40}", values["Commit"]):
        raise ValueError("Invalid delivery revision or run")
    selected = [(site, "Site")]
    if site == "osher.cc":
        selected.append(("deploy.osher.cc", "Console"))
    elif values["Console-Id"] or values["Console-Url"]:
        raise ValueError("Unexpected console artifact")
    # Both complete pairs remain valid for in-flight releases using the old workflow.
    selected = [(target, key) for target, key in selected if values[key + "-Id"] or values[key + "-Url"]]
    if not selected:
        raise ValueError("No artifact was supplied")
    deliveries = []
    stamp = int(time.time() if now is None else now)
    for target, key in selected:
        aid, url = values[key + "-Id"], values[key + "-Url"]
        if not re.fullmatch(r"[1-9][0-9]{0,18}", aid):
            raise ValueError("Invalid artifact identifier")
        check_storage_url(url)
        deliveries.append((target, {
            "sha": values["Commit"], "run": int(values["Run"]), "artifact": int(aid),
            "url": url, "created": stamp,
        }))
    inbox = Path(runtime_dir) / "artifacts"
    inbox.mkdir(mode=0o750, exist_ok=True)
    if group_id is not None:
        os.chown(inbox, -1, group_id)
    os.chmod(inbox, 0o750)
    with tempfile.TemporaryDirectory(prefix=".delivery-", dir=inbox) as tmp:
        for target, data in deliveries:
            file = Path(tmp) / (target + ".json")
            file.write_text(json.dumps(data, separators=(",", ":")))
            if group_id is not None:
                os.chown(file, -1, group_id)
            file.chmod(0o640)
        for target, _ in deliveries:
            os.replace(Path(tmp) / (target + ".json"), inbox / (target + ".json"))
    return tuple(target for target, _ in deliveries)
