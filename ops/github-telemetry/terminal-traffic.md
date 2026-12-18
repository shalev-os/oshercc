# Private Terminal traffic

The Terminal gateway produces an aggregate-only, pinned schema at
`/var/lib/osher-terminal-traffic/traffic.json`. It measures only authenticated requests
that reach the gateway and terminal WebSocket application traffic. Public Cloudflare
blocks, browser-side failures, IPs, account identifiers, URLs, commands, payloads,
headers, individual sessions, and raw events are not part of these data.

## Host rollout (separately approved)

1. Install the reviewed Terminal gateway changes first; verify its service account can
   write the owner-only aggregate file without changing any Access/SSH configuration.
   The record alone is not exposed by a route.
2. Install `osher_terminal_traffic.py` alongside the installed
   `/usr/local/libexec/osher-github-telemetry` collector entry point, as a root-owned,
   non-writable module. Only then install the updated collector and verify its existing
   off-host GitHub work and private API continue to function. Until the bridge runs,
   the new traffic view remains unavailable.
3. The existing collector must not be given access to the gateway's 0700 directory.
   After authorizing the local bridge, install the pinned root-owned
   `mirror_terminal_traffic.py` alongside the module. Run it as an existing local
   administrator with exactly the verified non-root Terminal gateway account as its
   sole argument. It accepts only the aggregate schema, no arbitrary paths or keys,
   then atomically copies only the approved numeric record into the existing
   root-owned evidence registry (`traffic-v1.json`). The exact same script can be
   scheduled by the server administrator after validating one copy; refresh it in
   less than three minutes, and do not change ownership or permissions on gateway
   files. It has no network calls and does not require secrets.
4. Verify `interfaces["osher-terminal"].traffic` at the existing authenticated
   `/api/github-build-status` route. Verify the Overview and the private Report
   explorer show the same counts, and that the public demo neither requests the API
   nor shows the report. Keep production defenses unchanged. If the collector update
   is rolled back, remove the optional scheduled bridge; this does not affect SSH.

The interval is five minutes, at most 288 retained buckets. Range labels show the
actual sampled UTC epoch window, localized for display. Startup and restart periods
have partial coverage; no extrapolation and no backfill. Counts from completed
HTTP responses are separate from aborted requests and WebSocket data. Latencies
are histogram-derived upper bounds, with an overflow notation for the final bucket.
A record older than three minutes is stale and exposes no numeric metrics, and
missing or malformed records do not become zeros. A fresh measured zero is
displayed as zero. The report is not subject to the unrelated Operations log
window; it always displays its own timestamped coverage.
