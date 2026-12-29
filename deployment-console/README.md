# Osher Deployment Console

An interactive demo of the private dashboard that monitors the Linux and Nginx deployments behind osher.cc and mazonhaosher.co.il.

- Inspect release health, deployed commits, Actions signals, and fallback timer status.
- Track the deployment console itself alongside the public websites.
- See the next scheduled fallback check with a live countdown and actual build state.
- Review sensor health and the last 24 hours of SSH blocks, configuration changes, and integrity warnings. The server correlates Fail2ban blocks when three or more distinct SSH sources are blocked in the same 15-minute UTC window.
- Inspect host uptime, CPU load, memory, swap, and disk usage.
- Set the refresh rate to 5–60 seconds or 10–60 minutes.
- Filter the event log with visible time shortcuts for 1 hour, 24 hours, 48 hours, 7 days, 14 days, or all retained events, or use source, severity, and search filters. The six-bucket activity chart and severity counts follow the active filters. Read structured event details, open each event as JSON, or export the filtered set as JSON or Excel-compatible CSV.
- Browse five compact event rows by default. Choose 5, 10, 25, or 50, load more or collapse the list, and open a row to inspect its details.
- Inspect recent origin page loads with source IP, HTTP status, origin response time, response bytes, and protocol. Records omit full URLs and browser identifiers. The demo uses documentation-only sample IPs.
- Use live shortcuts for builds, rollbacks, integrity alerts, and page loads.
- Browse up to 14 days of retained events, capped at 1,250 page loads, 1,250 deployment and integrity events, and 1,250 host events. The activity chart shows the last 24 hours.
- Inspect systemd service jobs, host service warnings, and kernel alerts as structured events.
- Switch between a healthy release, an active deployment, a rollback, and an integrity alert.

The Operations workspace lets you scope the retained log by source and look-back window and provides ten workflows:

- Verify each serving commit against its recorded publish health check.
- Browse release history, rollbacks, and CI deferrals in dedicated views with links into the event investigation timeline.
- Compare build duration percentiles, HTTP status classes and 5xx rates, and origin latency percentiles by site.
- Track latest, peak, and change for up to 120 host samples collected while the page is open.
- Triage warnings and errors and mark or reopen incidents during the current page session.
- Copy a handoff report with release evidence, incident counts, and aggregate traffic metrics.

Reliability insights follows the source and history controls in the Operations workspace:

- Compare retained request volume, 5xx rate, origin latency, and incident volume with the preceding window.
- Inspect page performance, exact HTTP status codes, and requests that exceed a selectable latency threshold.
- Estimate the remaining 5xx error budget against a selectable non-5xx target using retained responses.
- Review publish cadence, recurring build failures, repeated incidents, and the age of each telemetry feed.
- Download the displayed insights as JSON with scope and thresholds. The export omits client IPs and incident messages.

Use the Reliability investigation demo scenario to explore slow requests, build failures, and recurring incidents.

The Report explorer offers 70 reports across release delivery, builds and dependencies, HTTP outcomes, response performance, security and integrity, host services, and telemetry coverage. Search the catalog or filter by category, then use the Operations source and history controls to scope the report. Results show grouped event counts and, where a measurement is available, the sample count, average, nearest-rank P95, and maximum. Open the latest matching events in the investigation timeline or download the complete aggregate summary as JSON with the report window and collection time. Summary exports omit raw events, messages, and client IPs.

The console and demo use the same frontend files. On the deployment hostname the frontend reads the protected status API. On the portfolio it loads browser-local sample data with no requests to production. The public status API path returns 404.

The portfolio's CI tests both modes. The portfolio deployment publishes the public demo. The authenticated dashboard has its own release and can be published manually after validation on `main`. Vite includes content hashes in the asset names so an HTML release can request its exact assets through the CDN.

Open [the public demo](https://osher.cc/deployment-console/) or serve this directory with a static HTTP server.

### Improvement-queue pilot

With the local dev server running, open
`http://127.0.0.1:8080/deployment-console/?pilot=improvements`.
The explicit loopback preview shows a fictional example. The authenticated console
under Operations instead calculates one read-only recommendation from its existing
status and retained event snapshots. It counts only exact matches to a current
release with a recorded passing publication check. Missing or stale evidence is
not a failed verification. The ordinary public demo leaves the queue empty and
hidden. The panel makes no extra requests and has no approval or deployment actions.

### Private command center

- Command center collects priority signals with a first check and a direct link.
  A failed deployment is separate from a failed availability check. If status is
  older than five minutes or a refresh fails, the overview does not present it
  as current.
- Release readiness shows both the reported release and its publication proof,
  when there is a matching retained record. A historical check is not uptime.
- Select **Track case** on an incident to make a private, browser-local case.
  Cases survive reloads in that profile, do not sync between devices, and can
  be searched, completed, copied, or deleted. Handoffs contain the operator's
  notes, not the source logs; do not add secrets or personal data to notes.

These features consume existing snapshots and add no API/AI requests. The
public demo does not mount them or read their local storage.

### Deployment progress

The private console displays separate live cards for active attempts and recent
recorded outcomes. Status polling and the existing event stream are reused;
the timer counting down to the next automatic check is not deployment progress.
An elapsed time is exact only when the host reports the attempt's start; otherwise
the browser can show a lower bound since it first saw the attempt running. The
progress bar is the count of verified milestones: deployment started, build
observed, asset build completed, and matching release published and checked.
A remaining-time range needs five comparable recorded successes for the same
site and is hidden when status is stale or the run has exceeded the range.
The step descriptions use allowlisted observations, not process arguments.

**Server prerequisite for full telemetry:** install the updated
`scripts/collect-deployment-events.py` at the existing production collector's
script path using its normal maintenance procedure. The portfolio/frontend
deployment does not install this file. Confirm the runner can read the allowlisted
systemd units and the private status snapshot receives current lifecycle events.
Keep the existing service identity, job schedule and Cloudflare Access rules.
The frontend can show limited status with the older collector; it will not
substitute the next fallback timer for time remaining.

### Continuity assessment (private dashboard only)

- The backup card shows independent authenticated tunnel, terminal and source
  synchronization observations with UTC timestamps. An expired observation
  is explicitly historical, not verified online/offline.
- Continuity assessment identifies which of the three monitored websites have
  fresh observations; missing, duplicate or stale data remains unverified.
  It distinguishes these primary checks from standby checks.
- Archive recovery, controlled restore and automatic failover are always shown
  as unverified until separate evidence is available; source synchronization
  alone proves none of them.
- Export the evidence only as a compact local JSON assessment, containing no
  traffic logs, credentials or raw event payloads. No additional network or
  AI calls, commands, or routing changes occur.
- If the live status API fails or its sample ages out, primary site badges
  revert to unverified while the last observation remains available. Recovery
  to a fresh response restores the current cards. Independent terminal and AI
  evidence follows its own freshness rules.

### Operations Insights (private only)

The workbench is mounted only on the authenticated dashboard host, consumes
the existing status and retained-event snapshots, and makes no additional network
or AI calls. Its scope controls are browser-local; save, restore or reset only
filter preferences. It never copies raw messages, request data, client IPs,
credentials or casebook notes. Exports are local aggregate JSON and CSV.

Ten analytical views distinguish status/log freshness; invalid, duplicate, unknown
and out-of-window rows; equal UTC time buckets; source/category/severity breakdown;
comparable preceding windows; HTTP response/latency evidence; grouped retained
warning/error observations; current exact serving release versus historical
publication proof; session-only host resource samples; and evidence-aware review
suggestions. No retained records is not proof of normal operation. HTTP 5xx share
is not uptime. Incident grouping is not causal attribution. Host trends are
observations rather than forecasts. Standby/restore/failover remain covered by
the separate continuity assessment.

The 100 numbered acceptance checks run via
`node scripts/check-operations-insights.mjs` and also through the production-mode
fixture in `node scripts/check-deployment-console.mjs --live`. They test the model,
privacy-safe output, native scope controls, DOM mounting and local export
operations; the existing demo test continues to verify separation from production.

### Dashboard evidence and interaction guardrails (2026-12-29)

The build now validates the live site/status envelope before replacing the last
known sample, including exact owner-domain/repository links, sane timestamps,
unique site identities, numeric host metrics, and recognized sensor states.
Event collections are independently validated, bounded, and applied only in
collection order. A malformed collection does not erase retained events or
claim current incident coverage; a malformed status response does not erase the
last known status. A matching timestamp from HTTP polling cannot replace a
stream frame already accepted for that collection.

On a connection failure, site status, host values, sensor state, operations
handoff and schedules visibly acknowledge that they are unverified. The manual
Refresh status action is read-only, and one in-flight request at a time is
allowed. After an offline transition, late responses cannot restore stale
status; WebSocket reconnection runs with bounded backoff and explicit stream
state. No new server mutation API or model request is introduced.

The event log displays independently removable active-filter chips, freezes an
absolute chart range while selected, and preserves neighboring buckets instead
of resizing the whole chart to the selected bucket. Controls and keyboard focus
remain usable during refresh and pagination; the skip link and disclosure
relationships improve keyboard and assistive-technology navigation. Raw exports
are labeled as potentially containing private identifiers, and CSV cells are
protected against spreadsheet formula prefixes after whitespace/control bytes.
Event context and operations table actions fit together when space permits;
phone button targets remain 44px. These changes do not alter any other site's
code, credentials, system configuration, or backup behavior.

Regression coverage: `node scripts/check-deployment-console.mjs` (sample)
 and `node scripts/check-deployment-console.mjs --live` (production-shaped
 fixtures, no production calls); `node scripts/check-dashboard-responsive.mjs`
 (Chrome at 10 viewport/theme combinations, five demo scenarios per
 combination); and `vitest run src/test/github-build-status.test.ts`.

### Event workbench (follow-on candidate)

Search accepts combined words, quoted phrases, negative terms, source/category/
severity/message/commit/IP fields, HTTP outcome codes or families, and explicit
UTC dates. Invalid structured queries are explained rather than silently
matching all records. Repeated filtering uses a per-row in-memory search index;
search terms never leave the page. HTTP-family and latency filters independently
identify missing measurements, include routine page loads when scoped to HTTP,
and can be removed independently in the active-filter strip.

The user can explicitly save/restore/forget a validated view in tab-session
storage. Only allowlisted scope preferences are stored: no search strings,
addresses, commits, timestamps, raw records, related filters or investigation
selections. Pins remain only in page memory and are bounded to 200. Clearing
pins has a session-only undo; two distinct pins can be compared for relative
elapsed time, shared dimensions, severity and HTTP/latency observations, without
inventing causation. Copies contain aggregate comparisons/counts, not raw
messages, addresses or identifiers. An optional bounded 100-row expansion
reduces repetitive paging. Raw exports remain separate and user-triggered.

### Report exploration and evidence coverage (third candidate)

The report explorer supports multiword title/category matching, previous/next
navigation with a current position, and explicit favorites stored only as
validated catalog IDs in the current browser. Favorites-only browsing and reset
are independent of the selected operational source. Standard report groups may
be sorted by count, source/group label, or measured P95 and expanded, along with
matching events, to a bounded 50-row preview. The existing JSON export retains
all groups; the new CSV carries the same grouped evidence with safe cell quoting
and collection metadata. Copy counts deliberately excludes source, group, and
message labels. Independent private-service reports retain their specialized
aggregate exports instead of inventing log counts.

Operations, report rows and reliability share an explicit local/UTC time display
choice and six-/48-hour history options. Unverified collection status is labeled
in scopes and export metadata. Origin traffic reports show measured HTTP-status
and latency denominators, with sparse site-P95 warnings, and reliability error
budget summaries distinguish a small retained sample from service uptime.
Window comparisons identify exact UTC bounds.

Keyboard users can focus horizontal-overflow table regions with an associated
accessible label; the main navigation exposes its selected section and updates
on history changes while preserving native fragment scrolling. Report controls
stay enabled through regular refreshes when their evidence has not disappeared.

### Session change ledger and stable refreshes (fourth candidate)

The collapsed session-change ledger records new observed transitions after a
valid baseline, rather than counting the initial sample as an incident. Site
availability, release revisions, deployment activity and timer status, security
sensors, host resource thresholds and evidence coverage are independent signals.
Missing/invalid evidence is explicitly a coverage gap rather than an outage.
Independent AI and terminal evidence remains separate from origin status.
Out-of-order samples are ignored, the ledger retains at most 60 transitions,
and review/undo and source/kind/unreviewed filters stay local to the page.
The copy/JSON controls export aggregate counts only; they do not send data,
retain sensitive names, digests or raw logs, or automate any recovery.

Identical accepted snapshots preserve event identities and leave unchanged event
rows, cards, chart/filter controls and operations tables in place. This prevents
unnecessary replacement of focused controls and selected text on periodic
refresh. New freshness problems and changed evidence still update promptly.

### Independent evidence and host headroom (fifth candidate)

Release readiness now labels previously observed online/offline values as
unverified during a stale status feed, and does not treat a rejected event feed
as current publication proof merely because its last timestamp is recent.
Monitoring coverage independently reflects status and event freshness,
including retained Lynis audit results. A transition to stale evidence updates
these consumers immediately, even if no new network response arrives.
Host health shows 5- and 15-minute load averages, per-core load (not CPU
utilization), explicit measured percentages and remaining memory/swap/disk
capacity, and textual elevated/critical pressure labels at 85/95%. An
unconfigured resource is not represented as measured zero usage.

### In-page workspace navigation and layout (sixth candidate)

The dashboard has a fixed-destination search dialog: search by section or
category, scope by group, pin up to eight known IDs for the tab, and revisit the
last five destinations in memory. Alt+J opens the dialog outside text-editing
controls; Enter follows the first match. Jumping to a nested analytics target
expands its containing panel, updates the fragment and focuses the destination.
The dialog never accepts arbitrary URLs, scripts or commands.

The layout tools expand/collapse only the selected Operations or Reliability
analytics panels, excluding the urgent triage and attention/security panels.
Changes can be undone, defaults restored, and a chosen layout explicitly saved
and restored for the browser tab. Only allowlisted IDs are put into session
storage; queries, recent destinations and all evidence stay out of storage.
No monitoring, preferences on other devices, deployment, or server state is
changed by these controls.

### Compact default presentation (separate follow-up candidate)

The default dashboard keeps production summary, critical attention and urgent
review links, the actual sites list, event search, active filters, and recent
evidence immediately visible. Release progress and each site's deployment
details have explicit disclosure controls. Secondary event controls move into
More filters and tools. Advanced tools groups private interfaces/readiness,
monitoring/host details, and analytics/reports below the core view. All original
IDs, data sources, actions, and permission boundaries remain; analytics continue
to receive data while folded. Native in-page links and back/forward expose the
necessary enclosing details; the workspace shortcut restores keyboard focus
even when its launcher is not displayed. No server, deployment, API or site
behavior is changed by this presentation update.
