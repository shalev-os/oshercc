#!/bin/bash
# Installs the backwards-compatible receiver first; does not start a deployment.
set -euo pipefail
umask 077
test "$(id -u)" = 0
cd -- "$(dirname -- "$(realpath -- "${BASH_SOURCE[0]}")")"
a=/usr/local/libexec
notify=osher-site-notify
receiver=osher_record_artifact_delivery.py
stage=osher_stage_actions_release.py
telemetry=osher-github-telemetry
service=osher-site-notify.service
collector=osher-github-telemetry.service
test -f "$a/$notify" && test ! -L "$a/$notify"
printf '%s  %s\n' \
  76dd189dcc8dbf925827ddc2b533fe98b1549c0baf6b49794a10fd911cde7c79 "$a/$receiver" \
  dd81595bd63ea63e94b416a4e2fe050504816d0f7ce5f6a9486583c54f2df0b2 "$a/$stage" \
  6417090283afac11dce309f267531b83dce991c3db75597f137dd676c8ee7c19 "$a/$telemetry" | sha256sum -c -
systemctl is-active --quiet "$service"
systemctl is-active --quiet osher-github-telemetry.timer
backup=$(mktemp -d /var/lib/osher-split-deployment.XXXXXXXX)
for name in "$notify" "$receiver" "$stage" "$telemetry"; do
  test ! -L "$a/$name"
  cp -a -- "$a/$name" "$backup/$name"
done
python3 upgrade_notifier_targets.py "$backup/$notify" > "$backup/receiver.new"
python3 -m py_compile "$backup/receiver.new" record_artifact_delivery.py stage_actions_release.py ../github-telemetry/collect.py
swap() {
  local src=$1 name=$2 mode=$3 temp
  temp=$(mktemp "$a/.osher-split.XXXXXXXX")
  install -o root -g root -m "$mode" -- "$src" "$temp"
  mv -fT -- "$temp" "$a/$name"
  if command -v restorecon >/dev/null; then restorecon "$a/$name"; fi
}
rollback() {
  local status=$?
  if (( status != 0 )); then
    for name in "$notify" "$receiver" "$stage" "$telemetry"; do
      swap "$backup/$name" "$name" "$(stat -c %a "$backup/$name")" || :
    done
    systemctl restart "$service" || :
    systemctl start "$collector" || :
  fi
}
trap rollback EXIT
# Stop briefly so no process observes a mixed receiver/helper version.
systemctl stop "$service"
swap "$backup/receiver.new" "$notify" 0755
swap record_artifact_delivery.py "$receiver" 0644
swap stage_actions_release.py "$stage" 0644
swap ../github-telemetry/collect.py "$telemetry" 0755
systemctl start "$service"
sleep 1
systemctl is-active --quiet "$service"
systemctl start "$collector"
systemctl is-active --quiet osher-github-telemetry.timer
printf 'Independent delivery receiver verified; originals saved in %s\n' "$backup"
