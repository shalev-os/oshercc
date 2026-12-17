// Only controlled labels and bounded numbers cross the model boundary.
// Never forward an event message, hostname, raw log, path, IP or identifier.
export function explanationFacts(event, events, stale = false) {
  const d = event.details || {};
  const components = { Deploy: "deploy", Build: "build", "GitHub Actions": "ci",
    Visits: "http", AIDE: "integrity", Fail2ban: "ssh", Auditd: "audit",
    SOC: "security", Systemd: "service", "Host services": "service", Kernel: "kernel" };
  const category = Object.hasOwn(components, event.component) ? components[event.component] : "other";
  const level = ["error", "warning", "success", "info"].includes(event.level) ? event.level : "info";
  const status = Number.isInteger(d.httpStatus) && d.httpStatus >= 100 && d.httpStatus <= 599 ? d.httpStatus : null;
  const ms = Number.isFinite(d.originResponseMs) && d.originResponseMs >= 0 && d.originResponseMs <= 120000
    ? Math.round(d.originResponseMs) : null;
  const type = d.rollback === "failed" ? "rollback-failed"
    : d.rollback === "restored" ? "rollback-restored"
    : d.healthCheck === "failed" ? "health-check-failed"
    : category === "deploy" && d.outcome === "published" ? "published"
    : category === "build" && d.resource === "memory" ? "build-memory"
    : category === "build" && (d.resource === "disk" || d.error === "ENOSPC") ? "build-disk"
    : d.outcome === "deferred" ? "ci-deferred"
    : category === "build" && d.outcome === "built" ? "build-complete"
    : category === "integrity" && (d.baseline === "changed" || d.entries > 0) ? "integrity-diff"
    : category === "integrity" && d.baseline === "matched" ? "integrity-clean"
    : category === "ssh" && d.action === "blocked" ? "ssh-block"
    : category === "http" && status !== null ? "http-response" : "unclassified";
  let nearbyErrors = 0;
  let nearbyServerErrors = 0;
  const center = Date.parse(event.time);
  for (const other of events) {
    if (other === event || other.site !== event.site || !Number.isFinite(center)
      || !(Math.abs(Date.parse(other.time) - center) <= 900000)) continue;
    if (other.level === "error") nearbyErrors++;
    const code = other.details?.httpStatus;
    if (Number.isInteger(code) && code >= 500 && code <= 599) nearbyServerErrors++;
  }
  return { category, type, level, status, ms, nearbyErrors: Math.min(999, nearbyErrors),
    nearbyServerErrors: Math.min(999, nearbyServerErrors), stale: Boolean(stale) };
}

const eventWindow = 15 * 60000;
const snapshotMaxAge = 5 * 60000;
const quantity = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const statusCode = entry => {
  const code = entry.details?.httpStatus;
  return entry.component === "Visits" && Number.isInteger(code) && code >= 100 && code <= 599 ? code : null;
};

// Local-only context. Do not attach this object to the AI request.
export function localEvidence(event, events, { live, stale, updated, now = Date.now() }) {
  const center = Date.parse(event.time);
  const collected = Date.parse(updated);
  const age = now - collected;
  let freshness = live ? "Live log snapshot time unavailable." : "Sample log snapshot (simulated).";
  let refreshFirst = false;
  if (live) {
    refreshFirst = stale || !Number.isFinite(age) || age > snapshotMaxAge || age < -60000;
    if (Number.isFinite(collected)) {
      const time = new Date(collected).toISOString().slice(0, 19).replace("T", " ") + " UTC";
      freshness = age < -60000 ? "Live log snapshot time is ahead of this device; timing is uncertain."
        : stale ? "Live connection is stale. Last log snapshot: " + time + "."
        : age > snapshotMaxAge ? "Live log snapshot is over 5 minutes old. Last collected: " + time + "."
        : "Live log snapshot collected at " + time + ".";
    } else if (stale) freshness = "Live connection is stale and the last snapshot time is unavailable.";
  }
  let records = 0, requests = 0, serverErrors = 0;
  if (event.site && Number.isFinite(center)) {
    for (const entry of events) {
      if (entry.site !== event.site || !(Math.abs(Date.parse(entry.time) - center) <= eventWindow)) continue;
      records++;
      const code = statusCode(entry);
      if (code !== null) requests++;
      if (code >= 500) serverErrors++;
    }
  }
  const d = event.details || {};
  const action = ["start", "stop", "restart", "reload"].includes(d.jobType) ? d.jobType : null;
  const type = event.component === "Systemd" && action
    ? (d.jobResult === "done" ? "service-done" : event.level === "error" ? "service-failed" : "")
    : event.component === "Fail2ban" && d.action === "unblocked" ? "ssh-unblock"
    : event.component === "SOC" ? "security-alert"
    : event.component === "Auditd" ? "audit-record"
    : event.component === "Kernel" ? "kernel-alert"
    : event.component === "Host services" ? "service-alert"
    : event.component === "GitHub Actions" && d.phase === "accepted" ? "ci-accepted"
    : event.component === "GitHub Actions" && d.phase === "failed" ? "ci-failed" : "";
  return { type, action, freshness, refreshFirst, records, requests, serverErrors, eventTimed: Number.isFinite(center) && Boolean(event.site) };
}

const explanations = {
  "rollback-failed": ["The deployment reported that it could not restore the previous release.",
    "The record does not establish which release is serving requests now.",
    "Check the version and readiness responses, then review the deployment journal from the failed attempt."],
  "rollback-restored": ["The candidate failed a health check and the deployer reported restoring the previous release.",
    "The candidate did not pass verification. This record does not show whether users saw a failure during the switch.",
    "Confirm the previous release is serving and compare the failed readiness result with the deployment journal."],
  "health-check-failed": ["A candidate failed a readiness check.", "The event does not verify user impact or whether rollback completed.",
    "Check the next release and rollback events and compare the current readiness result."],
  published: ["The deployer marked a release as published.",
    "This event confirms publication at that point, not that every route is currently healthy.",
    "Verify current readiness and compare error rates before and after the release."],
  "build-memory": ["The build was terminated after hitting a memory limit.",
    "The candidate may not have been built. A build failure does not establish a live outage.",
    "Compare build memory, available RAM and swap, and concurrent builds; verify the current release before retrying."],
  "build-disk": ["The build reported insufficient disk space.",
    "The candidate build may be incomplete. This event does not show that the live release changed.",
    "Check available space and inodes, then identify disposable build artifacts before removing anything."],
  "ci-deferred": ["The deployer deferred a candidate while waiting for validation.",
    "This is not itself a failed deployment or an outage.",
    "Check the CI result for the same commit and whether the next timer picked it up."],
  "build-complete": ["The build step completed.", "A successful build is not proof the release reached production.",
    "Look for the separate health check and publication events."],
  "integrity-diff": ["The integrity monitor detected a difference from its recorded baseline.",
    "The change may be planned or unexpected. The alert alone does not prove compromise.",
    "Compare the changed files with a trusted release and recent approved changes. Do not accept a new baseline before review."],
  "integrity-clean": ["The scan matched the baseline for the files it checked.",
    "This does not rule out unrelated issues or changes outside the scan scope.",
    "Check scan freshness and scope if investigating an incident."],
  "ci-accepted": ["The deployment service accepted a CI notification.",
    "Acceptance confirms receipt only. No build, publication or user-facing change is confirmed.",
    "Find the next build or deploy event and verify its result."],
  "ci-failed": ["The CI notification service reported a failure.",
    "An automatic deployment may have been delayed. Live service impact is not established.",
    "Check whether the validation passed and whether the same release was picked up later."],
  "security-alert": ["The security monitor reported a condition that needs review.",
    "The alert does not establish unauthorized access or service impact.",
    "Check related successful sign-ins and approved activity around the alert; escalate if they are unexplained."],
  "audit-record": ["The audit log recorded a system activity.",
    "The record alone does not establish whether the activity was approved or interrupted service.",
    "Compare the event time with approved changes and check the relevant service’s health."],
  "kernel-alert": ["The kernel logged a warning or error.",
    "The affected processes and any live service impact are not established by this record alone.",
    "Check current host and service health; then compare resource pressure around the event."],
  "service-alert": ["A host service logged a warning or error.",
    "The alert does not show whether the service stopped or whether users were affected.",
    "Check current service health, then look for a later recovery or failure event."],
  "ssh-unblock": ["The SSH protection service lifted or expired an earlier block.",
    "This change does not establish a successful sign-in or service interruption.",
    "Compare recent successful sign-ins with approved access; check for repeated blocks if needed."],
  "ssh-block": ["The SSH protection service recorded a temporary block.",
    "A blocked source is not evidence that an account was accessed.",
    "Review successful sign-ins and distinct source counts around the block before drawing conclusions."],
};

export function localExplanation(facts, evidence) {
  const type = facts.type === "unclassified" && evidence.type ? evidence.type : facts.type;
  let parts = Object.hasOwn(explanations, type) ? explanations[type] : [
    "A " + facts.level + " event was recorded in " + facts.category + ".",
    "Impact unknown. The selected event alone does not establish root cause or user impact.",
    "Compare the nearest events from the same source and look for a health check or recovery result.",
  ];
  if (type === "service-done" || type === "service-failed") {
    const failure = type === "service-failed";
    parts = [
      "The service manager reported that the " + evidence.action + (failure ? " failed." : " completed."),
      failure ? "The requested service operation failed. The service’s current state and user impact are not confirmed."
        : "The operation completed, but this is not a check of current availability.",
      "Check the service’s current health. If it is unhealthy, compare its latest start or restart result with this event.",
    ];
  }
  if (type === "http-response") {
    const { status, ms } = facts;
    parts = [
      "The origin recorded HTTP " + status + (ms === null ? "." : " with " + ms + " ms origin latency."),
      status >= 500 ? "Measured: one request received a server error. Overall availability is unknown."
        : status >= 400 ? "Measured: one request received an HTTP 4xx response. The reason and overall availability are unknown."
        : status >= 300 ? "Measured: one request received a redirect or cache-related status. The final page result is unknown."
        : status >= 200 ? "Measured: one request received a successful response. Overall availability is unknown."
        : "Measured: one informational response was recorded. The final request result is unknown.",
      status >= 500 ? "Check current readiness, then look for repeated 5xx responses around the event."
        : status >= 400 ? "Check whether the same status repeats for the affected route before treating it as an outage."
        : "If investigating a problem, compare nearby status codes and latency instead of relying on one response.",
    ];
  }
  const coverage = !evidence.eventTimed ? "Comparison unavailable: event time or source is missing."
    : evidence.requests ? `Same source, ±15 min: ${evidence.serverErrors} of ${quantity(evidence.requests, "retained HTTP response")} returned 5xx. This is not a sitewide error rate.`
    : evidence.records ? `Same source, ±15 min: ${quantity(evidence.records, "retained event")} and no HTTP response records. Traffic impact cannot be measured here.`
    : "Same source, ±15 min: no retained records available. This does not rule out other failures.";
  return {
    summary: parts[0], impact: parts[1],
    checks: (evidence.refreshFirst ? "Wait for a fresh dashboard sample before relying on this snapshot. Then: " : "First: ") + parts[2],
    uncertainty: evidence.freshness + " " + coverage,
  };
}

export function validExplanation(value) {
  return value && ["summary", "impact", "checks", "uncertainty"].every(key =>
    typeof value[key] === "string" && value[key].trim().length > 0 && value[key].length <= 1200);
}
