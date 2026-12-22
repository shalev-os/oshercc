// Private standby infrastructure is deliberately excluded from production counts.
export const privateBackupHost = hostname => hostname === "deploy.osher.cc"
  ? hostname.replace(/^deploy\./, "backup.") : null;

const fresh = (time, now, ttl) => Number.isSafeInteger(time) && time > 0
  && time <= now && now - time <= ttl;
const check = (sample, now) => fresh(sample?.observed_at, now, 5 * 60_000)
  && ["online", "offline"].includes(sample.state) ? sample.state : "unverified";

export function backupStatus(sample, now = Date.now()) {
  const trusted = sample?.source === "standby-monitor" ? sample : {};
  const tunnel = check(trusted.tunnel, now);
  const terminal = check(trusted.terminal, now);
  const sync = trusted.sync;
  const validSync = fresh(sync?.observed_at, now, 7 * 86400_000)
    && Number.isSafeInteger(sync.completed) && Number.isSafeInteger(sync.total)
    && sync.total >= 1 && sync.total <= 1000 && sync.completed >= 0
    && sync.completed <= sync.total;
  const syncState = !validSync ? "unverified" : !fresh(sync.observed_at, now, 30 * 60_000)
    ? "stale" : sync.completed === sync.total ? "complete" : "incomplete";
  return {
    tunnel, terminal, syncState,
    syncAt: validSync ? sync.observed_at : null,
    count: validSync ? sync.completed + "/" + sync.total : null,
    role: "Standby · automatic failover not verified",
  };
}

export function mountPrivateBackup(host, container) {
  if (!privateBackupHost(location.hostname) || host !== privateBackupHost(location.hostname)) return null;
  const make = (tag, text, parent, className) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const card = make("article", "", container, "card private-interface");
  card.id = "private-backup-status";
  const icon = make("span", "↺", card, "site-mark");
  icon.setAttribute("aria-hidden", "true");
  const info = make("div", "", card, "private-interface-info");
  make("h3", "Backup machine", info);
  const role = make("p", "", info);
  const tunnel = make("p", "", info);
  const terminal = make("p", "", info);
  const sync = make("p", "", info);
  const actions = make("div", "", card, "private-interface-actions");
  const link = make("a", "Open backup terminal", actions, "private-interface-open");
  link.href = `https://${host}/`;
  link.rel = "noopener noreferrer";
  link.referrerPolicy = "no-referrer";
  const update = (sample, now) => {
    const view = backupStatus(sample, now);
    role.textContent = view.role;
    const state = s => ({online: "Verified online", offline: "Verified offline", unverified: "Unverified"})[s];
    tunnel.textContent = "Tunnel: " + state(view.tunnel);
    terminal.textContent = "Terminal: " + state(view.terminal);
    sync.textContent = view.syncAt
      ? "Source sync: " + view.syncState + " · " + view.count + " · " + new Date(view.syncAt).toLocaleString()
      : "Source sync: not collected or unverified";
    tunnel.dataset.tone = view.tunnel === "online" ? "ok" : view.tunnel === "offline" ? "error" : "warn";
    terminal.dataset.tone = view.terminal === "online" ? "ok" : view.terminal === "offline" ? "error" : "warn";
    sync.dataset.tone = view.syncState === "complete" ? "ok" : "warn";
  };
  update();
  return { card, update };
}
