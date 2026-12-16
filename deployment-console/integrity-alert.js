const minute = 60000;
const scanWindow = 5 * minute;
const relatedReleaseWindow = 60 * minute;
const timeOf = event => Date.parse(event.time);
const validCount = value => Number.isSafeInteger(value) && value > 0;
const dateInUtc = value => new Date(value).toISOString().slice(0, 19).replace("T", " ") + " UTC";

function currentDeploymentProof(event, scan, snapshot, age, live) {
  const proof = event?.details?.deploymentProof;
  // The five-minute event window is useful for review, but cannot bind proof to the scan.
  const second = value => Math.floor(value / 1000);
  if (!live || !Number.isFinite(age) || age < -minute || age > scanWindow
    || second(timeOf(event ?? {})) !== second(scan) || second(snapshot) < second(scan)
    || !proof || Array.isArray(proof) || proof.status !== "verified" || proof.source !== "validated-deployment"
    || typeof proof.commit !== "string" || proof.commit.length !== 40 || !/^[0-9a-f]+$/.test(proof.commit)
    || !validCount(proof.verifiedFiles) || !["dot", "unknown"].includes(proof.actor)) return null;
  return proof;
}

export function integrityAlertEvidence(sites, security, events, live, updated, now = Date.now()) {
  const scan = Date.parse(security.lastScan);
  const findings = events.filter(event => event.component === "AIDE" && event.site === "server"
    && Number.isFinite(timeOf(event)) && (event.details?.baseline === "changed" || validCount(event.details?.entries)))
    .sort((a, b) => timeOf(b) - timeOf(a));
  const candidates = Number.isFinite(scan)
    ? findings.filter(event => Math.abs(timeOf(event) - scan) <= scanWindow)
      .sort((a, b) => Math.abs(timeOf(a) - scan) - Math.abs(timeOf(b) - scan))
    : [];
  const primary = candidates[0];
  // Select a finding with count only if it shares the latest finding's scan invocation,
  // or was recorded within the same five-second reporting burst without invocation IDs.
  const sameReport = event => {
    const target = primary?.details?.invocationId;
    const source = event.details?.invocationId;
    return target || source ? Boolean(target && target === source) : Math.abs(timeOf(event) - timeOf(primary)) <= 5000;
  };
  const event = primary ? candidates.find(item => validCount(item.details?.entries) && sameReport(item)) ?? primary : null;
  const count = event?.details?.entries;
  const change = event?.details?.change;
  const description = validCount(count)
    ? `The scan recorded ${count} ${["added", "removed", "changed"].includes(change) ? change + " " : ""}${count === 1 ? "entry" : "entries"} in this finding. File names and contents are not available here.`
    : "The scan reported a difference from its recorded baseline. This dashboard does not show the affected files or a verified count.";
  const when = Number.isFinite(scan) ? "Latest scan: " + dateInUtc(scan) + "." : "Scan time is not available.";
  const eventTime = event ? " Matching AIDE event near the scan: " + dateInUtc(timeOf(event)) + "." : " No matching AIDE event is retained near the scan.";
  const snapshot = Date.parse(updated);
  const age = Number.isFinite(snapshot) ? now - snapshot : NaN;
  const source = !live ? " Sample data." : !Number.isFinite(age) || age < -minute
    ? " Log snapshot freshness is unknown."
    : age > scanWindow ? " The retained log snapshot is over 5 minutes old." : "";
  const proof = currentDeploymentProof(event, scan, snapshot, age, live && security.integrity === "changes");
  const verification = proof
    ? `Matches a verified deployment · ${proof.commit.slice(0, 12)} · ${proof.verifiedFiles} verified ${proof.verifiedFiles === 1 ? "file" : "files"}.${proof.actor === "dot" ? " Deployed by Dot." : ""}`
    : "Not verified for this scan. A nearby release alone is not proof.";
  const detection = event ? timeOf(event) : scan;
  const hasPublication = Number.isFinite(detection) && events.some(item => item.component === "Deploy"
    && item.details?.outcome === "published" && timeOf(item) <= detection && detection - timeOf(item) <= relatedReleaseWindow);
  const relation = hasPublication
    ? "A publication was recorded in the hour before detection. Timing alone does not tie it to the changed files."
    : Number.isFinite(detection)
      ? "No publication was found in the retained hour before detection. Missing log evidence does not rule out an approved change."
      : "Without a detection time, the dashboard cannot compare this finding with deployment history.";
  const online = sites.filter(site => site.online).length;
  return {
    event,
    changed: description,
    verification,
    deploymentVerified: Boolean(proof),
    when: when + eventTime + source,
    impact: (sites.length ? `Latest ${live ? "" : "sample "}status: ${online}/${sites.length} monitored sites reported online. ` : "")
      + "Integrity changes alone do not establish a user-facing outage or a compromise.",
    checks: relation + " Compare the reported files locally with the trusted release and approved changes. Investigate unexplained differences before accepting any new baseline.",
  };
}
