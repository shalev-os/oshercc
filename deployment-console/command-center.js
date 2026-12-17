const LIMIT = 5 * 60 * 1000;

export function snapshotFresh(value, now) {
  const age = now - Date.parse(value);
  return Number.isFinite(age) && age >= -60_000 && age <= LIMIT;
}

export function commandCenterModel(data, { stale = false, now = Date.now() } = {}) {
  if (!data) return { state: stale ? "stale" : "waiting", signals: [] };
  if (stale || !snapshotFresh(data.sampled, now)) return { state: "stale", signals: [] };
  const sites = Array.isArray(data.sites) ? data.sites : [];
  const signals = [];
  const add = (priority, title, next, href, label) => signals.push({ priority, title, next, href, label });
  for (const site of sites) {
    if (!site?.domain) continue;
    if (site.online === false) {
      add(0, `${site.domain} did not pass the availability check`,
        "Verify from another connection before assuming an outage.", "#sites-heading", "View sites");
    }
    if (site.failed === true) {
      add(1, `${site.domain} reported a failed deployment`,
        "Find the failed step and confirm which release is still serving.", "#operations-release-verification", "Verify release");
    }
  }
  const integrity = data.security?.integrity;
  if (integrity === "changes" || integrity === "failed") {
    add(1, integrity === "changes" ? "File integrity differences reported" : "The file integrity scan did not complete successfully",
      integrity === "changes" ? "Compare the changed entries with approved changes. Don’t accept a new baseline yet."
        : "Read the scan error; it does not establish whether the files changed.", "#security-heading", "Review security");
  }
  const disk = data.host?.disk;
  const diskPercent = Number.isFinite(disk?.total) && disk.total > 0 && Number.isFinite(disk.used) && disk.used >= 0
    ? Math.round(disk.used / disk.total * 100) : null;
  if (diskPercent !== null && diskPercent >= 85) {
    add(diskPercent >= 95 ? 0 : 2, `Root disk at ${diskPercent}%`,
      "Check available space before the next build. No cleanup runs from this panel.", "#host-heading", "View host");
  }
  if (sites.some(site => site?.timer === false && !site.manualDeploy && !site.sharedTimer)) {
    add(2, "At least one fallback timer is inactive",
      "Check the site's deployment schedule; this does not mean it is offline.", "#sites-heading", "View schedules");
  }
  const hasLogEvidence = snapshotFresh(data.eventsUpdated, now);
  if (!hasLogEvidence) {
    add(2, "Retained event evidence is stale or unavailable",
      "Look at collection time before drawing conclusions from the event log.", "#activity-heading", "View events");
  }
  return {
    state: "current", sampled: data.sampled, signals: signals.sort((a, b) => a.priority - b.priority),
    sites: sites.length, online: sites.filter(site => site?.online === true).length,
    unknown: sites.filter(site => typeof site?.online !== "boolean").length,
  };
}

const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const labels = ["Check first", "Review", "Watch"];
export function renderCommandCenter(panel, data, opts) {
  if (!panel || panel.hidden) return;
  const model = commandCenterModel(data, opts);
  const byField = field => panel.querySelector(`[data-command="${field}"]`);
  const signature = JSON.stringify(model);
  if (panel.dataset.renderKey === signature) return;
  const list = byField("signals");
  // Leave the active link in place during a background refresh.
  if (list.contains(panel.ownerDocument.activeElement)) return;
  panel.dataset.renderKey = signature;
  panel.dataset.state = model.state;
  byField("freshness").textContent = model.state === "current"
    ? `Status sample: ${date.format(new Date(model.sampled))}`
    : model.state === "waiting" ? "Waiting for live status" : "Live status is stale or unavailable";
  byField("headline").textContent = model.state !== "current"
    ? "Current conditions are unknown"
    : model.signals.length ? `${model.signals.length} ${model.signals.length === 1 ? "signal" : "signals"} to review`
      : "No priority signals in this sample";
  byField("impact").textContent = model.state === "current"
    ? (model.sites ? `${model.online}/${model.sites} sites reported online${model.unknown ? `; ${model.unknown} unknown` : ""}.`
      : "No site availability data in this sample.")
    : "Refresh before making decisions based on an earlier sample.";
  const doc = panel.ownerDocument;
  list.hidden = !model.signals.length;
  list.replaceChildren(...model.signals.map(signal => {
    const li = doc.createElement("li");
    li.className = "command-signal";
    const badge = doc.createElement("span");
    badge.className = "command-priority";
    badge.dataset.priority = String(signal.priority);
    badge.textContent = labels[signal.priority];
    const title = doc.createElement("strong");
    title.textContent = signal.title;
    const content = doc.createElement("div");
    const next = doc.createElement("p");
    next.textContent = signal.next;
    const link = doc.createElement("a");
    link.href = signal.href;
    link.textContent = signal.label;
    content.append(title, next);
    li.append(badge, content, link);
    return li;
  }));
}
