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
  "ssh-block": ["The SSH protection service recorded a temporary block.",
    "A blocked source is not evidence that an account was accessed.",
    "Review successful sign-ins and distinct source counts around the block before drawing conclusions."],
};

export function localExplanation(facts) {
  let parts = Object.hasOwn(explanations, facts.type) ? explanations[facts.type] : [
    "A " + facts.level + " event was recorded in " + facts.category + ".",
    "The selected event alone does not establish root cause or user impact.",
    "Open its event context and compare nearby events from the same source.",
  ];
  if (facts.type === "http-response") {
    const {status, ms} = facts;
    parts = [
      "The origin recorded HTTP " + status + (ms === null ? "." : " in " + ms + " ms."),
      status >= 500 ? "One request received a server error. This is evidence of a failed request, not necessarily a sitewide outage."
        : "This result describes one request. It does not establish overall availability.",
      "Compare status and latency across nearby requests and check whether a release or service event occurred at the same time.",
    ];
  }
  return {
    summary: parts[0], impact: parts[1], checks: parts[2],
    uncertainty: (facts.stale ? "Live telemetry is marked stale. Refresh before acting. " : "")
      + "The retained ±15-minute window contains " + facts.nearbyErrors + " other error events and "
      + facts.nearbyServerErrors + " other HTTP 5xx responses for this source. These counts can overlap; timing does not establish a cause.",
  };
}

export function validExplanation(value) {
  return value && ["summary", "impact", "checks", "uncertainty"].every(key =>
    typeof value[key] === "string" && value[key].trim().length > 0 && value[key].length <= 1200);
}
