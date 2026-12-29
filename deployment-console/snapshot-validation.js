// Treat transport data as evidence only after validating every field used to render it.
// Unknown optional fields are allowed for forwards compatibility. No production
// action, request, or storage of raw data is introduced here.
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, cap = 10000) => typeof value === "string" && value.length > 0 && value.length <= cap;
const natural = value => Number.isSafeInteger(value) && value >= 0;
const number = value => Number.isFinite(value) && value >= 0;
const date = value => typeof value === "string" && Number.isFinite(Date.parse(value));
const optionalDate = value => value == null || value === "" || date(value);
const optionalCount = value => value == null || natural(value);
const optionalFlag = value => value == null || typeof value === "boolean";
export const EVENT_LIMIT = 10000;
export const FUTURE_TOLERANCE_MS = 60_000;
const siteHosts = new Set(["osher.cc", "deploy.osher.cc", "mazonhaosher.co.il"]);
const sources = new Set([...siteHosts, "server", "ssh.osher.cc", "ai.osher.cc"]);
const repo = value => value === null || value === undefined || value === "" || (typeof value === "string" && /^shalev-os\/(?:oshercc|mazonhaosher)$/.test(value));
const instant = (value, now) => date(value) && Date.parse(value) <= now + FUTURE_TOLERANCE_MS;
const optionalInstant = (value, now) => value == null || value === "" || instant(value, now);
const metric = value => record(value) && number(value.used) && number(value.total) && value.used <= value.total;
const counters = (value, keys) => value == null || (record(value) && keys.every(key => optionalCount(value[key])));

export function inspectEventSnapshot(value, now = Date.now()) {
  if (!record(value) || !Array.isArray(value.entries) || value.entries.length > EVENT_LIMIT) return {ok:false, reason:"Invalid event snapshot"};
  if (value.updated == null || value.updated === "") {
    return value.entries.length ? {ok:false, reason:"Events have no collection timestamp"} : {ok:true, unavailable:true};
  }
  if (!instant(value.updated, now)) return {ok:false, reason:"Invalid event collection timestamp"};
  const end = Date.parse(value.updated);
  for (const event of value.entries) {
    if (!record(event) || !instant(event.time, end) || !sources.has(event.site) || !text(event.component, 150) ||
      !["info", "success", "warning", "error"].includes(event.level) || !text(event.message) ||
      (event.details != null && !record(event.details))) return {ok:false, reason:"Invalid event record"};
    // Downstream consumers slice commit revisions and use numeric HTTP status
    // values as evidence; do not accept types that could throw or coerce.
    const detail = event.details || {};
    if ((detail.commit != null && typeof detail.commit !== "string") ||
      (detail.httpStatus != null && (!natural(detail.httpStatus) || detail.httpStatus < 100 || detail.httpStatus > 599)) ||
      (detail.originResponseMs != null && !number(detail.originResponseMs))) return {ok:false, reason:"Invalid event details"};
  }
  return {ok:true, unavailable:false};
}

export function inspectStatusSnapshot(value, now = Date.now()) {
  if (!record(value) || !instant(value.sampled, now) || !Array.isArray(value.sites) || value.sites.length > siteHosts.size) {
    return {ok:false, reason:"Invalid status sample"};
  }
  if (!value.sites.length || new Set(value.sites.map(site => site?.domain)).size !== value.sites.length) {
    return {ok:false, reason:"Missing or duplicate site evidence"};
  }
  for (const site of value.sites) {
    if (!record(site) || !siteHosts.has(site.domain) || !text(site.name, 150) || typeof site.online !== "boolean" ||
        !["deploying", "building", "failed", "timer", "manualDeploy", "sharedTimer"].every(key => optionalFlag(site[key])) ||
        !repo(site.repo) || !repo(site.workflowRepo) ||
        (site.release != null && site.release !== "" && (typeof site.release !== "string" || !/^[a-fA-F0-9]{7,64}$/.test(site.release))) ||
        !["published", "signal", "lastCheck", "lastTimer"].every(key => optionalInstant(site[key], now)) || !optionalDate(site.nextBuild)) {
      return {ok:false, reason:"Invalid site evidence"};
    }
  }
  const security = value.security;
  if (!record(security) || !["auditActive", "fail2ban", "integrityTimer"].every(key => typeof security[key] === "boolean") ||
      !["clean", "changes", "running", "pending", "failed"].includes(security.integrity) ||
      !optionalInstant(security.lastScan, now) || !optionalDate(security.nextScan) ||
      !counters(security.audit, ["watches", "lost"]) || !counters(security.ssh, ["banned", "failed"])) return {ok:false, reason:"Invalid sensor evidence"};
  const host = value.host;
  if (!record(host) || !number(host.uptime) || !Array.isArray(host.load) || host.load.length !== 3 || !host.load.every(number) ||
      !natural(host.cores) || host.cores < 1 || !["memory", "swap", "disk"].every(key => metric(host[key]))) return {ok:false, reason:"Invalid host evidence"};
  return {ok:true};
}

// CSV quoting alone does not stop spreadsheet formula execution. Guard formula
// prefixes even after leading whitespace, BOM and ASCII control characters.
export function spreadsheetCell(value) {
  const text = value && typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
  const unsafe = /^[\s\u0000-\u001f\u007f\uFEFF]*[=+@\-]/u.test(text) || /^[\r\n\t]/.test(text);
  return '"' + (unsafe ? "'" + text : text).replaceAll('"', '""') + '"';
}
