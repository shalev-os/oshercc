const minute = 60000;
const validSnapshot = (time, now) => {
  const stamp = Date.parse(time);
  return stamp <= now + minute && stamp >= now - 5 * minute;
};
const count = value => Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000 ? value : null;
const timeLabel = time => new Date(time).toLocaleString(undefined, {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
export function monitoringCoverage({ security, statusAt, eventsAt, events = [], unavailable, logUnavailable = false, now = Date.now() }) {
  const live = !unavailable && validSnapshot(statusAt, now);
  const logLive = !logUnavailable && validSnapshot(eventsAt, now);
  const latest = new Map();
  for (const row of events) {
    if (!["server", "host"].includes(row?.site)) continue;
    const time = Date.parse(row.time);
    if (!(time <= now && time <= Date.parse(eventsAt))) continue;
    if (time > (latest.get(row.component)?.time ?? 0)) latest.set(row.component, { time, details: row.details ?? {} });
  }
  const sources = [
    { title: "Auditd", category: "Auditd", enabled: security?.auditActive,
      note: count(security?.audit?.lost) > 0 ? `${security.audit.lost} lost audit events reported. Check collection before relying on coverage.` : "Tracks protected configuration changes.",
      warning: count(security?.audit?.lost) > 0 },
    { title: "Fail2Ban", category: "Fail2ban", enabled: security?.fail2ban, note: "Blocks repeated SSH failures in the configured jail." },
    { title: "AIDE", category: "AIDE", enabled: security?.integrityTimer,
      note: security?.integrity === "changes" ? "Changes reported. Compare them with approved work before accepting a baseline."
        : security?.integrity === "failed" ? "The last integrity scan failed." : "Compares files with the recorded baseline.",
      warning: ["changes", "failed"].includes(security?.integrity) },
  ];
  const rows = sources.map(source => {
    const event = latest.get(source.category);
    const fact = !live || typeof source.enabled !== "boolean" ? "Unverified"
      : !source.enabled ? "Inactive" : source.warning ? "Needs review" : "Active";
    return { ...source, fact,
      tone: fact === "Active" ? "ok" : fact === "Inactive" ? "error" : "warn",
      note: live ? source.note : "Current service state is not confirmed.",
      observed: event ? `${logLive ? "Last retained event" : "Historical event"}: ${timeLabel(event.time)}` : "No matching event retained",
      hasEvent: Boolean(event) };
  });
  const scan = latest.get("Lynis");
  const warningCount = count(scan?.details.warningCount);
  const suggestionCount = count(scan?.details.suggestionCount);
  const hardeningIndex = count(scan?.details.hardeningIndex);
  if (scan && warningCount !== null && suggestionCount !== null && hardeningIndex !== null && hardeningIndex <= 100) {
    const old = now - scan.time > 8 * 24 * 60 * minute;
    rows.push({ title: "Lynis hardening audit", category: "Lynis", hasEvent: true,
      fact: old || !logLive ? "Historical scan" : warningCount ? "Needs review" : "Scan complete",
      tone: old || !logLive || warningCount ? "warn" : "ok",
      note: `${warningCount} warnings · ${suggestionCount} suggestions · Hardening index ${hardeningIndex}/100`,
      observed: "Last completed audit: " + timeLabel(scan.time) });
  }
  return { caption: live ? logLive ? "Service status and event feed are current" : "Service status current; event feed unverified"
    : logLive ? "Current sensor state unverified; event feed current" : "Current sensor state and event feed unverified", rows };
}

export function renderMonitoringCoverage(panel, model, onReview) {
  const list = panel.querySelector("#coverage-list");
  const caption = panel.querySelector("#coverage-freshness");
  if (caption.textContent !== model.caption) caption.textContent = model.caption;
  const fingerprint = JSON.stringify(model.rows);
  if (list.dataset.fingerprint === fingerprint) return;
  const doc = panel.ownerDocument;
  const focused = list.contains(doc.activeElement) ? doc.activeElement.dataset.coverageCategory : null;
  const make = (name, text, className) => {
    const node = doc.createElement(name);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  list.replaceChildren(...model.rows.map(item => {
    const article = make("article", "", "coverage-card");
    const title = make("h4", item.title);
    const badge = make("span", item.fact, "badge");
    badge.dataset.tone = item.tone;
    article.append(title, badge, make("p", item.note), make("p", item.observed));
    if (item.hasEvent) {
      const button = make("button", "Review events");
      button.type = "button";
      button.dataset.coverageCategory = item.category;
      button.setAttribute("aria-label", "Review " + item.title + " events");
      button.addEventListener("click", () => onReview(item.category));
      article.append(button);
    }
    return article;
  }));
  if (focused) [...list.querySelectorAll("button")].find(button => button.dataset.coverageCategory === focused)?.focus();
  list.dataset.fingerprint = fingerprint;
}
