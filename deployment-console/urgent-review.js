import { primeEventAiAvailability } from "./event-explanation-panel.js";
import { explanationFacts } from "./event-explanations.js";

const minute = 60_000;
const maximumCandidates = 3;
const maximumRationaleLength = 1000;
const attemptedDays = new Set();
let analysis;
let latestBatch;
async function analyzeBatch({ day, key, facts, rerender }) {
  const capability = await primeEventAiAvailability();
  if (!capability.reviewEnabled || attemptedDays.has(day) || latestBatch !== key) return;
  attemptedDays.add(day);
  while (attemptedDays.size > 2) attemptedDays.delete(attemptedDays.values().next().value);
  try {
    const response = await fetch("/api/event-explain", {
      method: "POST", redirect: "error", cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Osher-Explain": "1" },
      body: JSON.stringify({ mode: "review", candidates: facts }),
      signal: AbortSignal.timeout(22000),
    });
    if (!response.ok) return;
    const { review } = await response.json();
    if (!validUrgentReview(review, facts.length) || latestBatch !== key) return;
    analysis = { key, value: review };
    rerender();
  } catch {
    // Local priority remains visible when AI cannot review this snapshot.
  }
}

export function validUrgentReview(review, count) {
  return Boolean(review && Array.isArray(review.order) && review.order.length === count
    && new Set(review.order).size === count
    && review.order.every(value => Number.isInteger(value) && value >= 0 && value < count)
    && typeof review.rationale === "string" && review.rationale.trim() && review.rationale.length <= maximumRationaleLength);
}
const deployIncident = event => event.component === "Deploy"
  && (event.details?.healthCheck === "failed" || event.details?.rollback === "failed" || event.level === "error");
const integrityChange = event => event.component === "AIDE"
  && (event.details?.baseline === "changed" || event.details?.outcome === "changed");
const integrityFailure = event => event.component === "AIDE" && event.level === "error"
  && event.details?.baseline !== "changed";

export function rankUrgent(status, snapshot, { now = Date.now(), live = true } = {}) {
  const stateTime = Date.parse(status.sampled);
  const logTime = Date.parse(snapshot.updated);
  const recent = stamp => Number.isFinite(stamp) && now - stamp <= 5 * minute && stamp - now <= minute;
  const freshStatus = recent(stateTime);
  const freshLogs = recent(logTime);
  const candidates = [];
  const add = (key, rank, title, reason, check, facts, predicate) => {
    const event = predicate && freshLogs ? snapshot.entries.reduce((latest, item) => {
      const time = Date.parse(item.time);
      if (!Number.isFinite(time) || time < logTime - 60 * minute || time > logTime || !predicate(item)) return latest;
      return !latest || time > Date.parse(latest.time) ? item : latest;
    }, null) : null;
    candidates.push({ key, rank, title, reason, check, event, facts });
  };
  for (const site of status.sites) {
    if (site.online === false) {
      add("offline:" + site.domain, 10, site.domain + " · reported offline",
        "The origin check reported the site offline. It does not establish what all visitors saw.",
        "Check the site from an external connection, then compare with recent release and health data.",
        {category: "http", type: "unclassified", level: "error"}, item => item.site === site.domain && deployIncident(item));
    } else if (site.failed === true) {
      add("release:" + site.domain, 40, site.domain + " · failed deployment",
        "The release status reports a failed deploy. That does not establish a service outage.",
        "Identify the failing step and verify which release is currently serving.",
        {category: "deploy", type: "unclassified", level: "error"}, item => item.site === site.domain && deployIncident(item));
    }
  }
  const { security } = status;
  if (security.integrity === "changes") {
    add("integrity:changes", 20, "Integrity review required",
      "The latest status reports protected-file differences. This does not establish how or why they changed.",
      "Compare the affected entries with a trusted release and approved changes before accepting a baseline.",
      {category: "integrity", type: "unclassified", level: "warning"}, integrityChange);
  } else if (security.integrity === "failed") {
    add("integrity:failed", 30, "Integrity scan failed",
      "The latest status reports a scan failure, so the integrity check did not confirm file state.",
      "Review the scan failure and restore working monitoring before drawing conclusions.",
      {category: "integrity", type: "unclassified", level: "error"}, integrityFailure);
  }
  if (security.auditActive === false || security.fail2ban === false || security.integrityTimer === false) {
    add("monitoring:gap", 50, "Monitoring coverage gap",
      "At least one configured audit, SSH-protection or integrity timer signal is inactive. Visibility may be incomplete.",
      "Confirm which control is inactive in Security operations and check its latest status.", {category: "security", type: "unclassified", level: "warning"});
  }
  candidates.sort((left, right) => left.rank - right.rank || left.key.localeCompare(right.key));
  return {
    items: candidates,
    freshStatus: live ? freshStatus : true,
    freshLogs: live ? freshLogs : true,
  };
}

let refreshCurrentReview;
export function renderUrgentReview(status, snapshot, { investigate, live }) {
  refreshCurrentReview = () => renderUrgentReview(status, snapshot, { investigate, live });
  const doc = document;
  const panel = doc.getElementById("urgent-review");
  const list = doc.getElementById("urgent-review-list");
  const heading = doc.getElementById("urgent-review-heading");
  const notice = doc.getElementById("urgent-review-notice");
  const jump = doc.getElementById("urgent-review-jump");
  const banner = jump.parentElement;
  const { items: local, freshStatus, freshLogs } = rankUrgent(status, snapshot, { live });
  const day = new Date().toISOString().slice(0, 10);
  const batch = local.slice(0, maximumCandidates);
  const batchKey = live && freshStatus && freshLogs && batch.length
    ? JSON.stringify([day, ...batch.map(({key, event}) => [key, event?.time ?? null])])
    : null;
  if (latestBatch !== batchKey) {
    latestBatch = batchKey;
    if (batchKey && !attemptedDays.has(day)) {
      const facts = batch.map(item => item.event && !item.key.startsWith("offline:")
        ? explanationFacts(item.event, snapshot.entries)
        : { ...item.facts, status: null, ms: null, nearbyErrors: 0, nearbyServerErrors: 0, stale: false });
      analyzeBatch({ day, key: batchKey, facts, rerender: () => refreshCurrentReview?.() });
    }
  }
  const ai = batchKey && analysis?.key === batchKey ? analysis.value : null;
  // Let AI prioritize the evidence it evaluated, without hiding any other issue.
  const items = ai ? [...ai.order.map(index => batch[index]), ...local.slice(batch.length)] : local;
  const signature = JSON.stringify([freshStatus, freshLogs, ai?.rationale, ...items.map(({ key, event }) => [key, event?.time])]);
  if (panel.dataset.signature === signature) return;
  panel.dataset.signature = signature;
  const count = items.length;
  const focused = list.contains(doc.activeElement) ? doc.activeElement.dataset.urgentKey : null;
  panel.hidden = count === 0;
  banner.hidden = count === 0 || !freshStatus;
  jump.textContent = "Review urgent items (" + count + ")";
  const liveText = live && freshStatus && count
    ? count + (count === 1 ? " priority" : " priorities") + " in Incident triage" : "";
  if (doc.getElementById("urgent-review-live").textContent !== liveText) doc.getElementById("urgent-review-live").textContent = liveText;
  notice.textContent = !live ? "Sample status. No changes are made."
    : !freshStatus ? "Status may be stale. Confirm current conditions before treating these as urgent."
    : !freshLogs ? "Prioritized from current status. Recent event evidence is unavailable."
    : ai ? "AI-ranked from a limited set of current signals. Verify against the evidence."
    : "Built-in priority from current status.";
  const rationale = doc.getElementById("urgent-review-rationale");
  rationale.hidden = !ai;
  rationale.textContent = ai ? "Why this order: " + ai.rationale : "";
  list.replaceChildren(...items.map(item => {
    const row = doc.createElement("li");
    const title = doc.createElement("strong");
    title.textContent = item.title;
    const reason = doc.createElement("p");
    reason.textContent = item.reason;
    const check = doc.createElement("p");
    check.textContent = "First check: " + item.check;
    row.append(title, reason, check);
    if (item.event) {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "urgent-review-event";
      button.dataset.urgentKey = item.key;
      button.textContent = "Open related event";
      button.setAttribute("aria-label", "Open related event: " + item.title);
      button.addEventListener("click", () => investigate(item.event, { showExplanation: true }));
      row.append(button);
    }
    return row;
  }));
  if (focused) {
    const control = [...list.querySelectorAll("button")].find(button => button.dataset.urgentKey === focused);
    (control || (!panel.hidden ? heading : doc.getElementById("operations-triage-summary"))).focus({ preventScroll: true });
  }
}

export function initializeUrgentReview() {
  const jump = document.getElementById("urgent-review-jump");
  jump.addEventListener("click", event => {
    const triage = document.getElementById("operations-triage");
    const heading = document.getElementById("urgent-review-heading");
    event.preventDefault();
    triage.open = true;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView?.({ block: "start" });
  });
}
