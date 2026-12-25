import { backupStatus } from "./private-backup-status.js";
import { downloadFile } from "./download.js";

const primaryDomains = ["osher.cc", "deploy.osher.cc", "mazonhaosher.co.il"];
const maxPrimaryAge = 5 * 60_000;
const date = value => Number.isFinite(value) ? new Date(value).toISOString() : null;

export function continuityAssessment({ sites, sampled, available, standby } = {}, now = Date.now()) {
  const when = Date.parse(sampled);
  const fresh = available === true && Number.isFinite(when)
    && when <= now && now - when <= maxPrimaryAge;
  const primary = primaryDomains.map(domain => {
    const matches = Array.isArray(sites) ? sites.filter(row => row?.domain === domain) : [];
    const observed = fresh && matches.length === 1 && typeof matches[0].online === "boolean";
    return { domain, state: observed ? (matches[0].online ? "online" : "offline") : "unverified" };
  });
  const backup = backupStatus(standby, now);
  const observedCount = primary.filter(row => row.state !== "unverified").length;
  const onlineCount = primary.filter(row => row.state === "online").length;
  const offlineCount = observedCount - onlineCount;
  const next = offlineCount ? "Investigate the primary outage first. Do not switch traffic without a verified recovery drill."
    : backup.summary === "attention" ? "Inspect the standby tunnel, terminal and source sync separately."
    : observedCount !== primary.length || backup.summary !== "checks-confirmed"
      ? "Collect fresh primary and standby evidence before assessing recovery."
      : "Verify recovery archive retrieval and perform a controlled restore drill before considering failover.";
  return {
    schema: 1,
    assessed_at: date(now),
    primary_sample_at: fresh ? date(when) : null,
    primary,
    primary_summary: { online: onlineCount, observed: observedCount, total: primary.length },
    standby: {
      tunnel: backup.tunnel,
      tunnel_at: date(backup.tunnelAt),
      terminal: backup.terminal,
      terminal_at: date(backup.terminalAt),
      source_sync: backup.syncState,
      source_sync_at: date(backup.syncAt),
      source_sync_count: backup.count,
      checks: backup.summary,
    },
    recovery_archive: "unverified",
    restore_drill: "unverified",
    automatic_failover: "unverified",
    next,
  };
}

export function mountContinuity(hostname, container, { save = downloadFile } = {}) {
  if (hostname !== "deploy.osher.cc" || !container) return null;
  const section = document.createElement("section");
  section.id = "continuity-assessment";
  section.className = "card continuity-card";
  section.setAttribute("aria-labelledby", "continuity-heading");
  const create = (tag, text, parent = section) => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  create("h3", "Continuity assessment").id = "continuity-heading";
  create("p", "Independent checks do not establish restore or automatic failover.");
  const summary = create("p", "");
  summary.className = "continuity-summary";
  summary.setAttribute("role", "status");
  const list = create("dl", "");
  const cells = new Map();
  for (const label of [...primaryDomains, "Standby tunnel", "Standby terminal",
    "Source sync", "Recovery archive", "Restore drill", "Automatic failover"]) {
    const row = create("div", "", list);
    create("dt", label, row);
    cells.set(label, create("dd", "", row));
  }
  const next = create("p", "");
  next.className = "continuity-next";
  const exportButton = create("button", "Export assessment (JSON)");
  exportButton.type = "button";
  let current;
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const update = (input, now) => {
    current = continuityAssessment(input, now);
    const { online, observed, total } = current.primary_summary;
    set(summary, `Primary websites: ${online}/${total} verified online · ${observed}/${total} observed`);
    const state = value => ({
      online: "Verified online", offline: "Verified offline", complete: "Complete",
      incomplete: "Incomplete", stale: "Stale", unverified: "Unverified",
    })[value];
    const show = (label, value, count) => {
      const node = cells.get(label);
      set(node, state(value) + (count ? " · " + count : ""));
      node.dataset.tone = ["online", "complete"].includes(value) ? "ok"
        : ["offline", "incomplete"].includes(value) ? "error" : "warn";
    };
    current.primary.forEach(row => show(row.domain, row.state));
    show("Standby tunnel", current.standby.tunnel);
    show("Standby terminal", current.standby.terminal);
    show("Source sync", current.standby.source_sync, current.standby.source_sync_count);
    show("Recovery archive", current.recovery_archive);
    show("Restore drill", current.restore_drill);
    show("Automatic failover", current.automatic_failover);
    set(next, current.next);
  };
  exportButton.addEventListener("click", () => save(
    JSON.stringify(current, null, 2),
    "application/json",
    "osher-continuity-assessment.json",
  ));
  container.append(section);
  update();
  return { section, update };
}
