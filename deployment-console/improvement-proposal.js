const privateHost = "deploy.osher.cc";
const maxSnapshotAge = 5 * 60000;
const freshCheckAge = 30 * 60000;
const sha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value) && value.length === 40;
const elapsed = (value, now) => now - Date.parse(value);

const preview = {
  status: "Demo only",
  evidenceLabel: "Sample evidence",
  snapshot: "Fictional example · no live timestamp",
  source: "Pilot preview · fictional example · no changes applied",
  title: "Show when a release was last verified",
  evidence: "Sample: Studio Portfolio is online, but its last verification is 28 minutes old.",
  limits: "This is an example only, not production telemetry or a test result.",
  suggestion: "Show the verification time next to the release; distinguish it from site uptime.",
};

export function releaseVerificationSuggestion(sites, events, updated, now = Date.now()) {
  const source = "Built-in recommendation · read-only · no changes applied";
  const snapshotAge = elapsed(updated, now);
  const iso = Number.isFinite(snapshotAge) ? new Date(updated).toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC") : null;
  const snapshot = !iso ? "Unavailable · no timestamp" : snapshotAge < -60000 ? `Clock mismatch · ${iso}` :
    snapshotAge > maxSnapshotAge ? `Stale · ${iso}` : `Fresh · ${iso}`;
  if (!Number.isFinite(snapshotAge) || snapshotAge < -60000 || snapshotAge > maxSnapshotAge) {
    return {
      source, snapshot, title: "Make release evidence freshness visible",
      evidence: !Number.isFinite(snapshotAge) ? "No release event snapshot timestamp is available."
        : snapshotAge < -60000 ? "The release event timestamp is ahead of this device’s clock."
        : "The retained release event snapshot is more than 5 minutes old.",
      limits: "The queue cannot judge current release verification from unavailable or stale evidence.",
      suggestion: "Show the log collection time next to verification and mark stale or unavailable evidence before drawing a conclusion.",
    };
  }
  const active = sites.filter(site => site?.online === true);
  if (!active.length) {
    return {
      source, snapshot, title: "Keep uptime separate from release verification",
      evidence: "The current status snapshot has no sites marked online to compare.",
      limits: "There is no online release in this sample to assess; this does not establish an outage.",
      suggestion: "Wait for an online site in a fresh snapshot before evaluating release evidence.",
    };
  }
  let recent = 0, older = 0;
  for (const site of active) {
    if (!sha(site.release) || typeof site.domain !== "string" || !site.domain) continue;
    let newest = -Infinity;
    for (const event of events) {
      if (event?.site !== site.domain || event.component !== "Deploy" || event.level !== "success"
        || event.details?.outcome !== "published" || event.details?.healthCheck !== "passed"
        || event.details?.commit !== site.release) continue;
      const age = elapsed(event.time, now);
      if (!Number.isFinite(age) || age < -60000 || Date.parse(event.time) > Date.parse(updated)) continue;
      newest = Math.max(newest, Date.parse(event.time));
    }
    if (newest === -Infinity) continue;
    if (now - newest > freshCheckAge) older++;
    else recent++;
  }
  const missing = active.length - recent - older;
  return {
    source, snapshot, title: "Show when each release was last verified",
    evidence: `Online sites in the snapshot: ${active.length}. Exact release publications with a passed check: ${recent} in the last 30 minutes, ${older} older; ${missing} without a matching retained record.`,
    limits: "A missing record does not prove a failed check. A passed publication check is historical and does not establish current health.",
    suggestion: "Show the last matching release check beside the current release. Label missing records “No matching verification retained”; keep uptime separate.",
  };
}

function display(panel, proposal) {
  const fields = { status: "Suggestion only", evidenceLabel: "Available evidence", ...proposal };
  for (const key of ["status", "source", "title", "evidenceLabel", "evidence", "snapshot", "limits", "suggestion"]) {
    const field = panel.querySelector(`[data-proposal="${key}"]`);
    if (field && field.textContent !== fields[key]) field.textContent = fields[key];
  }
}

export function showImprovementProposal({ hostname, search }, panel) {
  if (!panel) return false;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  const previewVisible = local && new URLSearchParams(search).get("pilot") === "improvements";
  const visible = hostname === privateHost || previewVisible;
  if (visible) display(panel, previewVisible ? preview : releaseVerificationSuggestion([], [], null));
  panel.hidden = !visible;
  return visible;
}

export function updateImprovementProposal({ hostname }, panel, sites, events, updated) {
  if (hostname !== privateHost || !panel || panel.hidden) return;
  display(panel, releaseVerificationSuggestion(sites, events, updated));
}
