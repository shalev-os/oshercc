# Private dashboard GitHub telemetry

The production CSP intentionally permits only the dashboard origin. Keep it and Cloudflare unchanged. This optional Amazon Linux deployment uses a systemd service with a dedicated system account with no login, no listening port and no credentials. Only allowlisted public repositories are read. For the optional terminal evidence registrar, see [private terminal telemetry](terminal-release-adapter.md). One exact GET endpoint in the existing private Nginx vhost serves a sanitized JSON snapshot. No build runs on the server.

Run the Python collector unit tests with `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s ops/github-telemetry`. For a dry integration check, use `d=$(mktemp -d); python3 ops/github-telemetry/collect.py "$d/status.json"`. Inspect only expected run metadata. Published results age out after five minutes; each public repository is polled at most once every 270 seconds, oldest attempted check first. This bounds run lists to 14 per repository in any rolling hour. Optional job-step lookups run only after due run lists, share a persistent rolling six-per-hour budget, and stop during GitHub backoff. Thus this collector spends at most 48 anonymous requests in any rolling hour (assuming one normal timer and preserved cache), leaving 12 of GitHub’s usual 60 for other clients on its IP. Other clients can still exhaust the shared budget; the collector respects GitHub’s reset/Retry-After headers. Very short builds may finish between polls, and current step details are best-effort and age out after two minutes. Missing/stale data never becomes deployment proof.

An authorized operator on this server can run the checked-out, pinned `install.sh` with sudo. It refuses an unknown vhost or existing telemetry installation, tests Nginx, verifies both real snapshots via loopback, and restores the previous vhost if setup fails. It does not assign sudo permissions or open a port. Merge the frontend after the private endpoint is serving. To roll back later, disable the telemetry timer, restore the backed-up vhost if there were no later edits (otherwise remove only the include), validate and reload Nginx, and remove the new telemetry helper, two units, and the dedicated system account.

### Private standby evidence
The standby indicator is not included in production availability or deployment counts.
An independent authenticated monitor may atomically publish a small root-owned, non-group/world-writable
`/var/lib/osher-backup-status/status.json` (root-owned directory mode 0755, file mode 0644).
It must publish only observations it actually checks, in UTC epoch milliseconds:
`{"source":"standby-monitor","tunnel":{"state":"online","observed_at":<ms>},"terminal":{"state":"offline","observed_at":<ms>},"sync":{"observed_at":<ms>,"completed":<count>,"total":<count>}}`.
Each observation is optional. Tunnel status must reflect a verified tunnel check, terminal
status an authenticated roundtrip, and sync counters must reflect actual successful
source synchronization runs. Do not place tokens, keys, usernames, internal addresses or logs in the registry.
The aggregator omits this record unless its private cache permissions are verified.
Tunnel/terminal evidence expires after five minutes; synchronization is marked stale
after thirty minutes and dropped after seven days. No automatic failover readiness is inferred.
If an authenticated monitor is not configured, the dashboard intentionally shows unverified status.
