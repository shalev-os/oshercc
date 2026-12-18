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
   After authorizing the local bridge, install the pinned root-owned mirror script
   next to the module. Pass the verified non-root Terminal gateway account and
   existing dedicated collector group. It requires exact raw-directory mode 0700
   and raw-file mode 0600, then atomically mirrors only the approved numeric record
   at 0640 into the dedicated /var/lib/osher-terminal-release/traffic subdirectory.
   Create only that directory with root ownership, the verified collector group,
   and mode 0750. The service can write only in that subdirectory. The optional sandboxed
   osher-terminal-traffic-mirror@.service and matching timer use the gateway
   account as instance and osher-ci-telemetry as the default collector group;
   verify both before starting. The mirror has no network or secrets and never
   changes raw ownership.
4. The existing private API cache is normally 0644 and must not carry traffic in
   that mode. Verify a preexisting dedicated private Nginx-reader group (separate
   from general users) on the running Nginx workers and prove the collector already
   belongs to that group. Add --traffic-web-group <verified-reader-group> after
   the existing cache path in the approved collector service override. This only
   activates numeric traffic after setting/verifying mode 0640 and its reader GID on
   an atomic temporary file. Missing/invalid options or denied setup preserve
   existing traffic-free 0644 output. Verify the already-authenticated endpoint and
   that unrelated local accounts cannot read the data. If there is no suitable
   existing group, leave traffic disabled rather than adding broad membership or
   altering Nginx/Cloudflare. Only restart the private telemetry collector for activation.
5. Verify interfaces["osher-terminal"].traffic at the existing authenticated API
   and that Overview and the private Report explorer show the same counts. Verify
   the public demo neither requests the API nor shows the report. Roll back by removing
   the opt-in collector argument and refreshing its legacy cache, then disabling the
   local mirror timer. No SSH or Nginx restart is involved.

The interval is five minutes, at most 288 retained buckets. Range labels show the
actual sampled UTC epoch window, localized for display. Startup and restart periods
have partial coverage; no extrapolation and no backfill. Counts from completed
HTTP responses are separate from aborted requests and WebSocket data. Latencies
are histogram-derived upper bounds, with an overflow notation for the final bucket.
A record older than three minutes is stale and exposes no numeric metrics, and
missing or malformed records do not become zeros. A fresh measured zero is
displayed as zero. The report is not subject to the unrelated Operations log
window; it always displays its own timestamped coverage.
