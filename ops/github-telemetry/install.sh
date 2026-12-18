#!/bin/bash
# Idempotence by refusing to overwrite existing telemetry files. Run with sudo once.
set -euo pipefail
umask 022
test "$(id -u)" = 0
cd -- "$(dirname -- "$(realpath -- "${BASH_SOURCE[0]}")")"
cfg=/etc/nginx/conf.d/deploy-console.conf
exe=/usr/local/libexec/osher-github-telemetry
svc=/etc/systemd/system/osher-github-telemetry.service
tmr=/etc/systemd/system/osher-github-telemetry.timer
inc=/etc/nginx/osher-github-telemetry.location
agent=osher-ci-telemetry
run=/run/osher-ci-telemetry
for f in "$exe" "$svc" "$tmr" "$inc" "$run"; do
  if test -e "$f" || test -L "$f"; then echo "Refusing to overwrite $f" >&2; exit 1; fi
done
test -f "$cfg" && test ! -L "$cfg"
if getent passwd "$agent" >/dev/null; then echo "Refusing to use an existing account: $agent" >&2; exit 1; fi
nginx -t
backup=$(mktemp -d /var/lib/osher-github-telemetry-backup.XXXXXXXX)
cp -p -- "$cfg" "$backup/deploy-console.conf"
candidate=$(mktemp /etc/nginx/conf.d/.deploy-console-ci.XXXXXXXX)
account_created=0
touched=0
success=0
cleanup() {
  if [[ "$success" == 0 ]]; then
    if [[ "$touched" == 1 ]]; then
      systemctl disable --now osher-github-telemetry.timer || :
      systemctl stop osher-github-telemetry.service || :
      install -m0644 -- "$backup/deploy-console.conf" "$candidate"
      mv -f -- "$candidate" "$cfg"
      rm -f -- "$exe" "$svc" "$tmr" "$inc"
      systemctl daemon-reload || :
      nginx -t && systemctl reload nginx || :
    fi
    if [[ "$account_created" == 1 ]]; then userdel "$agent" || :; fi
  fi
  rm -f -- "$candidate"
}
trap cleanup EXIT
python3 - "$cfg" "$candidate" "$inc" <<'PY'
import re, sys
from pathlib import Path
source, dest, include=map(Path, sys.argv[1:])
text=source.read_text()
assert re.findall(r"server_name\s+([^;]+);",text)==["deploy.osher.cc"], "unexpected vhost"
anchor=re.compile(r"(?m)^(\s*)location = /api/status \{")
assert len(anchor.findall(text))==1, "unexpected status route"
assert "/api/github-build-status" not in text and str(include) not in text
dest.write_text(anchor.sub(lambda m:f"{m[1]}include {include};\n{m[1]}location = /api/status {{",text,count=1))
PY
chmod 0644 -- "$candidate"
useradd --system --no-create-home --home-dir /nonexistent --shell /sbin/nologin "$agent"
account_created=1
touched=1
install -m0755 -- collect.py "$exe"
install -m0644 -- osher-github-telemetry.service "$svc"
install -m0644 -- osher-github-telemetry.timer "$tmr"
install -m0644 -- nginx-location.conf "$inc"
mv -f -- "$candidate" "$cfg"
nginx -t
systemctl daemon-reload
systemctl start osher-github-telemetry.service
systemctl reload nginx
snapshot=$(mktemp)
verified=0
for attempt in 1 2 3 4 5; do
  if curl --fail --silent --show-error --max-time 4 -H 'Host: deploy.osher.cc' http://127.0.0.1:8083/api/github-build-status >"$snapshot" &&
    python3 -c 'import json,sys; s=json.load(sys.stdin); assert s["schema"] == 1 and set(s["repos"]) == {"shalev-os/oshercc","shalev-os/mazonhaosher"} and all(r.get("runs") for r in s["repos"].values()); print("Both GitHub snapshots verified")' <"$snapshot"; then
    verified=1
    break
  fi
  sleep 1
done
rm -f -- "$snapshot"
test "$verified" = 1
systemctl enable --now osher-github-telemetry.timer
success=1
printf 'Previous vhost saved in %s\n' "$backup"
