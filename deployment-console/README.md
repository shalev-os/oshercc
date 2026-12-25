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
