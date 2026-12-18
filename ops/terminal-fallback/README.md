# Osher Terminal daily fallback
This is an **offline, read-only installation verification**, not a deploy job, Cloudflare Access probe, or proof of a live shell. It neither creates nor reuses credentials, downloads anything, invokes the unrelated Terminal puller, nor writes deployed files. Do not point public routes at its evidence.

An authorized administrator installs after code review using an independently reviewed release, not whatever happens to be served, on disk, or the latest Git commit. Create a JSON manifest from the SHA-256 hashes independently obtained from the approved immutable revision. The schema is exactly `{schema:1,release:"<40 lowercase hex>",assets:{"index.html":"<64 lowercase hex>","terminal.css":"…","terminal.mjs":"…","connection.mjs":"…"}}`.
Do not generate the expected hashes from the deployed files (self-comparison) or use a mutable Git ref. Stage and atomically replace the fixed `/etc/osher-terminal-release.json` as root-owned mode 0644 under root-owned /etc. Update only after validating the reviewed package. It is okay for the checker to observe unverified/drift overnight; it never attempts a repair.

From the reviewed checkout on the authorized host:
```sh
sudo install -o root -g root -m 0755 ops/terminal-fallback/verify_terminal.py /usr/local/libexec/osher-terminal-fallback
sudo install -o root -g root -m 0644 ops/terminal-fallback/osher-terminal-fallback.{service,timer,path} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start osher-terminal-fallback.service
sudo cat /var/lib/osher-terminal-fallback/fallback.json
sudo systemctl enable --now osher-terminal-fallback.timer osher-terminal-fallback.path
systemctl show osher-terminal-fallback.timer -p ActiveState -p UnitFileState -p NextElapseUSecRealtime
systemctl show osher-terminal-fallback.path -p ActiveState -p UnitFileState
```
Check that the timer really reports active and a next fire. It runs once daily at 04:40 Asia/Jerusalem with missed-run catch-up. The path unit triggers the same service when the manifest or exact deployed files change (and on public directory changes to cover atomic replacement). If an install updates several files, an intermediate result may be `drift`; inspect once the transaction is complete and explicitly run the single service if needed. The oneshot never executes an install or restarts Terminal. On rollback disable/stop both triggers before removing units and run `daemon-reload`; preserve the approval manifest and state separately for audit.
```sh
sudo systemctl disable --now osher-terminal-fallback.timer osher-terminal-fallback.path
sudo systemctl stop osher-terminal-fallback.service
```

The standalone read-only API `verify_installed()` returns a record (no write), and the service writes the same shape atomically to its separate, trusted state directory `/var/lib/osher-terminal-fallback/fallback.json`.
- `schema`: 1; `source`: `verified-installed-origin`; `checked_at`: Unix epoch milliseconds; `release`: checked approved 40-character SHA or null.
- `result: matched`: four regular installed files match the manifest, both gateway and PTY report active, and the expected gateway path is a Unix socket. `drift`: readable installed bytes differ. `unverified`: required evidence missing, invalid, unsafe or units/socket unconfirmed.
- Display the observed timestamp and expire outcomes after 26h. Show active/next status from the exact units, not from this file. Never write, refresh, or substitute existing authenticated registry/roundtrip records. A sampled socket inode is not a liveness or login probe.

Proof belongs on the private dashboard route only. No URLs, cookie or header values, hashes of installed bytes, or logs appear in this record.
