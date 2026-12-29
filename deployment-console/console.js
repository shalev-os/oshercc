import { mountSessionChanges } from "./session-changes.js";
import { compileEventQuery, matchesEventQuery, matchesHttpEvidence, viewPreferences, readView, eventCountBrief, comparePinned } from "./event-log-tools.js";
import { inspectStatusSnapshot, inspectEventSnapshot, spreadsheetCell } from "./snapshot-validation.js";
import { mountInsights } from "./operations-insights.js";
import { mountContinuity } from "./continuity.js";
import { mountPrivateBackup, privateBackupHost } from "./private-backup-status.js";
import { mountPrivateAi, privateAiHost } from "./private-ai-status.js";
import { formatTrafficP95, renderTerminalTrafficDetails } from "./terminal-traffic.js";
import { privateFallbackSummary, privateOnlineSummary } from "./terminal-release-status.js";
import { deploymentWorkflow, mountGitHubBuildStatus } from "./github-build-status.js";
import { monitoringCoverage, renderMonitoringCoverage } from "./monitoring-coverage.js";
import { deploymentEvidenceForSite, reconcileDeploymentObservations } from "./deploy-run-evidence.js";
import { renderDeployRun } from "./deploy-run-view.js";
import { renderReleaseReadiness } from "./release-readiness.js";
import { renderCommandCenter } from "./command-center.js";
import { updateImprovementProposal } from "./improvement-proposal.js";
import { eventExplanationPanel, primeEventAiAvailability } from "./event-explanation-panel.js";
import { integrityAlertEvidence } from "./integrity-alert.js";
import { downloadFile } from "./download.js";
import { updateOperationsEvents, updateOperationsStatus, updateOperationsTerminal, updateOperationsAi, updateOperationsAvailability } from "./operations.js";

const byId = (id) => document.getElementById(id);
const sessionChanges=mountSessionChanges(byId("session-changes"),{copy:text=>window.navigator.clipboard.writeText(text),save:downloadFile});
let lastEventRowsSignature="",lastChartSignature="",lastSourceBreakdownSignature="",lastActiveFilterSignature="",lastSiteSignature="";
const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium", timeStyle: "short",
});
const timestamp = (value) => value != null && value !== "" && Number.isFinite(new Date(value).getTime()) ? dateFormat.format(new Date(value)) : "—";
const logTimeOptions = {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit",
};
const logTime = new Intl.DateTimeFormat(undefined, logTimeOptions);
const logTimeUtc = new Intl.DateTimeFormat(undefined, {
  ...logTimeOptions, timeZone: "UTC", timeZoneName: "short",
});
const chartTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const hour = 3600000;
const windowSize = 4 * hour;
const windowCount = 6;
const investigationPreviewLimit = 30;
const mobileLayout = window.matchMedia?.("(max-width:650px), (max-device-width:650px) and (hover:none) and (pointer:coarse), (max-width:950px) and (max-height:550px) and (hover:none) and (pointer:coarse)");
const eventPageSize = byId("event-page-size");
const pageSize = () => Number(eventPageSize.value);
let visibleCount = pageSize();
let eventEntries = [];
let eventEvidenceRevision = 0;
let eventsUpdated = null;
let improvementSites = [];
let terminalHealth = "unverified";
let aiSiteCard, aiEvidence;
const aiHost = privateAiHost(location.hostname);
function updatePrivateOnlineHeadline(terminal = terminalHealth) {
  if (liveMode && arguments.length) sessionChanges.iface("ssh.osher.cc", terminal);
  terminalHealth = terminal;
  const online = privateOnlineSummary(byId("connection").dataset.stale === "false" ? improvementSites : [], terminalHealth);
  const [checked] = online.count.split("/");
  const known = checked !== "–" || (aiEvidence && aiEvidence.state !== "unverified");
  const active = (Number(checked) || 0) + Number(aiEvidence?.state === "online");
  byId("live").textContent = (known ? active : "–") + "/5";
  byId("metrics-availability").dataset.state = !known ? "unknown" : active === 5 ? "online" : "attention";
  byId("terminal-availability-headline").textContent = online.terminal;
}

let terminalTimerNext = null;
function updatePrivateFallbackHeadline(next = terminalTimerNext) {
  terminalTimerNext = next;
  const sites = byId("connection").dataset.stale === "false" ? improvementSites : [];
  byId("fallback").textContent = privateFallbackSummary(sites,next);
}

let commandSnapshot = null;
let insights;
function updateInsights() {
  insights?.update({
    sites: commandSnapshot?.sites, sampled: commandSnapshot?.sampled, host:commandSnapshot?.host,
    available: byId("connection").dataset.stale === "false", events: eventEntries, eventsAt: eventsUpdated,
  });
}
let standbySnapshot, continuity;
function updateContinuity() {
  continuity?.update({
    sites: commandSnapshot?.sites, sampled: commandSnapshot?.sampled,
    available: byId("connection").dataset.stale === "false", standby: standbySnapshot,
  });
}
let paintGitHubBuilds;
function updateCommandCenter() {
  if (!liveMode) return;
  renderCommandCenter(byId("command-center"), commandSnapshot && { ...commandSnapshot, eventsUpdated },
    { stale: byId("connection").dataset.stale === "true" });
}
let terminalSiteCard = null;
let terminalEvidence = null;

function buildTerminalSiteCard() {
  const card = document.createElement("article");
  card.id = "terminal-production-site";
  card.className = "card site-card";
  const node = (tag, text, parent = card) => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  const top = node("div", "");
  top.className = "card-top";
  const icon = node("span", ">_", top);
  icon.className = "site-mark";
  icon.setAttribute("aria-hidden", "true");
  const badge = node("span", "Availability unverified", top);
  badge.className = "badge";
  node("h3", "ssh.osher.cc");
  const link = node("a", "Open private web terminal");
  link.className = "site-url";
  link.href = "https://ssh.osher.cc/";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const toggle = node("button", "Details");
  toggle.className = "mobile-site-details";
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "Release details for ssh.osher.cc");
  toggle.addEventListener("click", () => toggle.setAttribute("aria-expanded", String(toggle.getAttribute("aria-expanded") !== "true")));
  const details = node("dl", "");
  details.id = "terminal-site-details";
  toggle.setAttribute("aria-controls", details.id);
  const field = (name, initial) => {
    const group = node("div", "", details);
    node("dt", name, group);
    return node("dd", initial, group);
  };
  const availability = field("Browser availability", "Availability unverified");
  const publication = field("Publication", "Publication unverified");
  const packaging = field("Packaging", "Packaging status unavailable");
  const timer = field("Fallback", "Fallback timer unverified");
  const actions = node("div", "");
  actions.className = "site-actions";
  const packagingLink = node("a", "Packaging workflow", actions);
  packagingLink.className = "workflow";
  packagingLink.href = "https://github.com/shalev-os/osher-terminal/actions/workflows/package-terminal-design.yml";
  packagingLink.target = "_blank";
  packagingLink.rel = "noopener noreferrer";
  const update = view => {
    badge.textContent = view.live ? "Live" : view.availability === "online" ? "Online" : view.availability === "offline" ? "Offline" : "Availability unverified";
    badge.dataset.tone = view.live ? "ok" : view.availability === "online" ? "ok" : view.availability === "offline" ? "error" : "warn";
    availability.textContent = view.availability === "online" ? "Authenticated round trip verified" : view.availability === "offline" ? "Authenticated check reported offline" : "Availability unverified";
    publication.textContent = view.publication;
    packaging.textContent = view.packaging;
    timer.textContent = view.timer;
    packagingLink.href = view.actionsUrl;
    packagingLink.textContent = view.actionsUrl.includes("/runs/") ? "Packaging run" : "Packaging workflow";
  };
  return { card, update };
}

function renderReadiness() {
  if (!liveMode) return;
  renderReleaseReadiness(location, byId("sites"), {
    sites: improvementSites, events: eventEntries, statusAt: commandSnapshot?.sampled, logAt: eventsUpdated,
    unavailable: byId("connection").dataset.stale === "true", logUnavailable: Boolean(eventEvidenceProblem), terminal: terminalEvidence, ai: aiEvidence && { ...aiEvidence, host: aiHost },
  });
}
function renderImprovement() {
  if (!liveMode) return;
  const freshStatus = byId("connection").dataset.stale !== "true";
  updateImprovementProposal(location, byId("improvement-proposal"), improvementSites, eventEntries,
    freshStatus ? eventsUpdated : null);
}
let matchingEvents = [];
let sampledTime = Date.now();
let clockOffset = 0;
const severities = new Set();
let includeRoutinePageLoads = false;
let relatedFilter = null;
let investigation = null;
let pinnedOnly = false;
const pinnedEvents = new Map();
let clearedPins = null;
let comparisonText = "";
const ipFields = ["clientIp", "sourceIp"];
const hostCategories = new Map([["Systemd", "host-systemd-count"], ["Host services", "host-service-count"], ["Kernel", "host-kernel-count"]]);
const hostErrors = "Host errors";
let selectedWindow = null;
let selectedWindowBounds = null;
let eventEvidenceProblem = "";
let lastEventSource = "";
let inspectedEvent = null;
let integrityAttention = null;
let currentIntegrityEvent = null;
const integrityDetails = byId("integrity-attention-template").content.firstElementChild.cloneNode(true);
const integrityAction = integrityDetails.querySelector("button");
integrityAction.addEventListener("click", () => {
  clearEventFilters();
  byId("event-category").value = "AIDE";
  if (currentIntegrityEvent) {
    byId("event-site").value = currentIntegrityEvent.site;
    inspectedEvent = JSON.stringify(currentIntegrityEvent);
  } else inspectedEvent = null;
  visibleCount = pageSize();
  renderEvents();
  const index = matchingEvents.findIndex(event => JSON.stringify(event) === inspectedEvent);
  if (index >= visibleCount) {
    visibleCount = index + 1;
    renderEvents();
  }
  const row = Array.from(byId("events").children).find(item => item.dataset.event === inspectedEvent);
  const target = row?.querySelector(".event-inspect") || byId("activity-heading");
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: "center" });
});

function renderIntegrityAttention() {
  if (!integrityAttention) return;
  const { sites, security } = integrityAttention;
  const evidence = integrityAlertEvidence(sites, security, eventEntries, liveMode, eventsUpdated);
  currentIntegrityEvent = evidence.event;
  for (const field of ["changed", "when", "verification", "impact", "checks"]) {
    integrityDetails.querySelector(`[data-integrity="${field}"]`).textContent = evidence[field];
  }
  integrityDetails.querySelector('[data-integrity="verification"]').dataset.verified = String(evidence.deploymentVerified);
  integrityAction.textContent = currentIntegrityEvent ? "Open matching integrity event" : "Open file integrity events";
}
let chartWindows = [];
let liveMode = false;
const deployObservationKey = "osher-deploy-observation-v1";
let deployRunObserved;
function trackDeployObservations(sites, sampled) {
  if (!deployRunObserved) {
    try { deployRunObserved = JSON.parse(window.sessionStorage.getItem(deployObservationKey)); }
    catch { /* A blocked or malformed tab cache must not stop live refresh. */ }
  }
  const updated = reconcileDeploymentObservations(deployRunObserved, sites, sampled);
  if (updated === deployRunObserved) return;
  deployRunObserved = updated;
  try {
    const runs = Object.fromEntries(Object.entries(updated.runs).filter(([, run]) => run.check !== null));
    window.sessionStorage.setItem(deployObservationKey, JSON.stringify({ sampled: updated.sampled, runs }));
  } catch { /* Keep the clock in memory if session storage is unavailable. */ }
}
const deployRunPanels = new Map();
let deploymentEventSource;
let deploymentEventsBySite = new Map();

function updateDeploymentProgress() {
  if (!liveMode) return;
  paintGitHubBuilds?.();
  const panel = byId("deploy-run-overview");
  const list = byId("deploy-run-list");
  if (deploymentEventSource !== eventEntries) {
    deploymentEventSource = eventEntries;
    deploymentEventsBySite = new Map();
    for (const event of eventEntries) {
      if (event.component !== "Deploy" && event.component !== "Build") continue;
      if (!deploymentEventsBySite.has(event.site)) deploymentEventsBySite.set(event.site, []);
      deploymentEventsBySite.get(event.site).push(event);
    }
  }
  const now = Date.now();
  const unavailable = byId("connection").dataset.stale === "true";
  const seen = new Set();
  for (const site of improvementSites) {
    const view = deploymentEvidenceForSite(site, deploymentEventsBySite.get(site.domain), {
      sampleAt: commandSnapshot?.sampled, eventsAt: eventsUpdated, unavailable,
      observedAt: deployRunObserved?.runs?.[site.domain]?.since, now,
    });
    if (!view) continue;
    seen.add(site.domain);
    let card = deployRunPanels.get(site.domain);
    if (!card) {
      card = document.createElement("article");
      deployRunPanels.set(site.domain, card);
      list.append(card);
    }
    renderDeployRun(card, view);
  }
  for (const [domain, card] of deployRunPanels) {
    if (seen.has(domain)) continue;
    card.remove();
    deployRunPanels.delete(domain);
  }
  panel.hidden = false;
  const empty = byId("deploy-run-empty");
  empty.hidden = Boolean(commandSnapshot) && !unavailable;
  const serverDetails = byId("server-deploy-details");
  serverDetails.hidden = seen.size === 0;
  if (!empty.hidden) {
    const message = !commandSnapshot ? "Waiting for live status." : "Server status is temporarily unavailable.";
    if (empty.textContent !== message) empty.textContent = message;
  }
  byId("deploy-run-guide").hidden = !seen.size;
}

const expandedMobileSites = new Set();
const mobileNavigation = byId("mobile-navigation");
let mobileNavigationTrigger;
let mobileNavigationTarget;
const mobileNavigationTriggers = [...document.querySelectorAll("[data-open-mobile-nav]")];
const navLinks=[...document.querySelectorAll(".dashboard-nav a,.mobile-dock a,.mobile-navigation nav a")];
function updateSectionNavigation(){
  let id;
  try{id=decodeURIComponent(location.hash.slice(1))||"overview";}catch{id="overview";}
  let target=byId(id);
  let linkIds=new Set(navLinks.map(link=>link.hash.slice(1)));
  while(target&&!linkIds.has(target.id)){
    if(target.getAttribute("aria-labelledby")&&linkIds.has(target.getAttribute("aria-labelledby"))){id=target.getAttribute("aria-labelledby");break;}
    target=target.parentElement;
    if(target&&linkIds.has(target.id)){id=target.id;break;}
  }
  for(const link of navLinks){
    if(!link.hidden&&link.hash==="#"+id)link.setAttribute("aria-current","location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange",updateSectionNavigation);
window.addEventListener("popstate",updateSectionNavigation);
for(const link of document.querySelectorAll(".dashboard-nav a,.mobile-dock a")){
  link.addEventListener("click",()=>{
    if(link.hidden||!link.hash)return;
    const target=byId(link.hash.slice(1));
    if(!target)return;
    if(!target.hasAttribute("tabindex"))target.setAttribute("tabindex","-1");
    target.focus({preventScroll:true});
  });
}
updateSectionNavigation();
function openMobileNavigation(trigger) {
  if (mobileNavigation.open) return;
  mobileNavigationTrigger = trigger;
  mobileNavigation.showModal();
}
for (const trigger of mobileNavigationTriggers) {
  trigger.addEventListener("click", () => openMobileNavigation(trigger));
}

const drawerSwipeEdge = byId("mobile-nav-swipe-edge");
const drawerSwipePanel = mobileNavigation.querySelector(".mobile-navigation-inner");
let drawerSwipe;

function startDrawerSwipe(event, opening) {
  if (!mobileLayout?.matches || event.pointerType !== "touch" || !event.isPrimary ||
      mobileNavigation.open === opening ||
      event.target.closest?.("input, textarea, select, label, [contenteditable]")) return;
  drawerSwipe = {id:event.pointerId, x:event.clientX, y:event.clientY, started:event.timeStamp, opening};
}

drawerSwipeEdge.addEventListener("pointerdown", event => startDrawerSwipe(event, true));
drawerSwipePanel.addEventListener("pointerdown", event => startDrawerSwipe(event, false));
window.addEventListener("pointerdown", event => {
  if (drawerSwipe && event.pointerType === "touch" && event.pointerId !== drawerSwipe.id) drawerSwipe = undefined;
}, {capture:true, passive:true});
window.addEventListener("pointermove", event => {
  if (!drawerSwipe || drawerSwipe.id !== event.pointerId) return;
  const dx = Math.abs(event.clientX - drawerSwipe.x);
  const dy = Math.abs(event.clientY - drawerSwipe.y);
  if (dy > 16 && dy >= dx) drawerSwipe = undefined;
}, {passive:true});
window.addEventListener("pointercancel", event => {
  if (drawerSwipe?.id === event.pointerId) drawerSwipe = undefined;
});
window.addEventListener("pointerup", event => {
  if (!drawerSwipe || drawerSwipe.id !== event.pointerId) return;
  const swipe = drawerSwipe;
  drawerSwipe = undefined;
  if (!mobileLayout?.matches || mobileNavigation.open === swipe.opening) return;
  const dx = (event.clientX - swipe.x) * (swipe.opening ? -1 : 1);
  const dy = Math.abs(event.clientY - swipe.y);
  const duration = event.timeStamp - swipe.started;
  const quick = duration >= 0 && duration <= 240;
  if (dx < (quick ? 30 : 42) || dx < 1.35 * dy) return;
  if (swipe.opening) openMobileNavigation(mobileNavigationTriggers[0]);
  else mobileNavigation.close();
}, {passive:true});

mobileNavigation.querySelector("[data-close-mobile-nav]").addEventListener("click", () => mobileNavigation.close());
mobileNavigation.addEventListener("click", event => {
  if (event.target === mobileNavigation) mobileNavigation.close();
  const link = event.target.closest("a");
  if (!link) return;
  const target = byId(link.hash.slice(1));
  if (!target) return;
  event.preventDefault();
  mobileNavigationTarget = target;
  mobileNavigation.close();
});
mobileNavigation.addEventListener("close", () => {
  const target = mobileNavigationTarget;
  mobileNavigationTarget = undefined;
  if (target) {
    if (target.tagName === "DETAILS") target.open = true;
    if (location.hash !== "#" + target.id) window.history.pushState(null, "", "#" + target.id);
    updateSectionNavigation();
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  } else if (mobileLayout?.matches) {
    mobileNavigationTrigger?.focus();
  }
  mobileNavigationTrigger = undefined;
});
mobileLayout?.addEventListener("change", () => {
  if (!mobileLayout.matches && mobileNavigation.open) mobileNavigation.close();
});

function renderSite(site) {
  const card = byId("site-card").content.cloneNode(true);
  const select = (className) => card.querySelector(className);
  card.firstElementChild.dataset.siteDomain = site.domain;
  const details = select(".mobile-site-details");
  const dl = select("dl");
  dl.id = `site-details-${site.domain.replaceAll(".", "-")}`;
  details.setAttribute("aria-controls", dl.id);
  details.setAttribute("aria-label", `Deployment details for ${site.domain}`);
  const setExpanded = expanded => {
    details.setAttribute("aria-expanded", String(expanded));
    if (expanded) expandedMobileSites.add(site.domain);
    else expandedMobileSites.delete(site.domain);
  };
  setExpanded(expandedMobileSites.has(site.domain));
  details.addEventListener("click", () => setExpanded(details.getAttribute("aria-expanded") !== "true"));
  const badge = select(".badge");
  badge.textContent = site.deploying ? "Deploying" : site.failed ? "Deploy failed" : site.online ? "Online" : "Offline";
  badge.dataset.tone = site.deploying ? "warn" : site.failed || !site.online ? "error" : "ok";
  select(".site-mark").textContent = site.mark;
  select("h3").textContent = site.name;
  const url = select(".site-url");
  if (site.repo) url.href = "https://" + site.domain;
  url.textContent = site.domain;
  const release = select(".release");
  if (site.release && site.repo) {
    const commit = document.createElement("a");
    commit.href = "https://github.com/" + site.repo + "/commit/" + site.release;
    commit.textContent = site.release.slice(0, 7);
    commit.target = "_blank";
    commit.rel = "noopener noreferrer";
    commit.setAttribute("aria-label", `View release ${site.release} for ${site.domain} in GitHub`);
    release.append(commit);
  } else {
    release.textContent = site.release?.slice(0, 7) || "—";
  }
  select(".site-verification").dataset.domain = site.domain;
  select(".published").textContent = timestamp(site.published);
  select(".signal").textContent = timestamp(site.signal);
  select(".last-check").textContent = timestamp(site.lastCheck);
  const schedule = select(".build-window");
  const timerState = select(".timer-state");
  timerState.textContent = site.manualDeploy ? "No timer" : site.timer ? "Timer running" : "Timer inactive";
  timerState.dataset.running = String(site.timer);
  if (site.manualDeploy) {
    select(".last-timer").parentElement.hidden = true;
    select(".build-window-head span:first-child").textContent = "Deployment schedule";
    select(".build-window-note").textContent = liveMode
      ? "Builds run in GitHub Actions."
      : "Deploy now starts a simulated deployment.";
  }
  const nextBuild = select(".next-build");
  if (site.timer && site.nextBuild && Number.isFinite(Date.parse(site.nextBuild))) {
    schedule.dataset.next = site.nextBuild;
    schedule.dataset.last = site.lastTimer || "";
    nextBuild.dateTime = site.nextBuild;
    nextBuild.textContent = logTime.format(new Date(site.nextBuild));
  }
  select(".build-countdown").textContent = site.manualDeploy ? "On demand" : site.timer ? "Awaiting schedule" : "Paused";
  select(".last-timer").textContent = timestamp(site.lastTimer);
  select(".build-state").textContent = site.building ? "Building now" : site.deploying ? "Deploying" : "Idle";
  const workflowRepo = site.workflowRepo || site.repo;
  if (workflowRepo) {
    select(".workflow").href = "https://github.com/" + workflowRepo + "/actions";
    select(".workflow").setAttribute("aria-label", `View GitHub Actions for ${site.domain}`);
  } else {
    select(".workflow").remove();
  }
  const action = liveMode ? deploymentWorkflow(site.domain) : null;
  if (!action) {
    select(".deploy-workflow").remove();
    select(".deploy-workflow-note").remove();
  }
  if (action) {
    const link = select(".deploy-workflow");
    link.href = action.href;
    link.hidden = false;
    link.textContent = action.label;
    link.setAttribute("aria-label", action.label + " for " + site.domain + " (opens GitHub)");
    const note = select(".deploy-workflow-note");
    note.textContent = action.note;
    note.hidden = false;
  } else if (!liveMode && site.onDeploy) {
    const control = select(".manual-deployment");
    control.dataset.deployTarget = site.domain;
    control.hidden = false;
    const button = control.querySelector("button");
    button.setAttribute("aria-label", `Simulate deploy for ${site.domain}`);
    button.disabled = Boolean(site.deploying || site.building);
    button.addEventListener("click", site.onDeploy);
  }
  return card;
}

function updateBuildCountdowns() {
  const now = Date.now() + clockOffset;
  for (const schedule of document.querySelectorAll(".build-window[data-next]")) {
    const next = Date.parse(schedule.dataset.next);
    const last = Date.parse(schedule.dataset.last);
    const countdown = schedule.querySelector(".build-countdown");
    const meter = schedule.querySelector(".build-progress");
    if (liveMode && byId("connection").dataset.stale !== "false") {
      countdown.textContent = "Schedule unverified";
      meter.hidden = true;
      continue;
    }
    if (!Number.isFinite(next)) { countdown.textContent = "Schedule unavailable"; meter.hidden = true; continue; }
    const seconds = Math.max(0, Math.ceil((next - now) / 1000));
    const minutes = Math.floor(seconds / 60);
    countdown.textContent =
      seconds <= 0 ? "Check due" : minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m`
        : `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
    meter.hidden = !(Number.isFinite(last) && last < next);
    if (!meter.hidden) meter.value = Math.max(0, Math.min(100, 100 * (now - last) / (next - last)));
  }
}

function windowBounds(index) {
  return chartWindows[index] || [sampledTime - windowSize, sampledTime];
}

function updateChartSelection() {
  for (const button of byId("activity-chart").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.index) === selectedWindow));
  }
}

function renderChart(investigationBounds, filtered) {
  const chart = byId("activity-chart");
  const activeIndex = chart.contains(document.activeElement) ? document.activeElement.dataset.index : undefined;
  const range = Number(byId("event-range").value);
  const earliest = filtered.reduce((minimum, event) => Math.min(minimum, Date.parse(event.time)), sampledTime);
  const endTime = investigationBounds?.[1] ?? sampledTime;
  const span = investigationBounds ? endTime - investigationBounds[0]
    : range ? range * hour : Math.max(windowSize, sampledTime - earliest);
  const startTime = endTime - span;
  // Freeze the bucket boundaries while a bucket is selected so incoming
  // events cannot silently change the selected absolute range.
  if (!selectedWindowBounds) chartWindows = Array.from({ length: windowCount }, (_, index) => {
    const start = startTime + span * index / windowCount;
    return [start, startTime + span * (index + 1) / windowCount];
  });
  const labelTime = span > 48 * hour
    ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric" })
    : chartTime;
  const windows = chartWindows.map(([start, end], index) => {
    const count = filtered.filter((event) => {
      const time = Date.parse(event.time);
      return time >= start && (index === windowCount - 1 ? time <= end : time < end);
    }).length;
    return { start, end, count, index };
  });
  const maximum = Math.max(1, ...windows.map(({ count }) => count));
  const chartSignature=JSON.stringify(windows.map(({start,end,count})=>[start,end,count]));
  if(chartSignature===lastChartSignature){updateChartSelection();return;}
  lastChartSignature=chartSignature;
  chart.replaceChildren(...windows.map(({ start, end, count, index }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.index = index;
    button.setAttribute("aria-label", `${count} events from ${timestamp(start)} to ${timestamp(end)}`);
    const total = document.createElement("strong");
    total.textContent = count;
    const bar = document.createElement("meter");
    bar.max = maximum;
    bar.value = count;
    bar.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.textContent = labelTime.format(start);
    button.append(total, bar, label);
    button.addEventListener("click", () => {
      selectedWindow = selectedWindow === index ? null : index;
      selectedWindowBounds = selectedWindow === null ? null : [...windowBounds(index)];
      updateChartSelection();
      resetEventRows();
    });
    return button;
  }));
  updateChartSelection();
  if (activeIndex !== undefined) chart.querySelectorAll("button")[Number(activeIndex)]?.focus({ preventScroll: true });
}

function filteredJson() {
  return JSON.stringify(matchingEvents, null, 2);
}

function filteredCsv() {
  const fields = ["time", "site", "component", "level", "message", "details"];
  const quote = spreadsheetCell;
  return "\uFEFF" + [fields.join(","), ...matchingEvents.map(event => fields.map(field => quote(event[field])).join(","))].join("\r\n");
}

function eventContext(event) {
  const context = document.createElement("dl");
  context.className = "event-context";
  for (const [key, value] of Object.entries(event.details || {})) {
    const group = document.createElement("div");
    const title = document.createElement("dt");
    title.textContent = ({ clientIp: "Client IP", sourceIp: "Source IP" })[key] || key.replace(/([a-z])([A-Z])/g, "$1 $2");
    const description = document.createElement("dd");
    description.textContent = value !== null && typeof value === "object" ? JSON.stringify(value) : String(value);
    group.append(title, description);
    const controls = document.createElement("span");
    controls.className = "event-context-actions";
    const isIp = ipFields.includes(key);
    if ((isIp || key === "commit") && typeof value === "string" && value.trim()) {
      const related = document.createElement("button");
      related.type = "button";
      related.textContent = "Find related";
      related.setAttribute("aria-label", `Find events for ${isIp ? "IP" : "commit"} ${value}`);
      related.addEventListener("click", () => {
        clearEventFilters();
        relatedFilter = { fields: isIp ? ipFields : ["commit"], label: isIp ? "IP" : "Commit", value };
        resetEventRows();
        byId("clear-related").focus();
      });
      controls.append(related);
    }
    if (isIp && typeof value === "string") {
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "copy-ip";
      copy.textContent = "Copy";
      copy.setAttribute("aria-label", "Copy IP address");
      copy.addEventListener("click", async () => {
        try {
          await window.navigator.clipboard.writeText(value);
          copy.textContent = "Copied";
          copy.setAttribute("aria-label", "IP address copied");
        } catch {
          copy.textContent = "Unavailable";
          copy.setAttribute("aria-label", "Clipboard unavailable");
        }
      });
      controls.append(copy);
    }
    if (controls.childElementCount) group.append(controls);
    context.append(group);
  }
  return context;
}

function resetEventRows() {
  inspectedEvent = null;
  visibleCount = pageSize();
  renderEvents();
}

function eventNavigation(index) {
  const navigation = document.createElement("nav");
  navigation.className = "event-row-navigation";
  navigation.setAttribute("aria-label", "Browse filtered events");

  const position = document.createElement("span");
  position.textContent = `Event ${index + 1} of ${matchingEvents.length}`;

  const buttons = [-1, 1].map((step) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = step < 0 ? "Previous event" : "Next event";
    button.dataset.step = step;
    const nextIndex = index + step;
    button.disabled = !matchingEvents[nextIndex];
    button.addEventListener("click", () => {
      inspectedEvent = JSON.stringify(matchingEvents[nextIndex]);
      visibleCount = Math.max(visibleCount, Math.ceil((nextIndex + 1) / pageSize()) * pageSize());
      renderEvents();
      const row = byId("events").children[nextIndex];
      if (!row) return;
      const nextControl = row.querySelector(`[data-step="${step}"]:enabled`) ?? row.querySelector(".event-inspect");
      nextControl.focus({ preventScroll: true });
      row.querySelector(".event-inspect").scrollIntoView?.({ block: "nearest" });
    });
    return button;
  });

  navigation.append(buttons[0], position, buttons[1]);
  return navigation;
}

function renderSourceBreakdown(events, activeSource) {
  const breakdown = byId("source-breakdown");
  const focusedSource = breakdown.contains(document.activeElement) ? document.activeElement.dataset.source : undefined;
  const counts = new Map();
  for (const event of events) counts.set(event.site, (counts.get(event.site) ?? 0) + 1);
  if (activeSource && !counts.has(activeSource)) counts.set(activeSource, 0);

  const caption = document.createElement("span");
  caption.textContent = "Events by source";
  const sources = [["", events.length], ...[...counts].sort(([first], [second]) => first.localeCompare(second))];
  const breakdownSignature=JSON.stringify([sources,activeSource]);
  if(breakdownSignature===lastSourceBreakdownSignature)return;
  lastSourceBreakdownSignature=breakdownSignature;
  const buttons = sources.map(([source, count]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.source = source;
    button.setAttribute("aria-pressed", String(source === activeSource));
    button.textContent = `${source || "All sources"} · ${count}`;
    button.addEventListener("click", () => {
      byId("event-site").value = source;
      resetEventRows();
    });
    return button;
  });
  breakdown.hidden = !counts.size;
  breakdown.replaceChildren(caption, ...buttons);
  if (focusedSource !== undefined) (buttons.find(button => button.dataset.source === focusedSource) ?? buttons[0])
    .focus({ preventScroll: true });
}

function openInvestigation(event, { showExplanation = false } = {}) {
  clearEventFilters();
  investigation = { event, key: JSON.stringify(event), time: Date.parse(event.time), previousOrder: byId("event-order").value };
  byId("event-order").value = "oldest";
  resetEventRows();
  const index = showExplanation ? matchingEvents.findIndex(item => JSON.stringify(item) === investigation.key) : -1;
  if (index >= 0) {
    inspectedEvent = investigation.key;
    visibleCount = Math.max(visibleCount, Math.ceil((index + 1) / pageSize()) * pageSize());
    renderEvents();
    const control = byId("events").children[index]?.querySelector(".event-inspect");
    if (control) {
      control.focus({ preventScroll: true });
      control.scrollIntoView?.({ block: "start" });
      return;
    }
  }
  byId("investigation-radius").focus();
}

function investigationWindow() {
  if (!investigation) return null;
  const radius = Number(byId("investigation-radius").value) * 60000;
  return [investigation.time - radius, investigation.time + radius];
}

function describeInvestigationEvent(event) {
  const heading = `[${event.time}] ${event.level.toUpperCase()} | ${event.site} | ${event.component}`;
  const details = Object.keys(event.details || {}).length
    ? JSON.stringify(event.details, null, 2)
    : "No additional details recorded.";
  return `${heading}\n${event.message}\n${details}`;
}

function investigationText(bounds, limit = Infinity) {
  const nearby = matchingEvents.filter(event =>
    event.time !== investigation.event.time || JSON.stringify(event) !== investigation.key);
  const eventTime = event => Date.parse(event.time);
  const displayed = nearby.length > limit
    ? nearby.sort((a, b) => Math.abs(eventTime(a) - investigation.time) - Math.abs(eventTime(b) - investigation.time)).slice(0, limit)
    : nearby;
  displayed.sort((a, b) => eventTime(a) - eventTime(b));
  const [start, end] = bounds.map(time => new Date(time).toISOString());
  const count = nearby.length > displayed.length
    ? `${displayed.length} nearest of ${nearby.length}`
    : String(nearby.length);
  const timeline = displayed.length
    ? displayed.map(describeInvestigationEvent).join("\n\n")
    : "No other matching events in this window.";
  return [
    `> Investigation window: ±${(bounds[1] - investigation.time) / 60000}m`,
    `UTC window: ${start} to ${end}`,
    "",
    "SELECTED EVENT",
    describeInvestigationEvent(investigation.event),
    "",
    `SURROUNDING EVENTS (${count})`,
    timeline,
  ].join("\n");
}

// Build the shareable brief from allowlisted counts only. Never include raw
// messages, domain names, addresses, URLs, commits or arbitrary event fields.
function evidenceBrief(bounds) {
  const before = matchingEvents.filter(event => Date.parse(event.time) < investigation.time).length;
  const after = matchingEvents.filter(event => Date.parse(event.time) > investigation.time).length;
  const simultaneous = matchingEvents.length - before - after;
  const deployment = matchingEvents.filter(event =>
    ["Deploy", "Build", "GitHub Actions"].includes(event.component)).length;
  const traffic = matchingEvents.filter(event => event.component === "Visits");
  const measured = traffic.filter(({ details }) =>
    Number.isInteger(details?.httpStatus) && details.httpStatus >= 100 && details.httpStatus <= 599);
  const serverErrors = measured.filter(({ details }) => details.httpStatus >= 500).length;
  const host = matchingEvents.filter(event =>
    ["Systemd", "Host services", "Kernel"].includes(event.component)).length;
  const integrity = matchingEvents.filter(event => event.component === "AIDE").length;
  const overlap = bounds[1] >= Date.now() ? " The window reaches the present; later events may still arrive." : "";
  const nextCheck = !measured.length
    ? "Check external availability or origin HTTP telemetry before concluding anything about customer impact."
    : deployment && serverErrors
      ? "Compare HTTP errors before and after the release and check which version was serving."
      : integrity
        ? "Confirm whether the file change was expected before accepting a new baseline."
        : "Compare with an adjacent time window and check whether this pattern repeats.";
  return [
    "EVIDENCE BRIEF · Filtered retained events",
    `Sequence: ${before} before · ${simultaneous} at anchor time · ${after} after`,
    `Coverage: ${deployment} delivery · ${traffic.length} page loads · ${host} host · ${integrity} integrity events`,
    measured.length
      ? `Observed impact: ${serverErrors} HTTP 5xx out of ${measured.length} page loads with a recorded status in this window.`
      : "Observed impact: unknown; no HTTP status was recorded in the current selection.",
    "Causation: not established by event timing. Filters and retention can omit evidence." + overlap,
    "Next check: " + nextCheck,
    "Shareable counts only. No raw logs or identifiers included.",
  ].join("\n");
}

// Keep all retained events for operations, reports and analytics. This only trims the default log view.
function isRoutinePageLoad(event) {
  const {httpStatus, originResponseMs} = event.details || {};
  return event.component === "Visits" && event.level === "info" && event.message === "Page loaded"
    && Number.isInteger(httpStatus) && httpStatus >= 200 && httpStatus < 300
    && Number.isFinite(originResponseMs) && originResponseMs >= 0 && originResponseMs < 250;
}

const viewKey = () => `osher-event-view-v1:${liveMode ? "private" : "demo"}`;
const viewState = () => viewPreferences({
  source:byId("event-site").value, category:byId("event-category").value, range:byId("event-range").value,
  severity:[...severities], includeRoutine:includeRoutinePageLoads, utc:byId("event-utc").getAttribute("aria-pressed")==="true",
  order:byId("event-order").value,pageSize:eventPageSize.value,http:byId("event-http").value,latency:byId("event-latency").value,
});
function updateSavedViewActions() {
  let saved;
  try{saved=readView(window.sessionStorage,viewKey());}catch{/* restricted session storage */}
  byId("restore-event-view").disabled=!saved;
  byId("forget-event-view").disabled=!saved;
}
byId("save-event-view").addEventListener("click", () => {
  try{window.sessionStorage.setItem(viewKey(),JSON.stringify(viewState()));byId("event-view-status").textContent="View saved for this tab. No search or raw events stored.";}
  catch{byId("event-view-status").textContent="Browser storage unavailable; view was not saved.";}
  updateSavedViewActions();
});
byId("restore-event-view").addEventListener("click", () => {
  let saved;
  try{saved=readView(window.sessionStorage,viewKey());}catch{/* restricted session storage */}
  if(!saved){updateSavedViewActions();return;}
  clearEventFilters();
  for(const [id,value] of [["event-site",saved.source],["event-category",saved.category],["event-range",saved.range],["event-order",saved.order],["event-page-size",saved.pageSize],["event-http",saved.http],["event-latency",saved.latency]]){
    const select=byId(id); if([...select.options].some(option=>option.value===value))select.value=value;
  }
  for(const level of saved.severity)severities.add(level);
  includeRoutinePageLoads=saved.includeRoutine;
  byId("event-utc").setAttribute("aria-pressed",String(saved.utc));
  resetEventRows();
  byId("event-view-status").textContent="Saved scope restored, without search text or private event selections.";
});
byId("forget-event-view").addEventListener("click", () => {
  try{window.sessionStorage.removeItem(viewKey());byId("event-view-status").textContent="Saved scope removed.";}
  catch{byId("event-view-status").textContent="Browser storage unavailable.";}
  updateSavedViewActions();
  if(byId("forget-event-view").disabled)byId("save-event-view").focus({preventScroll:true});
});
function renderPinWorkspace() {
  byId("clear-event-pins").disabled=!pinnedEvents.size;
  byId("undo-event-pins").hidden=!clearedPins;
  byId("pin-note").textContent=pinnedEvents.size>=200?"Pin limit reached (200); unpin an event to add another.":"Pins are retained only in this page session.";
  const section=byId("pin-comparison");
  section.hidden=pinnedEvents.size<2;
  if(section.hidden){comparisonText="";byId("copy-pin-comparison").textContent="Copy comparison";return;}
  const keys=[...pinnedEvents.keys()];
  for(const [id,defaultIndex] of [["compare-pin-first",0],["compare-pin-second",1]]){
    const select=byId(id);const previous=select.value;
    const oldKeys=[...select.options].map(option=>option.value);
    if(oldKeys.join("\n")!==keys.join("\n")){
      select.replaceChildren(...keys.map((key,i)=>{const event=pinnedEvents.get(key);return new Option(`${i+1}. ${timestamp(event.time)} · ${event.component} · ${event.level}`,key);}));
      select.value=keys.includes(previous)?previous:keys[defaultIndex];
    }
  }
  renderPinComparison();
}
function renderPinComparison(){
  const first=byId("compare-pin-first").value,second=byId("compare-pin-second").value;
  const result=byId("pin-comparison-result");
  const view=first!==second?comparePinned(pinnedEvents.get(first),pinnedEvents.get(second)):null;
  const previousComparison=comparisonText;
  const output=view?[
    `${Math.abs(view.duration/1000).toFixed(1)} seconds apart (${view.duration>=0?"first before second":"second before first"}). `,
    `Same source: ${view.sourceSame?"yes":"no"}. Same category: ${view.categorySame?"yes":"no"}. Severity: ${view.severity.join(" → ")}. `,
    `HTTP: ${view.http.map(v=>v??"not measured").join(" → ")}. Origin latency: ${view.latency.map(v=>v===null?"not measured":v+" ms").join(" → ")}. `,
    view.latencyDelta===null?"Latency difference unavailable.":`Latency difference (second − first): ${view.latencyDelta} ms.`,
  ].join(""):"Choose two distinct pinned events.";
  if(result.textContent!==output)result.textContent=output;
  comparisonText=view?`${output} Timing and shared dimensions do not establish cause. No raw identifiers or messages included.`:"";
  byId("copy-pin-comparison").disabled=!comparisonText;
  if(previousComparison!==comparisonText) byId("copy-pin-comparison").textContent="Copy comparison";
}
for(const id of ["compare-pin-first","compare-pin-second"])byId(id).addEventListener("change",renderPinComparison);
byId("clear-event-pins").addEventListener("click",()=>{
  if(!pinnedEvents.size)return;
  clearedPins=new Map(pinnedEvents);pinnedEvents.clear();
  pinnedOnly=false;resetEventRows();byId("undo-event-pins").focus({preventScroll:true});
});
byId("undo-event-pins").addEventListener("click",()=>{
  if(!clearedPins)return;
  for(const [key,event] of clearedPins)pinnedEvents.set(key,event);
  clearedPins=null;renderEvents();byId("clear-event-pins").focus({preventScroll:true});
});
byId("copy-pin-comparison").addEventListener("click",async()=>{
  if(!comparisonText)return;
  const text=comparisonText;
  try{await window.navigator.clipboard.writeText(text);byId("copy-pin-comparison").textContent=text===comparisonText?"Copied comparison":"Previous comparison copied";}
  catch{byId("copy-pin-comparison").textContent="Clipboard unavailable";}
});

function renderActiveFilters() {
  const target = byId("active-filters");
  const focusKey = target.contains(document.activeElement) ? document.activeElement.dataset.filterKey : undefined;
  const active = [];
  const select = (id, title) => {
    const element = byId(id);
    if (element.value) active.push([id, `${title}: ${element.selectedOptions[0]?.textContent || element.value}`, () => {
      element.value = "";
      if (id === "event-range") { endInvestigation(); selectedWindow = null; selectedWindowBounds = null; }
    }]);
  };
  const query = byId("event-query");
  if (query.value.trim()) active.push(["query", `Search: ${query.value.trim().slice(0,80)}`, () => { query.value = ""; }]);
  select("event-site", "Source"); select("event-category", "Category"); select("event-range", "Range");
  select("event-http", "HTTP"); select("event-latency", "Latency");
  for (const level of severities) active.push([`severity-${level}`, level, () => severities.delete(level)]);
  if (includeRoutinePageLoads) active.push(["routine", "Routine page loads", () => { includeRoutinePageLoads = false; }]);
  if (pinnedOnly) active.push(["pins", "Pinned only", () => { pinnedOnly = false; }]);
  if (selectedWindowBounds) active.push(["bucket", `${timestamp(selectedWindowBounds[0])} – ${timestamp(selectedWindowBounds[1])}`, () => { selectedWindow = null; selectedWindowBounds = null; }]);
  if (relatedFilter) active.push(["related", "Related events", () => { relatedFilter = null; }]);
  if (investigation) active.push(["investigation", "Investigation", () => { endInvestigation(); selectedWindow = null; selectedWindowBounds = null; }]);
  target.hidden = !active.length;
  const filterSignature=JSON.stringify(active.map(([id,label])=>[id,label]));
  if(filterSignature===lastActiveFilterSignature)return;
  lastActiveFilterSignature=filterSignature;
  const caption = document.createElement("span"); caption.textContent = "Active filters";
  const buttons = active.map(([key,label,remove]) => {
    const button = document.createElement("button"); button.type = "button";
    button.dataset.filterKey = key; button.textContent = `${label} ×`;
    button.setAttribute("aria-label", `Remove filter: ${label}`);
    button.addEventListener("click", () => { remove(); resetEventRows(); });
    return button;
  });
  target.replaceChildren(caption,...buttons);
  if (focusKey !== undefined) (buttons.find(button => button.dataset.filterKey === focusKey) || buttons[0] || query).focus({preventScroll:true});
}

function renderEvents() {
  const phrase = byId("event-query").value.trim().toLowerCase();
  const query = compileEventQuery(phrase);
  const queryNote = byId("event-query-note");
  queryNote.hidden = !query.problem;
  if (queryNote.textContent !== query.problem) queryNote.textContent = query.problem;
  const http = byId("event-http").value;
  const latency = byId("event-latency").value;
  const site = byId("event-site").value;
  const category = byId("event-category").value;
  const range = Number(byId("event-range").value);
  for (const button of document.querySelectorAll("[data-range]")) {
    button.setAttribute("aria-pressed", String(button.dataset.range === byId("event-range").value));
  }
  const investigationBounds = investigationWindow();
  const bounds = selectedWindowBounds;
  const timeFormat = byId("event-utc").getAttribute("aria-pressed") === "true" ? logTimeUtc : logTime;
  byId("investigation").hidden = !investigation;
  byId("investigation-anchor").textContent = investigation
    ? `${timeFormat.format(investigation.time)} · ${investigation.event.message}` : "";
  byId("related-filter").hidden = !relatedFilter;
  byId("related-value").textContent = relatedFilter ? `${relatedFilter.label} ${relatedFilter.value}` : "";
  const includeVisitsByScope = category === "Visits" || phrase.includes("page loaded") || query.visits
    || Boolean(relatedFilter || investigation || pinnedOnly || http || latency);
  const includeVisits = includeRoutinePageLoads || includeVisitsByScope;
  const includeButton = byId("include-routine-page-loads");
  includeButton.hidden = includeVisitsByScope;
  includeButton.setAttribute("aria-pressed", String(includeRoutinePageLoads));
  byId("pinned-events").setAttribute("aria-pressed", String(pinnedOnly));
  byId("pinned-count").textContent = pinnedEvents.size;
  let entries = pinnedOnly ? [...pinnedEvents.values()] : eventEntries;
  if (investigation && !pinnedOnly && !entries.some(event =>
    event.time === investigation.event.time && JSON.stringify(event) === investigation.key)) {
    entries = [...entries, investigation.event];
  }
  const eventsAcrossSources = entries.filter((event) => {
    const time = Date.parse(event.time);
    const matchesRelated = !relatedFilter || relatedFilter.fields.some(field =>
      event.details?.[field] === relatedFilter.value);
    const inInvestigation = !investigationBounds || (time >= investigationBounds[0] && time <= investigationBounds[1]);
    return inInvestigation && (includeVisits || !isRoutinePageLoad(event)) && matchesRelated && (!range || time >= sampledTime - range * hour && time <= sampledTime) &&
      (!category || (category === hostErrors ? hostCategories.has(event.component) && event.level === "error" : event.component === category)) &&
      matchesHttpEvidence(event, http, latency) && matchesEventQuery(event, query);
  });
  const inWindow = event => !bounds || (Date.parse(event.time) >= bounds[0] && (selectedWindow === windowCount - 1 ? Date.parse(event.time) <= bounds[1] : Date.parse(event.time) < bounds[1]));
  renderSourceBreakdown(eventsAcrossSources.filter(event => inWindow(event) && (!severities.size || severities.has(event.level))), site);
  const sourceEvents = site ? eventsAcrossSources.filter(event => event.site === site) : eventsAcrossSources;
  const scopedEvents = sourceEvents.filter(inWindow);
  for (const button of document.querySelectorAll("[data-severity]")) {
    const level = button.dataset.severity;
    button.setAttribute("aria-pressed", String(severities.has(level)));
    button.querySelector("strong").textContent = scopedEvents.filter((event) => event.level === level).length;
  }
  matchingEvents = scopedEvents.filter((event) => !severities.size || severities.has(event.level));
  const direction = byId("event-order").value === "oldest" ? 1 : -1;
  matchingEvents.sort((first, second) => direction * (Date.parse(first.time) - Date.parse(second.time)));
  const terminal = byId("investigation-terminal");
  const output = investigation ? investigationText(investigationBounds, investigationPreviewLimit) : "";
  if (terminal.textContent !== output) {
    terminal.textContent = output;
    byId("investigation-copy-status").textContent = "";
  }
  const brief = byId("evidence-brief");
  const briefOutput = investigation ? evidenceBrief(investigationBounds) : "";
  if (brief.textContent !== briefOutput) {
    brief.textContent = briefOutput;
    byId("evidence-brief-status").textContent = "";
  }
  byId("copy-evidence-brief").disabled = !briefOutput;
  byId("copy-investigation").disabled = !output;
  byId("download-investigation").disabled = !output;
  renderChart(investigationBounds, sourceEvents.filter(event => !severities.size || severities.has(event.level)));
  const rows = matchingEvents.slice(0, visibleCount);
  byId("event-count").textContent = matchingEvents.length
    ? `Showing ${rows.length} of ${matchingEvents.length} events`
    : pinnedOnly && !pinnedEvents.size ? "No pinned events"
      : !includeVisits && entries.some(isRoutinePageLoad) ? "No matching events. Routine page loads are hidden."
      : "No matching events";
  const filtersActive = Boolean(phrase || site || category || range || http || latency || selectedWindow !== null ||
    relatedFilter || severities.size || includeRoutinePageLoads || pinnedOnly || investigation);
  byId("reset-empty-results").hidden = !filtersActive || matchingEvents.length > 0;
  byId("clear-filters").hidden = !filtersActive || matchingEvents.length === 0;
  renderActiveFilters();
  updateSavedViewActions();
  const showMore = byId("show-more");
  const nextCount = Math.min(pageSize(), matchingEvents.length - rows.length);
  showMore.hidden = nextCount === 0;
  const showHundred = byId("show-up-to-hundred");
  const targetCount = Math.min(100, matchingEvents.length);
  showHundred.hidden = targetCount <= rows.length + nextCount;
  showHundred.textContent = `Show up to ${targetCount} events`;
  byId("show-less").hidden = rows.length <= pageSize();
  showMore.textContent = `Show ${nextCount} more events`;
  byId("export-events").disabled = !matchingEvents.length;
  byId("export-csv").disabled = !matchingEvents.length;
  byId("copy-filtered-counts").disabled = !matchingEvents.length;
  renderPinWorkspace();
  if (byId("json-panel").open) {
    const json = filteredJson();
    if (byId("event-json").textContent !== json) {
      byId("event-json").textContent = json;
      byId("copy-status").textContent = "";
    }
  }
  byId("copy-json").disabled = !matchingEvents.length;
  const list = byId("events");
  const rowKeys=rows.map(event=>JSON.stringify(event));
  // Preserve expanded text, clipboard feedback and actual focused nodes when
  // the rendered rows have not changed. Expanded explanations are refreshed
  // whenever the underlying evidence snapshot/freshness changes.
  const rowSignature=JSON.stringify([rowKeys,rows.map((event,index)=>pinnedEvents.has(rowKeys[index])),pinnedEvents.size,inspectedEvent,
    investigation?.key??null,byId("event-utc").getAttribute("aria-pressed"),
    inspectedEvent?[eventsUpdated,eventEvidenceRevision,byId("connection").dataset.stale,eventEvidenceProblem,matchingEvents.length]:null]);
  if(rowSignature===lastEventRowsSignature)return;
  lastEventRowsSignature=rowSignature;
  const active = list.contains(document.activeElement) ? document.activeElement : null;
  const focused = active?.closest("li")?.dataset.event;
  const focusedControl = active?.classList.contains("event-pin") ? ".event-pin"
    : active?.classList.contains("event-download") ? ".event-download"
    : active?.classList.contains("event-investigate") ? ".event-investigate"
    : active?.classList.contains("event-copy-summary") ? ".event-copy-summary"
    : active?.classList.contains("event-explain-ai") ? ".event-explain-ai"
    : active?.dataset.step ? `[data-step="${active.dataset.step}"]:enabled` : ".event-inspect";
  list.replaceChildren(...rows.map((event, index) => {
    const item = document.createElement("li");
    const badge = document.createElement("span");
    badge.className = "event-level";
    badge.dataset.level = event.level;
    badge.textContent = event.level;
    const detail = document.createElement("div");
    detail.className = "event-detail";
    const source = document.createElement("small");
    source.textContent = event.site + " · " + event.component;
    const key = JSON.stringify(event);
    const pinned = pinnedEvents.has(key);
    item.dataset.event = key;
    if (investigation?.key === key) {
      item.dataset.investigationAnchor = "";
      source.append(" · Investigation starting point");
    }
    if (pinned) {
      const marker = document.createElement("small");
      marker.className = "event-pinned";
      marker.textContent = "Pinned";
      source.append(" · ", marker);
    }
    const inspect = document.createElement("button");
    inspect.type = "button";
    inspect.className = "event-inspect";
    inspect.textContent = event.message;
    inspect.setAttribute("aria-expanded", String(inspectedEvent === key));
    if (inspectedEvent === key) inspect.setAttribute("aria-controls", "inspected-event-json");
    inspect.addEventListener("click", () => {
      inspectedEvent = inspectedEvent === key ? null : key;
      renderEvents();
    });
    detail.append(inspect, source);
    const time = document.createElement("time");
    time.dateTime = event.time;
    time.textContent = timeFormat.format(new Date(event.time));
    item.append(badge, detail, time);
    if (inspectedEvent === key) {
      if (event.details) detail.append(eventContext(event));
      const json = document.createElement("pre");
      json.className = "event-json";
      json.id = "inspected-event-json";
      json.tabIndex = 0;
      json.setAttribute("aria-label", "Event JSON");
      json.textContent = JSON.stringify(event, null, 2);
      const actions = document.createElement("div");
      actions.className = "event-row-actions";
      // Keep the complete labels available to assistive technology while using
      // equivalent concise labels where the phone viewport is constrained.
      const labelAction = (button, fullLabel, shortLabel) => {
        button.setAttribute("aria-label", fullLabel);
        button.title = fullLabel;
        const full = document.createElement("span");
        full.className = "event-action-full";
        full.textContent = fullLabel;
        const short = document.createElement("span");
        short.className = "event-action-short";
        short.textContent = shortLabel;
        button.append(full, short);
      };
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "event-pin";
      labelAction(pin, pinned ? "Unpin event" : "Pin event", pinned ? "Unpin" : "Pin");
      pin.setAttribute("aria-pressed", String(pinned));
      pin.disabled=!pinned&&pinnedEvents.size>=200;
      if(pin.disabled)pin.title="Pin limit reached (200); unpin an event first";
      pin.addEventListener("click", () => {
        clearedPins = null;
        if (pinned) pinnedEvents.delete(key);
        else pinnedEvents.set(key, event);
        if (pinned && pinnedOnly) inspectedEvent = null;
        renderEvents();
      });
      const download = document.createElement("button");
      download.type = "button";
      download.className = "event-download";
      labelAction(download, "Download event JSON", "JSON");
      download.addEventListener("click", () => downloadFile(json.textContent, "application/json", "deployment-event.json"));
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "event-copy-summary";
      labelAction(copy, "Copy summary", "Copy");
      const copyStatus = document.createElement("span");
      copyStatus.setAttribute("role", "status");
      copy.addEventListener("click", async () => {
        try {
          await window.navigator.clipboard.writeText(
            `[${event.time}] ${event.level.toUpperCase()} · ${event.site} · ${event.component}\n${event.message}`,
          );
          copyStatus.textContent = "Summary copied";
        } catch {
          copyStatus.textContent = "Clipboard unavailable";
        }
      });
      const investigate = document.createElement("button");
      investigate.type = "button";
      investigate.className = "event-investigate";
      labelAction(investigate, "Investigate around this event", "Investigate");
      investigate.addEventListener("click", () => openInvestigation(event));
      actions.append(investigate, pin, download, copy, copyStatus);
      item.append(eventExplanationPanel(event, eventEntries, { live: liveMode,
        stale: byId("connection").dataset.stale === "true" || Boolean(eventEvidenceProblem) || Boolean(liveMode && (!eventsUpdated || Date.now()-Date.parse(eventsUpdated)>300000)),
        updated: eventsUpdated, key }), eventNavigation(index), actions, json);
    }
    return item;
  }));
  if (focused) {
    const row = [...list.children].find(item => item.dataset.event === focused);
    const control = row?.querySelector(focusedControl);
    if (control) control.focus({ preventScroll: true });
    else if (focusedControl === ".event-pin" && pinnedOnly) byId("pinned-events").focus({ preventScroll: true });
    else if (row) row.querySelector(".event-inspect")?.focus({ preventScroll: true });
    else byId("event-query").focus({ preventScroll: true });
  }
}

function formatBytes(bytes) {
  const gib = 1024 ** 3;
  return bytes >= gib ? (bytes / gib).toFixed(1) + " GiB" : Math.round(bytes / 1024 ** 2) + " MiB";
}

function renderHost(host) {
  if (!host) return;
  const hours = Math.floor(host.uptime / 3600);
  const days = Math.floor(hours / 24);
  byId("host-uptime").textContent = days ? `Uptime ${days}d ${hours % 24}h` : `Uptime ${hours}h ${Math.floor(host.uptime / 60) % 60}m`;
  byId("host-load").textContent = host.load[0].toFixed(2);
  byId("host-cores").textContent = `1-minute average · ${host.cores} CPU${host.cores === 1 ? "" : "s"}`;
  byId("host-load-history").textContent = `5-min ${host.load[1].toFixed(2)} · 15-min ${host.load[2].toFixed(2)}`;
  const perCore=host.load[0]/host.cores;
  byId("host-load-indicator").textContent = `${perCore.toFixed(2)} per CPU · ${perCore>=2?"Elevated load":perCore>=1?"Review sustained load":"Below one per CPU"}. Load is not CPU utilization.`;
  for (const resource of ["memory", "swap", "disk"]) {
    const { used, total } = host[resource];
    const meter = byId(resource + "-meter");
    meter.hidden = total === 0;
    meter.value = total ? Math.round(100 * used / total) : 0;
    meter.dataset.pressure = String(total > 0 && used / total >= .85);
    const details=byId(resource + "-details");
    const percent=total?100*used/total:0;
    details.textContent=total?`${percent.toFixed(1)}% used · ${formatBytes(total-used)} remaining capacity · ${percent>=95?"Critical pressure":percent>=85?"Elevated pressure":"Below 85%"}`:"No configured capacity; utilization not measured";
    details.dataset.tone=total&&percent>=85?"warning":"normal";
    byId(resource + "-amount").textContent = total ? formatBytes(used) + " / " + formatBytes(total) : "Unconfigured";
  }
}

function renderAttention(sites, security) {
  const issues = [];
  const offline = sites.find(site => !site.online);
  const failed = sites.find(site => site.failed);
  for (const site of sites) {
    if (!site.online) issues.push(`${site.domain} is offline`);
    if (site.failed) issues.push(`${site.domain} has a failed deployment`);
    if (!site.timer && !site.sharedTimer && !site.manualDeploy) issues.push(`${site.domain} fallback timer is inactive`);
  }
  if (!security.auditActive) issues.push("System audit is inactive");
  if (!security.fail2ban) issues.push("SSH protection is inactive");
  if (!security.integrityTimer) issues.push("File integrity timer is inactive");
  if (security.integrity === "changes") issues.push("File integrity changes detected");
  if (security.integrity === "failed") issues.push("File integrity scan failed");

  const status = byId("attention-status");
  status.parentElement.dataset.state = issues.length ? "attention" : "healthy";
  const message = issues.length ? `${issues.length} active ${issues.length === 1 ? "issue" : "issues"}` : "No active issues in the latest sample";
  if (status.textContent !== message) status.textContent = message;
  const next = byId("attention-next");
  next.hidden = !issues.length;
  next.textContent = offline
    ? "First check: verify " + offline.domain + " from outside the server."
    : failed
      ? "First check: inspect the latest failed release for " + failed.domain + " in the Event log."
      : security.integrity === "changes" || security.integrity === "failed"
        ? "First check: review the file integrity event before accepting a new baseline."
        : issues.length ? "First check: review the affected sensor or timer before making changes." : "";
  const list = byId("attention-items");
  list.hidden = !issues.length;
  integrityAttention = security.integrity === "changes" ? { sites, security } : null;
  if (!integrityAttention) currentIntegrityEvent = null;
  const signature = JSON.stringify(issues);
  if (signature !== list.dataset.signature) {
    list.dataset.signature = signature;
    list.replaceChildren(...issues.map(issue => {
      const item = document.createElement("li");
      if (issue === "File integrity changes detected") item.append(integrityDetails);
      else item.textContent = issue;
      return item;
    }));
  }
}

function renderSecurityOperations(events, now, updated) {
  const recent = events.filter(event => {
    const time = Date.parse(event.time);
    return time >= now - 24 * hour && time <= now;
  });
  const blocked = new Set(recent.filter(event => event.component === "Fail2ban" && event.details?.action === "blocked")
    .map(event => event.details.sourceIp).filter(Boolean));
  byId("soc-ssh").textContent = updated ? blocked.size : "—";
  byId("soc-audit").textContent = updated ? recent.filter(event => event.component === "Auditd").length : "—";
  byId("soc-integrity").textContent = updated ? recent.filter(event => event.component === "AIDE" && ["warning", "error"].includes(event.level)).length : "—";
  byId("soc-freshness").textContent = updated ? "Collected " + timestamp(updated) : "Security event snapshot unavailable";
  if (liveMode) {
    const panel = byId("security-coverage");
    panel.hidden = false;
    renderMonitoringCoverage(panel, monitoringCoverage({
      security: commandSnapshot?.security,
      statusAt: commandSnapshot?.sampled, eventsAt: updated, events,
      logUnavailable: Boolean(eventEvidenceProblem),
      unavailable: byId("connection").dataset.stale === "true",
    }), category => openSecurityLog(category));
  }
  const alerts = recent.filter(event => event.component === "SOC");
  byId("soc-alert-status").textContent = updated
    ? alerts.length + " alerts in the last 24 hours"
    : "Security event snapshot unavailable";
  const list = byId("soc-alerts");
  list.hidden = !alerts.length;
  list.replaceChildren(...alerts.slice(0, 5).map(event => {
    const item = document.createElement("li");
    item.textContent = timestamp(event.time) + " · " + event.message;
    return item;
  }));
}

function renderTraffic(events, now, updated) {
  const bySite = new Map();
  for (const event of events) {
    const time = Date.parse(event.time);
    if (event.site === "ssh.osher.cc" || event.component !== "Visits" || !(time >= now - 24 * hour && time <= now)) continue;

    if (!bySite.has(event.site)) bySite.set(event.site, { loads: 0, measuredStatus:0, clientErrors: 0, serverErrors: 0, times: [] });
    const counts = bySite.get(event.site);
    const { httpStatus, originResponseMs } = event.details || {};
    counts.loads++;
    if (Number.isInteger(httpStatus) && httpStatus>=100 && httpStatus<=599) counts.measuredStatus++;
    if (Number.isInteger(httpStatus) && httpStatus >= 400 && httpStatus < 500) counts.clientErrors++;
    if (Number.isInteger(httpStatus) && httpStatus >= 500 && httpStatus < 600) counts.serverErrors++;
    if (Number.isFinite(originResponseMs) && originResponseMs >= 0) counts.times.push(originResponseMs);
  }

  const rows = [...bySite].sort(([left], [right]) => left.localeCompare(right)).map(([site, counts]) => {
    const row = document.createElement("tr");
    const title = document.createElement("th");
    title.scope = "row";
    title.textContent = site;
    row.append(title);
    const times = counts.times.sort((left, right) => left - right);
    const p95 = times[Math.ceil(times.length * 0.95) - 1];
    row.title=`HTTP status measured for ${counts.measuredStatus} of ${counts.loads} visits; latency measured for ${times.length}.`;
    for (const value of [counts.loads, `${counts.clientErrors} / ${counts.serverErrors}`, p95 === undefined ? "—" : `${p95} ms`]) {
      row.insertCell().textContent = value;
    }
    return row;
  });
  const coverage=byId("traffic-coverage");
  const loads=[...bySite.values()].reduce((n,value)=>n+value.loads,0);
  const measuredStatus=[...bySite.values()].reduce((n,value)=>n+value.measuredStatus,0);
  const measuredLatency=[...bySite.values()].reduce((n,value)=>n+value.times.length,0);
  const sparseLatency=[...bySite.values()].filter(value=>value.times.length>0&&value.times.length<20).length;
  coverage.hidden=!updated;
  coverage.textContent=updated?`Website page-load sample: ${measuredStatus}/${loads} with HTTP outcomes · ${measuredLatency}/${loads} with latency. Missing measurements are not successes or failures.${sparseLatency?` ${sparseLatency} site P95 estimate${sparseLatency===1?" has":"s have"} fewer than 20 latency samples; treat cautiously.`:""}`:"";
  coverage.title=eventEvidenceProblem?"Retained measurements unverified":"Website measurements exclude the terminal gateway and private AI workspace";
  const includeTerminal = liveMode;
  const terminalTraffic = terminalEvidence?.traffic;
  if (includeTerminal) {
    const row = document.createElement("tr");
    const measured = terminalTraffic?.state === "measured";
    row.id = measured ? "traffic-terminal-measured" : "traffic-terminal-unmeasured";
    const label = document.createElement("th");
    label.scope = "row";
    label.textContent = "ssh.osher.cc";
    row.append(label);
    if (measured) {
      const counts = terminalTraffic.totals;
      for (const value of [counts.page_loads, counts.http_4xx + " / " + counts.http_5xx, formatTrafficP95(counts.http_latency_p95)]) {
        row.insertCell().textContent = value;
      }
    } else {
      const coverage = row.insertCell();
      coverage.colSpan = 3;
      coverage.textContent = terminalTraffic?.state === "stale" ? "Traffic sample stale" : "Not collected at this origin";
    }
    renderTerminalTrafficDetails(byId("terminal-traffic-details"), terminalTraffic);
    rows.push(row);
    const ai = document.createElement("tr");
    ai.id = "traffic-ai-unmeasured";
    const aiLabel = document.createElement("th");
    aiLabel.scope = "row";
    aiLabel.textContent = aiHost;
    ai.append(aiLabel);
    const aiCoverage = ai.insertCell();
    aiCoverage.colSpan = 3;
    aiCoverage.textContent = aiEvidence?.traffic || "Not collected for this private workspace";
    rows.push(ai);
  }
  byId("traffic-rows").replaceChildren(...rows);
  byId("traffic-table").hidden = !rows.length;
  const empty = byId("traffic-empty");
  empty.hidden = rows.length > Number(includeTerminal && terminalTraffic?.state !== "measured") + Number(includeTerminal);
  const message = updated ? "No retained page loads in the last 24 hours" : "Log snapshot unavailable";
  if (empty.textContent !== message) empty.textContent = message;
}

export function renderStatus(data) {
  const { sites, security } = data;
  if (liveMode) {
    const sampled = Date.parse(data.sampled);
    if (sampled < Date.parse(commandSnapshot?.sampled)) return;
    improvementSites = sites;
    trackDeployObservations(sites, data.sampled);
    commandSnapshot = { sites, security, host: data.host, sampled: data.sampled };
  }
  if (liveMode) { updatePrivateOnlineHeadline(); updateContinuity(); }
  else {
    const onlineCount = sites.filter(site => site.online).length;
    byId("live").textContent = sites.length ? onlineCount + "/" + sites.length : "–";
    byId("metrics-availability").dataset.state = !sites.length ? "unknown"
      : onlineCount === sites.length ? "online" : "attention";
  }
  byId("building").textContent = sites.filter((site) => site.deploying).length;
  const independentSites = sites.filter(site => !site.sharedTimer && !site.manualDeploy);
  if (liveMode) updatePrivateFallbackHeadline();
  else byId("fallback").textContent = independentSites.filter((site) => site.timer).length + "/" + independentSites.length;
  const siteGrid = byId("sites");
  const siteSignature=JSON.stringify(sites);
  const replaceSites=!liveMode||siteSignature!==lastSiteSignature;
  if(replaceSites)lastSiteSignature=siteSignature;
  const focusedSiteControl = siteGrid.contains(document.activeElement) ? document.activeElement : null;
  const focusedSite = focusedSiteControl?.closest("[data-site-domain]");
  const focusIndex = focusedSite ? [...focusedSite.querySelectorAll("a[href],button:not([disabled])")].indexOf(focusedSiteControl) : -1;
  if (replaceSites && terminalSiteCard) {
    for (const child of Array.from(siteGrid.children)) if (child !== terminalSiteCard.card && child !== aiSiteCard?.card) child.remove();
    terminalSiteCard.card.before(...sites.map(renderSite));
  } else if(replaceSites)siteGrid.replaceChildren(...sites.map(renderSite));
  if (replaceSites && focusedSite && focusIndex >= 0) {
    const replacement = [...siteGrid.querySelectorAll("[data-site-domain]")].find(card => card.dataset.siteDomain === focusedSite.dataset.siteDomain);
    const control = replacement?.querySelectorAll("a[href],button:not([disabled])")[focusIndex];
    (control || byId("sites-heading")).focus({preventScroll:true});
  }
  byId("sample").textContent = "Updated " + timestamp(data.sampled);
  const audit = byId("audit-status");
  audit.textContent = security.auditActive ? "Active" : "Inactive";
  audit.dataset.tone = security.auditActive ? "ok" : "error";
  audit.hidden = false;
  byId("audit-watches").textContent = security.audit?.watches ?? "—";
  byId("audit-lost").textContent = security.audit?.lost ?? "—";
  const ssh = byId("ssh-status");
  ssh.textContent = security.fail2ban ? "Active" : "Inactive";
  ssh.dataset.tone = security.fail2ban ? "ok" : "error";
  ssh.hidden = false;
  byId("ssh-blocked").textContent = security.ssh?.banned ?? "—";
  byId("ssh-failures").textContent = security.ssh?.failed ?? "—";
  const [label, tone] = {
    clean: ["Baseline matches", "ok"],
    changes: ["Changes detected", "warn"],
    running: ["Scanning", "warn"],
    pending: ["Awaiting scan", "warn"],
    failed: ["Scan failed", "error"],
  }[security.integrity];
  byId("integrity-status").textContent = label;
  byId("integrity-status").dataset.tone = tone;
  byId("integrity-status").hidden = false;
  byId("last-scan").textContent = timestamp(security.lastScan);
  byId("next-scan").textContent = security.integrityTimer ? timestamp(security.nextScan) : "Timer inactive";
  renderHost(data.host);
  renderAttention(sites, security);
  const sourceSelect = byId("event-site");
  for (const site of sites) {
    if (![...sourceSelect.options].some((option) => option.value === site.domain)) {
      sourceSelect.add(new Option(site.domain, site.domain));
    }
  }
  sampledTime = Date.parse(data.sampled);
  clockOffset = sampledTime - Date.now();
  updateOperationsStatus(data, openInvestigation);
  if (liveMode) {
    const verdict = inspectEventSnapshot(data.events);
    if (verdict.ok && !verdict.unavailable) renderEventSnapshot(data.events);
    else if (verdict.ok && !eventsUpdated) renderEventSnapshot(data.events);
    else markLogUnavailable(verdict.ok ? "No fresh event data received" : verdict.reason);
  } else renderEventSnapshot(data.events);
  updateBuildCountdowns();
  sessionChanges.observe(data,{available:!liveMode||byId("connection").dataset.stale==="false"});
}

function markLogUnavailable(reason) {
  eventEvidenceProblem = reason;
  updateLogFreshness();
  renderEvents();
}
function updateLogFreshness() {
  const element = byId("event-evidence-note");
  if (!liveMode) { element.hidden = true; return; }
  const age = eventsUpdated ? Date.now() - Date.parse(eventsUpdated) : Infinity;
  const stale = age > 5 * 60_000;
  const message = eventEvidenceProblem || (stale ? "Event collection unavailable or delayed" : "");
  const changed=element.dataset.evidenceMessage!==message;
  element.dataset.evidenceMessage=message;
  element.hidden = !message;
  const label = message ? `${message}. ${eventsUpdated ? "Showing the last retained collection; absence of new entries is not evidence of no incidents." : "No event collection has been verified."}` : "";
  if (element.textContent !== label) element.textContent = label;
  updateOperationsAvailability(byId("connection").dataset.stale === "false", message);
  const freshness = byId("soc-freshness");
  if (message && eventsUpdated) freshness.textContent = "Last retained collection · " + timestamp(eventsUpdated) + " · unverified";
  byId("traffic-evidence-state").hidden=!message;
  // Age transitions can occur without any network response. Repaint independent
  // evidence consumers on the transition, not on every one-second countdown.
  if(changed){renderReadiness();renderSecurityOperations(eventEntries,Date.now(),eventsUpdated);
    if(message&&eventsUpdated)freshness.textContent="Last retained collection · " + timestamp(eventsUpdated) + " · unverified";
  }
}
function renderEventSnapshot(events, source = "poll") {
  if (eventsUpdated && (!events.updated || Date.parse(events.updated) < Date.parse(eventsUpdated) ||
      (Date.parse(events.updated) === Date.parse(eventsUpdated) && lastEventSource === "stream" && source !== "stream"))) {
    updateOperationsEvents({ updated: eventsUpdated, entries: eventEntries });
    updateInsights();
    updateCommandCenter();
    updateDeploymentProgress();
    renderImprovement();
    renderReadiness();
    renderIntegrityAttention();
    renderEvents();
    return;
  }
  eventEvidenceProblem = "";
  lastEventSource = source;
  const changed=events.entries!==eventEntries&&(events.entries.length!==eventEntries.length||
    events.entries.some((event,index)=>JSON.stringify(event)!==JSON.stringify(eventEntries[index])));
  if(changed){eventEntries=events.entries;eventEvidenceRevision++;}
  // Preserve the search-index WeakMap keys and existing event identities for
  // identical retained collections, even if the collector timestamp advances.
  updateOperationsEvents({...events,entries:eventEntries});
  sampledTime = Math.max(sampledTime, Date.parse(events.updated) || 0);
  const sourceSelect = byId("event-site");
  const activeSource = sourceSelect.value;
  const currentSources = new Set(["", "server", ...improvementSites.map(site => site.domain), ...eventEntries.map(event => event.site), ...(liveMode ? ["ssh.osher.cc", aiHost] : []), activeSource]);
  if (liveMode) for (const option of [...sourceSelect.options]) if (!currentSources.has(option.value)) option.remove();
  const knownSources = new Set([...sourceSelect.options].map(option => option.value));
  for (const source of currentSources) {
    if (source && !knownSources.has(source)) sourceSelect.add(new Option(source, source));
  }
  eventsUpdated = events.updated;
  updateLogFreshness();
  updateInsights();
  updateCommandCenter();
  updateDeploymentProgress();
  updateContinuity();
  renderImprovement();
  renderReadiness();
  renderIntegrityAttention();
  const categorySelect = byId("event-category");
  for (const category of [...new Set(["SOC", "Auditd", "Fail2ban", "AIDE", "Deploy", ...eventEntries.map(event => event.component)])].sort()) {
    if (![...categorySelect.options].some(option => option.value === category)) {
      categorySelect.add(new Option(category, category));
    }
  }
  renderTraffic(eventEntries, sampledTime, eventsUpdated);
  renderSecurityOperations(eventEntries, sampledTime, eventsUpdated);
  const hostEvents = eventEntries.filter(event => hostCategories.has(event.component) && Date.parse(event.time) >= sampledTime - 24 * hour && Date.parse(event.time) <= sampledTime);
  for (const [component, countId] of hostCategories) {
    byId(countId).textContent = hostEvents.filter(event => event.component === component).length;
  }
  byId("host-error-count").textContent = hostEvents.filter(event => event.level === "error").length;
  const update = byId("event-update");
  update.textContent = eventsUpdated ? "Collected " + timestamp(eventsUpdated) : "Log snapshot unavailable";
  update.title = eventsUpdated ? `Collection timestamp: ${eventsUpdated}` : "";
  renderEvents();
}

let refreshing = false;
let statusGeneration = 0;
let consecutivePollFailures = 0;
let nextPollAt = 0;
const headerSampleTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const statusMaxAge = 5 * 60_000;
function markStaleSiteCards() {
  lastSiteSignature="";
  for (const child of byId("sites").children) {
    if (child === terminalSiteCard?.card || child === aiSiteCard?.card) continue;
    const badge = child.querySelector(".badge");
    if (!badge || badge.dataset.stale === "true") continue;
    badge.title = "Last reported: " + badge.textContent;
    badge.textContent = "Status unverified";
    badge.dataset.tone = "warn";
    badge.dataset.stale = "true";
  }
}

function paintConnection(state, label) {
  const connection = byId("connection");
  connection.dataset.state = state;
  connection.dataset.stale = String(state !== "live");
  if (connection.textContent !== label) connection.textContent = label;
  if(liveMode)sessionChanges.connection(state==="live"?"fresh":"interrupted");
}
function markStatusUnavailable(state, label) {
  paintConnection(state, label);
  updateInsights();
  updateContinuity();
  markStaleSiteCards();
  updatePrivateOnlineHeadline();
  updatePrivateFallbackHeadline();
  byId("building").textContent = "–";
  updateCommandCenter();
  updateDeploymentProgress();
  renderImprovement();
  renderReadiness();
  renderSecurityOperations(eventEntries, Date.now(), eventsUpdated);
  byId("attention-status").parentElement.dataset.state = "unknown";
  byId("attention-status").textContent = "Live status unavailable. Previous results may be out of date.";
  byId("host-uptime").textContent = "Last reported host metrics · unverified";
  byId("host-heading").closest("section").dataset.stale = "true";
  byId("security-heading").closest("section").dataset.stale = "true";
  byId("status-sample-note").hidden = false;
  updateBuildCountdowns();
  updateLogFreshness();
  byId("attention-items").hidden = true;
  const next = byId("attention-next");
  next.textContent = "The dashboard will reconnect automatically. Wait for a fresh sample before acting.";
  next.hidden = false;
  renderEvents();
}
async function refresh(force = false) {
  if (refreshing || document.hidden || (!force && Date.now() < nextPollAt)) return;
  if (window.navigator.onLine === false) {
    if (byId("connection").dataset.state !== "offline") markStatusUnavailable("offline", "Offline");
    return;
  }
  refreshing = true;
  const attempt = statusGeneration;
  const retry = byId("refresh-status");
  retry.disabled = true;
  retry.textContent = "Refreshing…";
  try {
    const response = await fetch("api/status", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("Status unavailable");
    const data = await response.json();
    if (attempt !== statusGeneration || window.navigator.onLine === false) return;
    const verdict = inspectStatusSnapshot(data);
    if (!verdict.ok) throw new Error(verdict.reason);
    const time = Date.parse(data.sampled);
    if (time < Date.parse(commandSnapshot?.sampled)) return;
    const sample = byId("connection-sample");
    sample.dateTime = new Date(time).toISOString();
    sample.textContent = headerSampleTime.format(new Date(time));
    sample.title = "Most recent server sample: " + timestamp(data.sampled);
    sample.hidden = false;
    const delayed = Date.now() - time > statusMaxAge;
    paintConnection(delayed ? "delayed" : "live", delayed ? "Data delayed" : "Live");
    updateOperationsAvailability(!delayed);
    byId("host-heading").closest("section").dataset.stale = String(delayed);
    byId("security-heading").closest("section").dataset.stale = String(delayed);
    byId("status-sample-note").hidden = !delayed;
    renderStatus(data);
    if (delayed) markStatusUnavailable("delayed", "Data delayed");
    consecutivePollFailures = 0;
  } catch {
    if (attempt === statusGeneration) {
      consecutivePollFailures += 1;
      markStatusUnavailable("retrying", "Reconnecting");
    }
  } finally {
    refreshing = false;
    retry.disabled = false;
    retry.textContent = "Refresh status";
    const active = improvementSites.some(site => site.deploying || site.building);
    nextPollAt = Date.now() + (consecutivePollFailures
      ? Math.min(60_000, 10_000 * 2 ** Math.min(consecutivePollFailures, 3))
      : active ? 5_000 : 20_000);
  }
}

function openSecurityLog(category) {
  clearEventFilters();
  byId("event-range").value = category === "Lynis" ? "" : "24";
  byId("event-category").value = category;
  resetEventRows();
  byId("activity-heading").scrollIntoView?.();
}

for (const button of document.querySelectorAll("[data-soc-view], [data-event-preset]")) {
  button.addEventListener("click", () => {
    clearEventFilters();
    byId("event-range").value = "24";
    byId("event-category").value = button.dataset.socView ?? button.dataset.eventPreset;
    for (const level of button.dataset.levels?.split(" ") ?? []) severities.add(level);
    resetEventRows();
    if (button.dataset.socView) byId("activity-heading").scrollIntoView?.();
  });
}

for (const id of ["event-query", "event-site", "event-category", "event-http", "event-latency"]) {
  byId(id).addEventListener("input", resetEventRows);
}
byId("event-range").addEventListener("input", () => {
  endInvestigation();
  selectedWindow = null;
  selectedWindowBounds = null;
  updateChartSelection();
  resetEventRows();
});
for (const button of document.querySelectorAll("[data-range]")) {
  button.addEventListener("click", () => {
    endInvestigation();
    byId("event-range").value = button.dataset.range;
    selectedWindow = null;
    selectedWindowBounds = null;
    updateChartSelection();
    resetEventRows();
  });
}
for (const button of document.querySelectorAll("[data-severity]")) {
  button.addEventListener("click", () => {
    const level = button.dataset.severity;
    if (severities.has(level)) severities.delete(level);
    else severities.add(level);
    resetEventRows();
  });
}
function endInvestigation() {
  if (investigation) byId("event-order").value = investigation.previousOrder;
  investigation = null;
}

function clearEventFilters() {
  endInvestigation();
  for (const id of ["event-query", "event-site", "event-category", "event-range", "event-http", "event-latency"]) byId(id).value = "";
  severities.clear();
  includeRoutinePageLoads = false;
  selectedWindow = null;
  selectedWindowBounds = null;
  relatedFilter = null;
  pinnedOnly = false;
}

for (const button of document.querySelectorAll("[data-http-preset],[data-latency-preset]")) {
  button.addEventListener("click", () => {
    clearEventFilters(); byId("event-category").value = "Visits";
    byId("event-http").value = button.dataset.httpPreset || "";
    byId("event-latency").value = button.dataset.latencyPreset || "";
    resetEventRows();
  });
}
byId("clear-filters").addEventListener("click", () => {
  clearEventFilters();
  resetEventRows();
});
byId("reset-empty-results").addEventListener("click", () => {
  clearEventFilters();
  resetEventRows();
  byId("event-query").focus();
});
byId("investigation-radius").addEventListener("change", () => {
  selectedWindow = null;
  selectedWindowBounds = null;
  resetEventRows();
});
byId("copy-evidence-brief").addEventListener("click", async () => {
  const brief = byId("evidence-brief");
  const output = brief.textContent;
  if (!output) return;
  let message;
  try {
    await window.navigator.clipboard.writeText(output);
    message = "Safe brief copied";
  } catch {
    message = "Clipboard unavailable. Select and copy the brief.";
  }
  if (brief.textContent === output) byId("evidence-brief-status").textContent = message;
});
byId("copy-investigation").addEventListener("click", async () => {
  const output = byId("investigation-terminal").textContent;
  if (!output) return;
  let message;
  try {
    await window.navigator.clipboard.writeText(output);
    message = "Output copied";
  } catch {
    message = "Clipboard unavailable. Download the log instead.";
  }
  if (byId("investigation-terminal").textContent === output) {
    byId("investigation-copy-status").textContent = message;
  }
});
byId("download-investigation").addEventListener("click", () => {
  if (investigation) downloadFile(investigationText(investigationWindow()), "text/plain;charset=utf-8", "investigation.log.txt");
});
byId("close-investigation").addEventListener("click", () => {
  endInvestigation();
  selectedWindow = null;
  selectedWindowBounds = null;
  resetEventRows();
  byId("event-query").focus();
});
byId("clear-related").addEventListener("click", () => {
  relatedFilter = null;
  resetEventRows();
  byId("event-query").focus();
});
byId("include-routine-page-loads").addEventListener("click", () => {
  includeRoutinePageLoads = !includeRoutinePageLoads;
  resetEventRows();
});
byId("pinned-events").addEventListener("click", () => {
  pinnedOnly = !pinnedOnly;
  resetEventRows();
});
byId("event-utc").addEventListener("click", ({ currentTarget }) => {
  currentTarget.setAttribute("aria-pressed", String(currentTarget.getAttribute("aria-pressed") !== "true"));
  renderEvents();
});
byId("event-order").addEventListener("change", resetEventRows);
eventPageSize.addEventListener("change", resetEventRows);
document.addEventListener("keydown", (event) => {
  if (event.key !== "/" || event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest?.("input, textarea, select, [contenteditable]")) return;
  event.preventDefault();
  byId("event-query").focus();
});
byId("show-up-to-hundred").addEventListener("click", () => {
  visibleCount = Math.min(100, matchingEvents.length);
  renderEvents();
  (byId("show-more").hidden ? byId("show-less") : byId("show-more")).focus({preventScroll:true});
});
byId("show-less").addEventListener("click", () => {
  resetEventRows();
  (byId("show-more").hidden ? byId("event-query") : byId("show-more")).focus();
});
byId("show-more").addEventListener("click", () => {
  const previousCount = visibleCount;
  visibleCount = Math.min(visibleCount + pageSize(), matchingEvents.length);
  const wasFocused = document.activeElement === byId("show-more");
  renderEvents();
  if (wasFocused && byId("show-more").hidden) byId("events").children[previousCount]?.querySelector(".event-inspect")?.focus({preventScroll:true});
});
byId("copy-filtered-counts").addEventListener("click", async () => {
  const text = eventCountBrief(matchingEvents, eventsUpdated);
  try { await window.navigator.clipboard.writeText(text);
    byId("filtered-counts-status").textContent = text === eventCountBrief(matchingEvents,eventsUpdated) ? "Counts copied" : "Previous selection copied";
  } catch { byId("filtered-counts-status").textContent = "Clipboard unavailable"; }
});
byId("export-events").addEventListener("click", () => {
  downloadFile(filteredJson(), "application/json", "deployment-events.json");
});
byId("export-csv").addEventListener("click", () => {
  downloadFile(filteredCsv(), "text/csv;charset=utf-8", "deployment-events.csv");
});
byId("json-panel").addEventListener("toggle", () => {
  if (byId("json-panel").open) byId("event-json").textContent = filteredJson();
});
byId("copy-json").addEventListener("click", async () => {
  const value = filteredJson();
  try {
    await navigator.clipboard.writeText(value);
    byId("copy-status").textContent = value === filteredJson() ? "Copied" : "Copied the previous selection";
  } catch {
    byId("copy-status").textContent = "Clipboard unavailable. Select the JSON to copy it.";
  }
});
export function startRefresh(update) {
  setInterval(() => {
    if (document.hidden) return;
    const sample = Date.parse(commandSnapshot?.sampled);
    if (liveMode && byId("connection").dataset.state === "live"
        && Number.isFinite(sample) && Date.now() - sample > statusMaxAge) {
      markStatusUnavailable("delayed", "Data delayed");
    }
    updateBuildCountdowns();
    updateLogFreshness();
    updateCommandCenter();
    updateDeploymentProgress();
  }, 1000);
  if (liveMode) {
    setInterval(() => update(), 5000);
    const resume = () => { if (!document.hidden) update(true); };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", () => { statusGeneration++; markStatusUnavailable("offline", "Offline"); });
  }
  update(true);
}

function startEventStream() {
  const status = byId("event-stream");
  status.hidden = false;
  status.textContent = "Polling";
  if (!window.WebSocket) return;
  let reconnectDelay = 5000;
  let current, retryTimer;
  const schedule = () => {
    if (retryTimer !== undefined || window.navigator.onLine === false) return;
    retryTimer = setTimeout(() => { retryTimer = undefined; connect(); }, reconnectDelay);
    reconnectDelay = Math.min(60_000, reconnectDelay * 2);
  };
  const connect = () => {
    if (current || window.navigator.onLine === false) return;
    const url = new URL("/api/events", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    let socket;
    try { socket = new window.WebSocket(url); }
    catch { status.textContent = "Polling"; schedule(); return; }
    current = socket;
    socket.addEventListener("open", () => {
      if (current !== socket) return;
      status.textContent = "Stream connected";
    });
    socket.addEventListener("message", ({ data }) => {
      if (current !== socket || typeof data !== "string" || data.length > 16_000_000) return;
      try {
        const events = JSON.parse(data);
        const verdict = inspectEventSnapshot(events);
        if (!verdict.ok || verdict.unavailable) { markLogUnavailable(verdict.reason || "Stream has no collection evidence"); return; }
        status.textContent = "Live stream";
        reconnectDelay = 5000;
        renderEventSnapshot(events, "stream");
      } catch { markLogUnavailable("Unreadable event stream response"); }
    });
    socket.addEventListener("close", () => {
      if (current !== socket) return;
      current = undefined;
      status.textContent = "Polling";
      schedule();
    });
    socket.addEventListener("error", () => {
      if (current !== socket) return;
      status.textContent = "Polling";
      socket.close?.();
    });
  };
  window.addEventListener("online", () => {
    if (retryTimer !== undefined) { clearTimeout(retryTimer); retryTimer = undefined; }
    connect();
  });
  window.addEventListener("offline", () => {
    if (retryTimer !== undefined) { clearTimeout(retryTimer); retryTimer = undefined; }
    const socket = current; current = undefined; socket?.close?.();
    status.textContent = "Offline";
  });
  connect();
}

export function startLive() {
  const commandPanel = byId("command-center");
  const retry = byId("refresh-status");
  retry.hidden = false;
  retry.addEventListener("click", () => refresh(true));
  commandPanel.addEventListener("focusout", () => queueMicrotask(updateCommandCenter));
  commandPanel.addEventListener("click", event => {
    const hash = event.target.closest("a")?.hash;
    const target = hash && byId(hash.slice(1));
    if (target?.tagName === "DETAILS") target.open = true;
  });
  liveMode = true;
  updateSectionNavigation();
  insights=mountInsights(location.hostname,commandPanel,{
    storage:{
      getItem:key=>window.localStorage.getItem(key),
      setItem:(key,value)=>window.localStorage.setItem(key,value),
      removeItem:key=>window.localStorage.removeItem(key),
    },
    copy:text=>window.navigator.clipboard.writeText(text),
    inspect:(group,scope)=>{
      clearEventFilters();
      const source=byId("event-site"),category=byId("event-category"),range=byId("event-range");
      if([...source.options].some(o=>o.value===group.source)) source.value=group.source;
      if(group.category!=="Other"&&[...category.options].some(o=>o.value===group.category))category.value=group.category;
      if(![...range.options].some(o=>o.value===String(scope.hours)))range.add(new Option("Last "+scope.hours+" hours",String(scope.hours)));
      range.value=String(scope.hours);
      severities.add(group.level);
      visibleCount=pageSize();
      renderEvents();
      byId("activity-heading").focus();byId("activity-heading").scrollIntoView?.();
    },
  });
  if(insights){
    const link=document.createElement("a");link.href="#operations-insights";link.textContent="Operations insights";
    commandPanel.querySelector(".command-quick").append(link);
  }
  terminalSiteCard = buildTerminalSiteCard();
  byId("sites").classList.add("has-private-terminal");
  const eventSource = byId("event-site");
  eventSource.add(new Option(aiHost, aiHost));
  aiSiteCard = mountPrivateAi(aiHost, {
    onView: view => {
      aiEvidence = view;
      sessionChanges.iface("ai.osher.cc",view.state);
      updatePrivateOnlineHeadline();
      renderTraffic(eventEntries, sampledTime, eventsUpdated);
      updateOperationsAi(view);
      renderReadiness();
    },
    onEvents: () => {
      clearEventFilters();
      eventSource.value = aiHost;
      visibleCount = pageSize();
      renderEvents();
      byId("activity-heading").focus();
      byId("activity-heading").scrollIntoView?.();
    },
  });
  byId("sites").append(terminalSiteCard.card, aiSiteCard.card);
  const backupCard = mountPrivateBackup(privateBackupHost(location.hostname), byId("private-interfaces"));
  continuity = mountContinuity(location.hostname, byId("private-interfaces"));
  renderReadiness();
  byId("metrics-availability-label").textContent = "Services verified online";
  byId("terminal-availability-headline").hidden = false;
  const gitSection = document.createElement("section");
  gitSection.setAttribute("aria-labelledby", "github-build-heading");
  const gitHeading = document.createElement("h3");
  gitHeading.className = "visually-hidden";
  gitHeading.id = "github-build-heading";
  gitHeading.textContent = "GitHub Actions builds";
  gitSection.append(gitHeading);
  byId("deploy-run-empty").before(gitSection);
  paintGitHubBuilds = mountGitHubBuildStatus(gitSection,
    () => byId("connection").dataset.stale === "false" ? improvementSites : [], {
      terminalCard: byId("private-terminal-release"),
      onAiEvidence: aiSiteCard.update,
      onBackupEvidence: (sample, now) => {
        standbySnapshot = sample;
        backupCard?.update(sample, now);
        updateContinuity();
      },
      onTerminalAvailability: updatePrivateOnlineHeadline,
      onTerminalTimer: updatePrivateFallbackHeadline,
      onTerminalEvidence: view => {
        const trafficChanged = JSON.stringify(terminalEvidence?.traffic) !== JSON.stringify(view.traffic);
        terminalEvidence = view;
        if (trafficChanged) renderTraffic(eventEntries, sampledTime, eventsUpdated);
        terminalSiteCard.update(view);
        updateOperationsTerminal(view);
        renderReadiness();
      },
    });
  updateDeploymentProgress();
  primeEventAiAvailability();
  byId("live-controls").hidden = false;
  byId("host-activity").hidden = false;
  const views = {
    overview: {},
    builds: { category: "Build" },
    rollbacks: { query: "rollback" },
    integrity: { category: "AIDE", level: "warning" },
    visits: { category: "Visits" },
  };
  for (const button of document.querySelectorAll("[data-live-view], [data-host-view]")) {
    button.addEventListener("click", () => {
      const hostView = button.dataset.hostView;
      const { query = "", category = "", level = "" } = hostView
        ? { category: hostView === "errors" ? hostErrors : hostView }
        : views[button.dataset.liveView];
      clearEventFilters();
      byId("event-query").value = query;
      byId("event-range").value = hostView ? "24" : "";
      const select = byId("event-category");
      if (![...select.options].some(option => option.value === category)) select.add(new Option(category, category));
      select.value = category;
      if (level) severities.add(level);
      resetEventRows();
      byId("activity-heading").scrollIntoView?.({ block: "start" });
    });
  }
  startRefresh(refresh);
  startEventStream();
}
