import { normalizeObservation, observedChanges, buildSessionLedger, filterSessionChanges, sessionChangeCounts } from "../deployment-console/session-changes.js";
import { reportChoices, validatedFavoriteIds, readReportFavorites, sortedReportRows, aggregateReportMessage, reportCsv } from "../deployment-console/report-tools.js";
import { compileEventQuery, matchesEventQuery, matchesHttpEvidence, viewPreferences, readView, eventCountBrief, comparePinned } from "../deployment-console/event-log-tools.js";
import { githubRunStatus, selectGitHubRuns } from "../deployment-console/github-build-status.js";
import { inspectStatusSnapshot, inspectEventSnapshot, spreadsheetCell, EVENT_LIMIT } from "../deployment-console/snapshot-validation.js";
import { privateAiHost, privateAiStatus } from "../deployment-console/private-ai-status.js";
import { terminalTrafficView } from "../deployment-console/terminal-traffic.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { terminalDeploymentStatus, terminalPackagingIncidents, terminalServingEvidence, terminalLiveStatus, terminalAvailability, privateOnlineSummary, privateFallbackSummary, terminalFallbackTimer } from "../deployment-console/terminal-release-status.js";

function trafficFixture(now = Date.now()) {
  const end = Math.floor(now / 1000) * 1000;
  return {state:"measured",source:"authenticated-terminal-gateway",generated_at:end,
    window_start:end-86_100_000,process_started:end-3600_000,partial:true,active_ws:1,
    totals:{page_loads:8,http_2xx:12,http_3xx:0,http_4xx:2,http_5xx:1,http_aborted:0,
      ws_attempts:4,ws_accepted:3,ws_rejected:1,ws_completed:2,ws_errors:1,
      ws_client_bytes:45,ws_terminal_bytes:300,
      http_latency_p95:{samples:15,upper_ms:100,above_ms:50},
      ws_duration_p95:{samples:2,upper_ms:60_000,above_ms:10_000}}};
}
const trafficSample = trafficFixture();
assert.equal(terminalTrafficView(trafficSample).state, "measured");
assert.equal(terminalTrafficView(trafficSample, trafficSample.generated_at+180_001).state, "stale");
assert.equal(terminalTrafficView({...trafficSample,source:"public"}).state, "missing");
assert.equal(terminalTrafficView({...trafficSample,generated_at:Date.now()+60_000}).state, "missing");
const terminalRepo = "shalev-os/osher-terminal";
const terminalSHA = "b".repeat(40);
const countedSites = ["osher.cc","deploy.osher.cc","mazonhaosher.co.il"].map(domain=>({domain, online:true}));
const at = Date.parse("2026-12-18T18:36:00.000Z");
assert.equal(privateAiHost("osher.cc"), null);
assert.equal(privateAiStatus({ source:"local-service-listener", state:"online", observed_at:at },at).state,"online");
assert.equal(privateAiStatus({ source:"local-service-listener", state:"offline", observed_at:at },at).state,"offline");
assert.equal(privateAiStatus({ source:"local-service-listener", state:"online", observed_at:at },at+90_001).state,"unverified");
assert.equal(privateAiStatus({ source:"local-service-listener", state:"online", observed_at:at+1 },at).state,"unverified");
const checkedTerminal = {source:"authenticated-terminal-roundtrip",state:"online",observed_at:at};
assert.equal(terminalAvailability(checkedTerminal,at),"online");
const liveServices = { source: "terminal-origin-listener", active: true, observed_at: at };
assert.equal(terminalLiveStatus(true, "unverified", liveServices, at), true);
assert.equal(terminalLiveStatus(true, "unverified", liveServices, at + 90_001), false);
assert.equal(terminalLiveStatus(true, "unverified", {...liveServices, active:false}, at), false);
assert.equal(terminalLiveStatus(false, "unverified", liveServices, at), false);
assert.equal(terminalLiveStatus(true, "offline", liveServices, at), false);
assert.equal(terminalLiveStatus(true, "online", null, at), true);
assert.equal(terminalAvailability({...checkedTerminal,state:"offline"},at),"offline");
assert.equal(terminalAvailability({...checkedTerminal,source:"verified-origin"},at),"unverified");
assert.equal(terminalAvailability({...checkedTerminal,observed_at:at+1},at),"unverified");
assert.equal(terminalAvailability(checkedTerminal,at+120001),"unverified");
assert.equal(privateOnlineSummary(countedSites,"online").count,"4/4");
assert.equal(privateOnlineSummary(countedSites,"origin-online").count,"4/4");
assert.equal(privateOnlineSummary([], "origin-online").terminal,"Terminal origin online");
assert.equal(privateOnlineSummary(countedSites,"unverified").count,"3/4");
assert.equal(privateOnlineSummary(countedSites,"offline").terminal,"Terminal offline");
assert.equal(privateOnlineSummary([...countedSites,countedSites[0]],"online").count,"3/4");
assert.equal(privateOnlineSummary([...countedSites,{domain:"other.test",online:true}],"unverified").count,"3/4");
assert.equal(privateOnlineSummary([],"unverified").count,"–/4");
const activeTimer = { active:true, observed_at:at, next_at:at+60_000 };
const timerSites = countedSites.map(site=>({...site,timer:true}));
assert.equal(terminalFallbackTimer(activeTimer,at),activeTimer.next_at);
assert.equal(terminalFallbackTimer({...activeTimer,active:false},at),null);
assert.equal(terminalFallbackTimer({...activeTimer,next_at:at},at),null);
assert.equal(terminalFallbackTimer({...activeTimer,observed_at:at-90001},at),null);
assert.equal(privateFallbackSummary(timerSites,activeTimer.next_at),"4/4");
assert.equal(privateFallbackSummary(timerSites,null),"3/4");
assert.equal(privateFallbackSummary([],null),"–/4");
const fixedTime = Date.parse("2026-12-18T18:00:00.000Z");
const terminalRun = (created_at) => ({id:52, path:".github/workflows/package-terminal-design.yml",
  head_branch:"main", head_sha:terminalSHA, head_repository:{full_name:terminalRepo}, event:"push",
  created_at, status:"completed", conclusion:"success" });
const terminalPackage = { runs:[terminalRun(new Date(fixedTime).toISOString())], fetched:fixedTime };
const terminalProof = { source:"verified-origin", verified:true, release:terminalSHA, observed_at:fixedTime };
assert.equal(terminalDeploymentStatus(undefined,undefined,fixedTime).publication,"Publication unverified");
assert.equal(terminalDeploymentStatus(terminalPackage,undefined,fixedTime).packaging,"Package ready in GitHub");
assert.equal(terminalDeploymentStatus(terminalPackage,undefined,fixedTime).publication,"Publication unverified");
assert.equal(terminalDeploymentStatus(terminalPackage,terminalProof,fixedTime).publication,"Publication verified");
assert.equal(terminalDeploymentStatus(terminalPackage,{...terminalProof,release:"a".repeat(40)},fixedTime).publication,"Publication unverified");
assert.equal(terminalDeploymentStatus(terminalPackage,{...terminalProof,observed_at:fixedTime-300001},fixedTime).publication,"Publication unverified");
assert.equal(terminalDeploymentStatus(terminalPackage,{...terminalProof,source:"github"},fixedTime).publication,"Publication unverified");
assert.equal(terminalDeploymentStatus({ ...terminalPackage,runs:[{...terminalPackage.runs[0],event:"pull_request"}]},null,fixedTime).id,undefined);

const installedProof = { fallback:{source:"verified-installed-origin",release:terminalSHA,result:"matched",checked_at:fixedTime} };
assert.equal(terminalDeploymentStatus(terminalPackage,installedProof,fixedTime).publication,"Origin verified");
assert.equal(terminalDeploymentStatus(terminalPackage,{fallback:{...installedProof.fallback,release:"c".repeat(40)}},fixedTime).publication,"Publication unverified");
assert.equal(terminalDeploymentStatus(terminalPackage,{fallback:{...installedProof.fallback,result:"drift"}},fixedTime).publication,"Publication unverified");
assert.equal(terminalDeploymentStatus(terminalPackage,{fallback:{...installedProof.fallback,checked_at:fixedTime-26*3600_000-1}},fixedTime).publication,"Publication unverified");
assert.equal(terminalAvailability(installedProof.fallback,fixedTime),"unverified");
assert.equal(terminalServingEvidence(installedProof, fixedTime).revision, terminalSHA);
assert.equal(terminalServingEvidence({fallback:{...installedProof.fallback, result:"drift"}}, fixedTime), null);
assert.equal(terminalServingEvidence(installedProof, fixedTime+26*3600_000+1), null);
assert.equal(terminalServingEvidence({...terminalProof, observed_at:fixedTime+1}, fixedTime), null);
const failedTerminalPackage = {...terminalPackage, runs:[{...terminalPackage.runs[0], conclusion:"failure"}]};
assert.equal(terminalPackagingIncidents(failedTerminalPackage, fixedTime).entries[0].site, "ssh.osher.cc");
assert.equal(terminalPackagingIncidents(terminalPackage, fixedTime).entries.length, 0);
assert.equal(terminalPackagingIncidents(failedTerminalPackage, fixedTime + 300_001).available, false);
for (const patch of [{event:"pull_request"}, {head_branch:"dev"}, {path:"another.yml"},
  {head_repository:{full_name:"fork/staged"}}, {conclusion:"cancelled"}, {status:"in_progress"}]) {
  const runs = [{...failedTerminalPackage.runs[0], ...patch}];
  assert.equal(terminalPackagingIncidents({...failedTerminalPackage,runs}, fixedTime).entries.length, 0);
}

const live = process.argv.includes("--live");
const pilotPreview = process.argv.includes("--pilot-preview");
const root = new URL("../deployment-console/", import.meta.url);
// Keep the touch-target rules under the existing mobile-only breakpoint.
const responsiveCss = await readFile(new URL("console.css", root), "utf8");
const touchRules = responsiveCss.match(/\/\* Keep compact desktop controls;[\s\S]*?\*\/\s*@media([^{}]+)\{([\s\S]+?)\n\}/);
assert.ok(touchRules, "Mobile touch-target rules are present");
assert.match(touchRules[1], /max-width:650px/);
assert.match(touchRules[1], /pointer:coarse/);
assert.match(touchRules[2], /main button,main select,main summary\{min-height:44px\}/);
assert.match(touchRules[2], /main button\{min-width:44px\}/);
assert.match(touchRules[2], /\.site-card \.mobile-site-details,\.log-controls select\{min-height:44px\}/);
const html = await readFile(new URL("index.html", root), "utf8");
const dom = new JSDOM(html, {
  pretendToBeVisual: true,
  url: live ? "https://deploy.osher.cc/" : pilotPreview
    ? "http://127.0.0.1:8080/deployment-console/?pilot=improvements"
    : "https://osher.cc/deployment-console/",
});
globalThis.document = dom.window.document;
globalThis.location = dom.window.location;
globalThis.Option = dom.window.Option;
globalThis.window = dom.window;
const mobileMedia = new window.EventTarget();
mobileMedia.matches = false;
window.matchMedia = () => mobileMedia;
const drawer = document.getElementById("mobile-navigation");
// jsdom has no dialog top layer; real focus trapping is covered by browser testing.
drawer.showModal = () => { drawer.open = true; };
drawer.close = () => { drawer.open = false; drawer.dispatchEvent(new window.Event("close")); };
window.HTMLElement.prototype.scrollIntoView = () => {};
let socket;
window.WebSocket = class extends window.EventTarget {
  constructor(url) {
    super();
    assert.equal(live, true, "The public demo must not open a production WebSocket");
    assert.equal(String(url), "wss://deploy.osher.cc/api/events");
    socket = this;
  }
};
let copiedText = "";
Object.defineProperty(dom.window.navigator, "clipboard", {
  value: { writeText: async (value) => { copiedText = value; } },
});

const byId = (id) => document.getElementById(id);
const events = () => [...byId("events").children];
const scenario = (mode) => document.querySelector(`[data-scenario="${mode}"]`).click();
const time = new Date().toISOString();
const site = {
  domain: "osher.cc", name: "Test site", mark: "TS", online: true, timer: true,
  repo: "shalev-os/oshercc", release: "0123456789abcdef0123456789abcdef01234567",
  published: time, signal: time, lastCheck: time,
  lastTimer: time, nextBuild: new Date(Date.now() + 180000).toISOString(),
};
const event = {
  site: "server", component: "AIDE", time, level: "success",
  message: "Protected files match the integrity baseline",
  details: {
    baseline: "matched", outcome: "verified", source: "systemd journal",
    unit: "osher-integrity-check.service", processId: 42, priority: 6,
  },
};
const snapshot = {
  sites: [site],
  security: { auditActive: true, audit: {watches: 8, lost: 0}, fail2ban: true, ssh: {banned: 1, failed: 8}, integrity: "clean", integrityTimer: true, nextScan: time, lastScan: time },
  events: { entries: [event], updated: time },
  host: {
    uptime: 90000, load: [.42, .28, .15], cores: 2,
    memory: { used: 90, total: 100 }, swap: { used: 0, total: 0 }, disk: { used: 45, total: 100 },
  },
  sampled: time,
};
const fetchBlob = globalThis.fetch;
let requests = 0;
let statusUnavailable = false;
let alternateSnapshot;
let aiRequests = 0;
let aiCapabilityChecks = 0;
let githubChecks = 0;
globalThis.fetch = async (url, options) => {
  if (url === "/api/github-build-status") {
    assert.equal(live, true, "The public demo must never poll GitHub");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.cache, "no-store");
    githubChecks++;
    const repo = "shalev-os/oshercc";
    const built = { id: 41, path: ".github/workflows/deploy.yml", head_branch: "main",
      head_sha: "a".repeat(40), head_repository: { full_name: repo },
      event: "push", run_started_at: time, created_at: time, status: "completed", conclusion: "success" };
    const send = { ...built, id: 42, path: ".github/workflows/trigger-linux-deploy.yml",
      event: "workflow_run", source_run_id: 41, conclusion: "failure" };
    return { ok: true, json: async () => ({ schema: 1, repos: {
      [repo]: { runs: [built, send], fetched: Date.now() },
      [terminalRepo]: { runs: [terminalRun(time)], fetched: Date.now() },
    }, interfaces: { "osher-terminal": {
      fallback:{...installedProof.fallback,checked_at:Date.now()},
      host_health:{source:"terminal-origin-listener",active:true,observed_at:Date.now()},
      traffic:trafficFixture(),
      timer:{active:true,observed_at:Date.now(),next_at:Date.now()+60_000},
    }, "osher-ai":{source:"local-service-listener",state:"online",observed_at:Date.now()}, "osher-backup":{source:"standby-monitor",tunnel:{state:"online",observed_at:Date.now()-1000},terminal:{state:"offline",observed_at:Date.now()-1000},sync:{observed_at:Date.now()-1000,completed:4,total:4}} } }) };
  }
  if (url === "/api/event-explain") {
    assert.equal(live, true, "Public demo must never request AI");
    if (options?.method !== "POST") {
      aiCapabilityChecks++;
      return { ok: true, json: async () => ({ enabled: true }) };
    }
    aiRequests++;
    const facts = JSON.parse(options.body);
    assert.deepEqual(Object.keys(facts).sort(), ["category", "type", "level", "status", "ms",
      "nearbyErrors", "nearbyServerErrors", "stale"].sort());
    assert.equal(facts.type, "integrity-clean");
    return { ok: true, json: async () => ({ explanation: {
      summary: "Mock AI interpretation", impact: "No impact confirmed",
      checks: "Review scan scope", uncertainty: "One retained scan",
    } }) };
  }
  requests++;
  assert.equal(live, true, "The public demo must not request production data");
  assert.equal(url, "api/status");
  return { ok: !statusUnavailable, json: async () => alternateSnapshot ?? snapshot };
};
const setInterval = globalThis.setInterval;
const scheduled = [];
globalThis.setInterval = (_, delay) => {
  scheduled.push(delay);
  return 0;
};
try {
  const { ready } = await import(new URL("entry.js", root));
  const themeChoices = [...document.querySelectorAll("[data-theme-choice]")];
  const setThemeChoice = (select, value) => {
    select.value = value;
    select.dispatchEvent(new window.Event("change"));
  };
  assert.equal(themeChoices.length, 1, "One shared theme selector");
  assert.equal(document.querySelector(".bar [data-theme-choice]"), null, "Theme options are not visible in the header");
  assert.ok(document.querySelector("#mobile-navigation [data-theme-choice]"), "Theme options live in the dashboard menu");
  assert.equal(themeChoices[0].value, "system", "Unset preference follows the device");
  mobileMedia.matches = true;
  mobileMedia.dispatchEvent(new window.Event("change"));
  assert.equal(document.documentElement.dataset.theme, "dark");
  mobileMedia.matches = false;
  mobileMedia.dispatchEvent(new window.Event("change"));
  assert.equal(document.documentElement.dataset.theme, "light");
  setThemeChoice(themeChoices[0], "dark");
  assert.equal(document.documentElement.dataset.theme, "dark");
  assert.equal(window.localStorage.getItem("osher.theme.v1"), "dark");
  setThemeChoice(themeChoices[0], "system");
  assert.equal(themeChoices[0].value, "system");
  mobileMedia.matches = true;
  mobileMedia.dispatchEvent(new window.Event("change"));
  assert.equal(document.documentElement.dataset.theme, "dark");
  mobileMedia.matches = false;
  mobileMedia.dispatchEvent(new window.Event("change"));
  assert.equal(document.documentElement.dataset.theme, "light");
  setThemeChoice(themeChoices[0], "light");
  assert.equal(byId("private-interfaces").hidden, !live);
  assert.equal(byId("private-ai-open")?.getAttribute("href") ?? null, live ? `https://${["ai", "osher", "cc"].join(".")}/` : null);
  if (live) {
    const aiInterface = byId("private-ai-open").closest("article");
    assert.equal(aiInterface.parentElement, byId("private-interfaces"));
    assert.equal(byId("private-ai-open").getAttribute("referrerpolicy"), "no-referrer");
    assert.match(aiInterface.textContent, /Origin (online|unverified)/);
  }
  assert.equal(byId("terminal-availability-headline").hidden, !live);
  assert.equal(byId("metrics-availability-label").textContent, live ? "Services verified online" : "Sites online");
  assert.equal(byId("private-terminal-open").getAttribute("href"), live ? "https://ssh.osher.cc/" : null);
  assert.equal(byId("private-terminal-git").getAttribute("href"), live ? "https://github.com/shalev-os/osher-terminal" : null);
  await ready;
  await new Promise(setImmediate);
  assert.equal(Boolean(byId("private-backup-status")), live);
  assert.equal(Boolean(byId("continuity-assessment")), live);
  assert.equal(Boolean(byId("operations-insights")), live);
  if(live){
    assert.match(byId("operations-insights").textContent,/Private retained-evidence workbench/);
    assert.match(byId("operations-insights").textContent,/retained logs: fresh/);
    assert.ok(document.querySelector('.command-quick a[href="#operations-insights"]'));
  }
  if (live) {
    const continuity = byId("continuity-assessment");
    assert.match(continuity.textContent, /Primary websites: 1\/3 verified online · 1\/3 observed/);
    assert.match(continuity.textContent, /Restore drillUnverified/);
    assert.match(continuity.textContent, /Automatic failoverUnverified/);
    assert.match(continuity.textContent, /Standby terminalVerified offline/);
    assert.match(continuity.textContent, /Source syncComplete · 4\/4/);
  }
  if (live) {
    const standby = byId("private-backup-status");
    assert.match(standby.textContent, /automatic failover not verified/);
    assert.match(standby.textContent, /Tunnel: Verified online/);
    assert.match(standby.textContent, /Terminal: Verified offline/);
    assert.match(standby.textContent, /Source sync: complete · 4\/4/);
    assert.match(standby.textContent, /Standby needs attention/);
    assert.match(standby.textContent, /UTC/);
  }
  assert.equal(byId("refresh-rate"), null);
  assert.equal(byId("refresh"), null);
  assert.deepEqual(scheduled, live ? [15000, 1000, 5000] : [1000]);
  assert.equal(githubChecks, live ? 1 : 0);
  assert.equal(byId("terminal-incident-source").hidden, !live);
  assert.equal([...byId("operations-source").options].some(o => o.value === "ssh.osher.cc"), live);
  assert.equal(byId("operations-incident-source").options[1].textContent, live ? "ssh.osher.cc" : "Private terminal");
  if (live) {
    assert.equal(byId("sites").querySelectorAll(".site-card").length, snapshot.sites.length + 2);
    assert.match(byId("terminal-production-site").textContent, /ssh\.osher\.cc/);
    assert.match(byId("terminal-production-site").textContent, /Availability unverified/);
    assert.match(byId("terminal-production-site").textContent, /Origin verified/);
    assert.equal(byId("terminal-production-site").querySelector(".badge").textContent, "Live");
    assert.equal(byId("terminal-production-site").querySelector(".site-url").getAttribute("href"), "https://ssh.osher.cc/");
    assert.match(byId("release-readiness-heading").closest("section").textContent, /ssh\.osher\.cc.*Live · origin\/server.*Terminal availability unverified/);
    const incidentSource = byId("operations-incident-source");
    incidentSource.value = "terminal";
    incidentSource.dispatchEvent(new window.Event("change"));
    assert.match(byId("operations-incidents").textContent, /No Terminal packaging failures reported/);
    incidentSource.value = "";
    incidentSource.dispatchEvent(new window.Event("change"));
    const terminalVerification = [...byId("operations-verification").querySelectorAll("tbody tr")].find(row => row.cells[0].textContent === "ssh.osher.cc");
    assert.equal(terminalVerification.cells[1].textContent, terminalSHA.slice(0,12));
    assert.equal(terminalVerification.cells[2].textContent, "Listener verified");
    assert.match(terminalVerification.cells[3].textContent, /^Installed revision matched approved release/);
    const operationsSource = byId("operations-source");
    operationsSource.value = "ssh.osher.cc";
    operationsSource.dispatchEvent(new window.Event("change"));
    assert.equal(byId("operations-verification").querySelectorAll("tbody tr").length, 1);
    operationsSource.value = "";
    operationsSource.dispatchEvent(new window.Event("change"));
    assert.match(byId("deploy-run-overview").textContent, /GitHub build succeeded · Delivery did not succeed/);
    assert.match(byId("terminal-deployment-progress").textContent,/^ssh\.osher\.cc.*Live/);
    assert.match(byId("private-terminal-release").textContent,/Package ready in GitHub.*Live/);
    assert.equal(byId("terminal-release-verification"),null);
    assert.doesNotMatch(byId("operations-verification").textContent,/Authenticated browser availability is checked separately/);
    assert.match(byId("private-terminal-release").querySelector("[data-terminal-timer]").textContent,/Fallback timer ·/);
    assert.equal(byId("fallback").textContent,"2/4");
    assert.equal(byId("terminal-deployment-progress").querySelector("a").href,"https://github.com/shalev-os/osher-terminal/actions/runs/52");
  } else {
    assert.equal(byId("terminal-deployment-progress"),null);
    assert.equal(byId("terminal-production-site"), null);
    assert.equal(byId("sites").querySelectorAll(".site-card").length, 3);
    assert.equal(byId("terminal-release-verification"),null);
    assert.equal(document.querySelector('a[href*="osher-terminal/actions"]'),null);
  }
  assert.equal(requests, live ? 1 : 0);
} finally {
  globalThis.setInterval = setInterval;
}

const manualGitHubLinks = [...document.querySelectorAll(".site-card .deploy-workflow:not([hidden])")];
assert.equal(manualGitHubLinks.length, live ? 1 : 0);
if (live) {
  assert.equal(manualGitHubLinks[0].href, "https://github.com/shalev-os/oshercc/actions/workflows/deploy.yml");
  assert.equal(manualGitHubLinks[0].target, "_blank");
  assert.equal(document.querySelector(".site-card .manual-deployment").hidden, true);
  assert.match(document.querySelector(".site-card .deploy-workflow-note").textContent, /Run workflow on main/);
}

const mobileDetail = () => document.querySelector(".mobile-site-details");
assert.equal(mobileDetail().getAttribute("aria-expanded"), "false");
assert.match(mobileDetail().getAttribute("aria-label"), /Deployment details for/);
mobileDetail().click();
assert.equal(mobileDetail().getAttribute("aria-expanded"), "true");
window.dispatchEvent(new window.Event("online"));
await new Promise(setImmediate);
assert.equal(mobileDetail().getAttribute("aria-expanded"), "true", "refresh keeps open mobile cards");
mobileDetail().click();
assert.equal(mobileDetail().getAttribute("aria-expanded"), "false");
mobileMedia.matches = true;
const triggers = [...document.querySelectorAll("[data-open-mobile-nav]")];
for (const trigger of triggers) {
  trigger.focus();
  trigger.click();
  assert.equal(drawer.open, true);
  drawer.querySelector("[data-close-mobile-nav]").click();
  assert.equal(drawer.open, false);
  assert.equal(document.activeElement, trigger);
}

const swipeEdge = byId("mobile-nav-swipe-edge");
const swipePanel = drawer.querySelector(".mobile-navigation-inner");
const pointer = (target, type, x, y, extra = {}) => {
  const event = new window.Event(type, {bubbles:true});
  const {timeStamp,...props} = extra;
  Object.assign(event, {pointerId:1,pointerType:"touch",isPrimary:true,clientX:x,clientY:y}, props);
  if (timeStamp !== undefined) Object.defineProperty(event,"timeStamp",{value:timeStamp});
  target.dispatchEvent(event);
};
function swipe(target, x, y, endX, endY, extra) {
  pointer(target,"pointerdown",x,y,extra);
  pointer(window,"pointerup",endX,endY,extra);
}
swipe(document.querySelector("main"),368,240,270,240);
swipe(swipeEdge,368,240,270,240,{pointerType:"mouse"});
swipe(swipeEdge,368,240,344,241);
swipe(swipeEdge,368,240,290,390);
pointer(swipeEdge,"pointerdown",368,240);
pointer(window,"pointermove",364,275);
pointer(window,"pointerup",255,280);
pointer(swipeEdge,"pointerdown",368,240);
pointer(window,"pointercancel",365,240);
pointer(window,"pointerup",270,240);
assert.equal(drawer.open,false,"non-edge, mouse, short, vertical and cancelled swipes do not open");
swipe(swipeEdge,368,240,272,247);
assert.equal(drawer.open,true,"left swipe from the right edge opens the drawer");
swipe(swipePanel,295,240,200,247);
assert.equal(drawer.open,true,"a left swipe does not close the open drawer");
const swipeInput = document.createElement("input");
swipePanel.append(swipeInput);
swipe(swipeInput,265,240,352,243);
swipeInput.remove();
assert.equal(drawer.open,true,"a swipe beginning inside an input does not close");
swipe(swipePanel,265,240,352,243);
assert.equal(drawer.open,false,"a right swipe on the drawer closes it");
assert.equal(document.activeElement,triggers[0],"swipe close restores the menu button focus");
pointer(swipeEdge,"pointerdown",368,240,{timeStamp:100});
pointer(window,"pointerup",334,248,{timeStamp:650});
assert.equal(drawer.open,false,"a short slow drag stays closed");
pointer(swipeEdge,"pointerdown",368,240,{timeStamp:700});
pointer(window,"pointerup",334,248,{timeStamp:810});
assert.equal(drawer.open,true,"a short horizontal flick opens");
pointer(swipePanel,"pointerdown",292,240,{timeStamp:900});
pointer(window,"pointerup",327,247,{timeStamp:1010});
assert.equal(drawer.open,false,"a short horizontal flick closes");
mobileMedia.matches = false;
swipe(swipeEdge,368,240,272,247);
assert.equal(drawer.open,false,"desktop ignores drawer gestures");
mobileMedia.matches = true;
triggers[1].click();
drawer.querySelector('a[href="#sites-heading"]').click();
assert.equal(drawer.open, false);
assert.equal(window.location.hash, "#sites-heading");
assert.equal(document.activeElement, byId("sites-heading"));
mobileMedia.matches = false;
assert.equal(byId("deploy-run-overview").hidden, !live);
assert.equal(byId("deploy-run-overview").parentElement.id, "overview");
assert(byId("deploy-run-overview").previousElementSibling.classList.contains("metrics"));
assert.equal(byId("deploy-run-empty").hidden, true);
assert.equal(byId("server-deploy-details").open, false);

assert.equal(byId("demo-controls").hidden, live);
const command = byId("command-center");
assert.equal(command.hidden, !live);
assert.equal([...document.querySelectorAll("[data-private-command-link]")].some(link => !link.hidden), live);
if (live) {
  assert.equal(command.dataset.state, "current");
  assert.match(document.querySelector(".release-readiness").textContent, /No matching publication proof retained/);
  assert.match(command.querySelector('[data-command="impact"]').textContent, /1\/1 sites reported online/);
  const details = byId("operations-release-verification");
  details.open = false;
  command.querySelector('a[href="#operations-release-verification"]').click();
  assert.equal(details.open, true, "Command center opens the target section");
} else {
  assert.equal(command.querySelector(".command-signal"), null);
  assert.equal(document.querySelector(".release-readiness"), null);
}

assert.equal(byId("improvement-proposal").hidden, !(live || pilotPreview));
assert.equal(byId("improvement-jump").hidden, !(live || pilotPreview));
if (live || pilotPreview) {
  const queue = byId("improvement-proposal");
  assert.equal(queue.querySelectorAll("article").length, 1);
  assert.match(queue.textContent, live ? /Built-in recommendation · read-only · no changes applied/
    : /fictional example · no changes applied/);
  assert.match(queue.textContent, live ? /1 without a matching retained record/ : /Sample: Studio Portfolio/);
  assert.equal(byId("improvement-jump").getAttribute("href"), "#improvement-proposal");
  assert.equal(queue.querySelector(".improvement-status").textContent, live ? "Suggestion only" : "Demo only");
  assert.deepEqual([...queue.querySelectorAll("dt")].map(el => el.textContent),
    [live ? "Available evidence" : "Sample evidence", "Evidence snapshot", "What this does not show", "Suggested improvement"]);
  assert.equal(queue.querySelectorAll("button, a, form").length, 0);
}
assert.equal(byId("live-controls").hidden, !live);
assert.equal(byId("portfolio-link").hidden, live);
assert.equal(byId("connection-summary").hidden, !live);
assert.equal(byId("activity-chart").children.length, 6);
assert.doesNotMatch(html, />\s*Checking\s*</i);
assert.equal(byId("audit-status").hidden, false);
assert.equal(byId("integrity-status").hidden, false);
assert.match(document.querySelector(".build-countdown").textContent, /^\d+m \d{2}s$/);
assert.equal(document.querySelector(".timer-state").textContent, "Timer running");
assert.ok(document.querySelector(".next-build").dateTime);
assert.equal(byId("audit-watches").textContent, "8");
assert.equal(byId("ssh-blocked").textContent, "1");

if (live) {
  assert.equal(requests, 2);
  assert.equal(byId("connection-sample").dateTime, time);
  statusUnavailable = true;
  window.dispatchEvent(new window.Event("online"));
  await new Promise(setImmediate);
  assert.equal(byId("connection").textContent, "Reconnecting");
  assert.equal(byId("attention-status").parentElement.dataset.state,"unknown");
  assert.equal(byId("status-sample-note").hidden,false);
  assert.equal(byId("host-heading").closest("section").dataset.stale,"true");
  assert.match(byId("host-uptime").textContent,/unverified/);
  assert.match(document.querySelector(".build-countdown").textContent,/Schedule unverified/);
  assert.equal(document.querySelector(".build-progress").hidden,true);
  assert.match(byId("operations-verification").textContent,/Unverified \(last sample\)/);
  assert.match(byId("operations-insights").textContent,/Status: connection unavailable/);
  assert.equal(byId("connection-sample").dateTime, time, "the last valid sample stays visible");
  assert.equal(byId("building").textContent, "–");
  assert.match(byId("continuity-assessment").textContent, /Primary websites: 0\/3 verified online · 0\/3 observed/);
  for (const card of [...byId("sites").children].filter(c => !["terminal-production-site", "ai-production-site"].includes(c.id))) {
    assert.equal(card.querySelector(".badge").textContent, "Status unverified");
    assert.equal(card.querySelector(".badge").dataset.tone, "warn");
    assert.match(card.querySelector(".badge").title, /Last reported:/);
  }
  statusUnavailable = false;
  window.dispatchEvent(new window.Event("online"));
  await new Promise(setImmediate);
  assert.equal(byId("connection").textContent, "Live");
  assert.match(byId("operations-insights").textContent,/Status: fresh/);
  assert.equal(byId("status-sample-note").hidden,true);
  assert.equal(byId("host-heading").closest("section").dataset.stale,"false");
  alternateSnapshot={...snapshot,host:{...snapshot.host,load:[null]}};
  byId("refresh-status").click();
  assert.equal(byId("refresh-status").disabled,true);
  await new Promise(setImmediate);
  assert.equal(byId("connection").textContent,"Reconnecting");
  assert.equal(byId("host-load").textContent,"0.42","Malformed data cannot replace the last valid sample");
  assert.equal(byId("refresh-status").disabled,false);
  alternateSnapshot=undefined;
  byId("refresh-status").click();
  await new Promise(setImmediate);
  assert.equal(byId("connection").textContent,"Live");
  for (const card of [...byId("sites").children].filter(c => !["terminal-production-site", "ai-production-site"].includes(c.id))) {
    assert.notEqual(card.querySelector(".badge").textContent, "Status unverified");
  }
  assert.equal(aiCapabilityChecks, 1, "The optional AI capability is checked once at startup");
  assert.equal(byId("traffic-table").hidden, false);
  assert.deepEqual([...byId("traffic-terminal-measured").cells].map(td=>td.textContent), ["ssh.osher.cc","8","2 / 1","≤ 100 ms"]);
  assert.equal(byId("terminal-traffic-details").hidden, false);
  assert.match(byId("terminal-traffic-details").textContent, /Partial coverage.*Active connections at sample time1.*Terminal payload bytes300/s);
  assert.match(byId("traffic-empty").textContent, /No retained page loads/);
  assert.equal(byId("connection").textContent, "Live");
  assert.equal(byId("live").textContent, "3/5");
  assert.match(byId("ai-production-site").textContent, /Origin online/);
  assert.match(byId("ai-command-status").textContent, /Origin online/);
  assert.match(byId("ai-security-coverage").textContent, /Cloudflare Access/);
  assert.match(byId("traffic-ai-unmeasured").textContent, /Not collected/);
  assert.ok([...byId("operations-source").options].find(o => o.value === privateAiHost(location.hostname)));
  assert.ok([...byId("event-site").options].find(o => o.value === privateAiHost(location.hostname)));
  assert.match(byId("operations-verification").textContent, /Origin online/);
  events()[0].querySelector(".event-inspect").click();
  await new Promise(setImmediate);
  const explanation = events()[0].querySelector(".event-explanation");
  assert.match(explanation.textContent, /Built-in explanation/);
  assert.equal(aiRequests, 0, "Opening an event never calls the model");
  assert.equal(aiCapabilityChecks, 1, "The built-in explanation makes no network request");
  assert.match(explanation.textContent, /Live log snapshot collected.*UTC/);
  assert.match(explanation.textContent, /no HTTP response records/);
  const generate = explanation.querySelector(".event-explain-ai");
  assert.equal(generate.hidden, false);
  generate.click();
  await new Promise(setImmediate);
  assert.equal(aiRequests, 1);
  assert.match(explanation.textContent, /Mock AI interpretation/);
  assert.match(explanation.textContent, /AI-generated interpretation/);
  events()[0].querySelector(".event-inspect").click();
  assert.equal(byId("integrity-status").textContent, "Baseline matches");
  assert.equal(byId("host-load").textContent, "0.42");
  assert.equal(byId("memory-meter").dataset.pressure, "true");
  assert.equal(byId("swap-meter").hidden, true);
  assert.match(events()[0].textContent, /Protected files match/);
  byId("json-panel").open = true;
  byId("json-panel").dispatchEvent(new dom.window.Event("toggle"));
  assert.deepEqual(JSON.parse(byId("event-json").textContent), [event]);
  document.querySelector('[data-live-view="integrity"]').click();
  assert.equal(events().length, 0);
  document.querySelector('[data-live-view="overview"]').click();
  assert.equal(events().length, 1);
  socket.dispatchEvent(new window.Event("open"));
  const push = new window.MessageEvent("message", {
    data: JSON.stringify({
      updated: new Date(Date.parse(time) + 1000).toISOString(),
      entries: Array.from({ length: 57 }, (_, index) => ({
        ...event,
        ...(index === 56 && { component: "Kernel", level: "error" }),
        message: index === 0 ? "Release event delivered by WebSocket" : `Earlier event ${index}`,
      })),
    }),
  });
  socket.dispatchEvent(push);
  assert.equal(byId("event-stream").textContent, "Live stream");
  assert.match(events()[0].textContent, /Release event delivered by WebSocket/);
  assert.equal(events().length, 5);
  assert.equal(byId("show-more").textContent, "Show 5 more events");
  byId("show-more").click();
  assert.equal(events().length, 10);
  byId("show-less").click();
  assert.equal(events().length, 5);
  byId("event-page-size").value = "50";
  byId("event-page-size").dispatchEvent(new window.Event("change"));
  assert.equal(events().length, 50);
  assert.equal(byId("show-more").textContent, "Show 7 more events");
  byId("show-more").click();
  assert.equal(events().length, 57);
  assert.equal(byId("show-more").hidden, true);
  assert.equal(byId("host-kernel-count").textContent, "1");
  assert.equal(byId("host-error-count").textContent, "1");
  document.querySelector('[data-host-view="errors"]').click();
  assert.equal(byId("event-range").value, "24");
  assert.equal(events().length, 1);
  assert.match(events()[0].textContent, /Kernel/);
} else {
  assert.equal(requests, 0);
  const includeLoads = byId("include-routine-page-loads");
  assert.equal(includeLoads.getAttribute("aria-pressed"), "false");
  assert.ok(events().every(row => !row.textContent.includes("Page loaded")), "routine loads stay out of the default view");
  assert.equal(byId("clear-filters").hidden, true, "the default hide is not an active user filter");
  includeLoads.click();
  assert.equal(includeLoads.getAttribute("aria-pressed"), "true");
  assert.ok(events().some(row => row.textContent.includes("Page loaded")));
  const sources = byId("source-breakdown");
  const consoleSource = sources.querySelector('[data-source="console.example"]');
  assert.match(consoleSource.textContent, /console\.example · 1/);
  consoleSource.click();
  assert.equal(byId("event-site").value, "console.example");
  assert.equal(events().length, 1);
  assert.equal(sources.querySelector('[data-source="console.example"]').getAttribute("aria-pressed"), "true");
  sources.querySelector('[data-source=""]').click();
  assert.equal(events().length, 5);
  const query = byId("event-query");
  query.value = "no matching sample event";
  query.dispatchEvent(new window.Event("input"));
  assert.equal(byId("reset-empty-results").hidden, false);
  byId("reset-empty-results").click();
  assert.equal(query.value, "");
  assert.equal(includeLoads.getAttribute("aria-pressed"), "false");
  includeLoads.click();
  assert.equal(events().length, 5);
  document.body.dispatchEvent(new window.KeyboardEvent("keydown", { key: "/", bubbles: true }));
  assert.equal(document.activeElement, byId("event-query"));
  const order = byId("event-order");
  const firstTime = events()[0].querySelector("time").dateTime;
  order.value = "oldest";
  order.dispatchEvent(new window.Event("change"));
  assert.ok(Date.parse(events()[0].querySelector("time").dateTime) < Date.parse(firstTime));
  order.value = "newest";
  order.dispatchEvent(new window.Event("change"));
  assert.equal(events()[0].querySelector("time").dateTime, firstTime);
  events()[0].querySelector(".event-inspect").click();
  events()[0].querySelector(".event-investigate").click();
  assert.equal(byId("investigation").hidden, false);
  assert.equal(order.value, "oldest");
  assert.equal(events().length, 3);
  assert.equal(events()[2].querySelector("time").dateTime, firstTime);
  assert.equal(events()[2].hasAttribute("data-investigation-anchor"), true);
  const terminal = byId("investigation-terminal");
  assert.match(terminal.textContent, /Investigation window: ±15m/);
  assert.match(terminal.textContent, /SELECTED EVENT/);
  assert.ok(terminal.textContent.includes(firstTime));
  assert.match(terminal.textContent, /SURROUNDING EVENTS \(2\)/);
  const brief = byId("evidence-brief");
  assert.match(brief.textContent, /EVIDENCE BRIEF/);
  assert.match(brief.textContent, /Causation: not established/);
  assert.match(brief.textContent, /Next check:/);
  assert.doesNotMatch(brief.textContent, /203\.0\.113\.|clientIp|portfolio\.example|Page loaded/);
  byId("copy-evidence-brief").click();
  await new Promise(setImmediate);
  assert.equal(copiedText, brief.textContent);
  byId("copy-investigation").click();
  await new Promise(setImmediate);
  assert.equal(copiedText, terminal.textContent);
  const radius = byId("investigation-radius");
  radius.value = "60";
  radius.dispatchEvent(new window.Event("change"));
  assert.match(byId("event-count").textContent, /of 7 events/);
  assert.match(terminal.textContent, /Investigation window: ±60m/);
  assert.match(terminal.textContent, /SURROUNDING EVENTS \(6\)/);
  const investigationAnchorClick = window.HTMLAnchorElement.prototype.click;
  let investigationDownload;
  window.HTMLAnchorElement.prototype.click = function () {
    investigationDownload = { filename: this.download, href: this.href };
  };
  try {
    byId("download-investigation").click();
    assert.equal(investigationDownload.filename, "investigation.log.txt");
    assert.equal(await (await fetchBlob(investigationDownload.href)).text(), terminal.textContent);
  } finally {
    window.HTMLAnchorElement.prototype.click = investigationAnchorClick;
  }
  const bucketCount = [...byId("activity-chart").querySelectorAll("strong")]
    .reduce((total, bucket) => total + Number(bucket.textContent), 0);
  assert.equal(bucketCount, 7);
  byId("close-investigation").click();
  assert.equal(byId("investigation").hidden, true);
  assert.equal(terminal.textContent, "");
  assert.equal(brief.textContent, "");
  assert.equal(order.value, "newest");
  document.querySelector('[data-event-preset="Fail2ban"]').click();
  assert.equal(events().length, 1);
  assert.match(events()[0].textContent, /blocked an SSH source/);
  byId("clear-filters").click();
  assert.equal(byId("audit-status").textContent, "Active");
  assert.equal(byId("integrity-status").textContent, "Baseline matches");
  assert.equal(byId("live").textContent, "3/3");
  assert.equal(byId("fallback").textContent, "3/3");
  assert.equal(document.querySelectorAll('#sites .timer-state[data-running="true"]').length, 3);
  assert.equal(byId("attention-items").hidden, true);
  assert.equal(byId("attention-next").hidden, true);
  assert.equal(byId("traffic-table").hidden, false);
  assert.equal(byId("traffic-rows").rows.length, 3);
  assert.equal(byId("ai-production-site"),null);
  assert.equal(byId("traffic-ai-unmeasured"),null);
  assert.equal(byId("ai-security-coverage"),null);
  assert.equal(byId("traffic-terminal-unmeasured"),null, "Public demo cannot expose the private endpoint.");
  assert.equal(byId("traffic-terminal-measured"),null);
  assert.equal(byId("terminal-traffic-details").hidden,true);
  const consoleTraffic = [...byId("traffic-rows").rows].find(row => row.cells[0].textContent === "console.example");
  assert.deepEqual([...consoleTraffic.cells].map(cell => cell.textContent), ["console.example", "1", "0 / 0", "9 ms"]);
  assert.equal(byId("sites").firstElementChild.querySelector(".build-window-note").textContent, "The fallback timer checks for a validated release.");
  byId("event-category").value = "Visits";
  byId("event-category").dispatchEvent(new dom.window.Event("input"));
  assert.equal(events()[0].querySelector(".event-context"), null);
  events()[0].querySelector(".event-inspect").click();
  assert.match(events()[0].querySelector(".event-context").textContent, /203\.0\.113\./);
  const description = events()[0].querySelector(".event-explanation");
  assert.match(description.textContent, /HTTP 200/);
  assert.match(description.textContent, /Measured: one request received a successful response/);
  assert.match(description.textContent, /0 of 1 retained HTTP response/);
  assert.match(description.textContent, /Sample log snapshot/);
  assert.equal(aiCapabilityChecks, 0);
  assert.doesNotMatch(description.textContent, /203\.0\.113\./);
  assert.equal(description.querySelector(".event-explain-ai"), null);
  assert.equal(aiRequests, 0);
  events()[0].querySelector(".copy-ip").click();
  await new Promise(setImmediate);
  assert.equal(copiedText, "203.0.113.42");
  assert.equal(events()[0].querySelector(".copy-ip").textContent, "Copied");
  events()[0].querySelector('[aria-label="Find events for IP 203.0.113.42"]').click();
  assert.equal(byId("related-filter").hidden, false);
  assert.equal(byId("related-value").textContent, "IP 203.0.113.42");
  assert.equal(events().length, 1);
  assert.equal(byId("event-category").value, "");
  byId("event-utc").click();
  assert.equal(byId("event-utc").getAttribute("aria-pressed"), "true");
  assert.match(events()[0].querySelector("time").textContent, /UTC/);
  byId("event-utc").click();
  byId("clear-related").click();
  assert.equal(byId("related-filter").hidden, true);
  includeLoads.click();
  events()[0].querySelector(".event-inspect").click();
  const pinnedMessage = events()[0].querySelector(".event-inspect").textContent;
  const firstRow = events()[0];
  assert.equal(firstRow.querySelector('[data-step="-1"]').disabled, true);
  firstRow.querySelector('[data-step="1"]').click();
  assert.equal(events()[1].querySelector(".event-inspect").getAttribute("aria-expanded"), "true");
  events()[1].querySelector('[data-step="-1"]').click();
  assert.equal(events()[0].querySelector(".event-inspect").getAttribute("aria-expanded"), "true");
  events()[0].querySelector(".event-copy-summary").click();
  await new Promise(setImmediate);
  assert.match(copiedText, /INFO · console\.example · Visits/);
  assert.ok(copiedText.endsWith(pinnedMessage));
  events()[4].querySelector(".event-inspect").click();
  events()[4].querySelector('[data-step="1"]').click();
  assert.equal(events().length, 10);
  assert.equal(events()[5].querySelector(".event-inspect").getAttribute("aria-expanded"), "true");
  byId("show-less").click();
  events()[0].querySelector(".event-inspect").click();
  const anchorClick = window.HTMLAnchorElement.prototype.click;
  let download;
  window.HTMLAnchorElement.prototype.click = function () {
    download = { filename: this.download, href: this.href };
  };
  try {
    events()[0].querySelector(".event-download").click();
    assert.equal(download.filename, "deployment-event.json");
    const response = await fetchBlob(download.href);
    assert.equal((await response.json()).message, pinnedMessage);
  } finally {
    window.HTMLAnchorElement.prototype.click = anchorClick;
  }
  events()[0].querySelector(".event-pin").click();
  assert.equal(byId("pinned-count").textContent, "1");
  assert.equal(events()[0].querySelector(".event-pinned").textContent, "Pinned");
  byId("pinned-events").click();
  scenario("rollback");
  assert.equal(byId("attention-status").parentElement.dataset.state, "attention");
  assert.equal(events().length, 1);
  assert.equal(events()[0].querySelector(".event-inspect").textContent, pinnedMessage);
  events()[0].querySelector(".event-inspect").click();
  events()[0].querySelector(".event-pin").click();
  assert.equal(events().length, 0);
  assert.match(byId("event-count").textContent, /No pinned events/);
  byId("pinned-events").click();
  scenario("healthy");
  assert.equal(byId("attention-status").parentElement.dataset.state, "healthy");
  assert.equal(events().length, 5);
  byId("clear-filters").click();
  assert.equal(document.querySelectorAll("[data-range]").length, 6);
  document.querySelector('[data-range="48"]').click();
  assert.equal(byId("event-range").value, "48");
  assert.match(byId("event-count").textContent, /of 12 events/);
  byId("clear-filters").click();
  const originalBuckets=[...byId("activity-chart").children].map(button=>button.getAttribute("aria-label"));
  byId("activity-chart").children[0].click();
  assert.deepEqual([...byId("activity-chart").children].map(button=>button.getAttribute("aria-label")),originalBuckets,"Selected time bucket cannot shrink or shift chart");
  assert.equal(byId("active-filters").hidden,false);
  assert.ok(byId("active-filters").querySelector('[data-filter-key="bucket"]'));
  assert.equal(events().length, Math.min(5, Number(byId("activity-chart").children[0].querySelector("strong").textContent)));
  byId("active-filters").querySelector('[data-filter-key="bucket"]').click();
  assert.equal(byId("active-filters").hidden,true);
  assert.equal(events().length, 5);
  const category = byId("event-category");
  category.value = "Visits";
  category.dispatchEvent(new dom.window.Event("input"));
  assert.equal(events().length, 5);
  events()[0].querySelector(".event-inspect").click();
  assert.equal(JSON.parse(events()[0].querySelector(".event-json").textContent).details.httpStatus, 200);
  byId("clear-filters").click();
  includeLoads.click();
  const range = byId("event-range");
  range.value = "48";
  range.dispatchEvent(new dom.window.Event("input"));
  assert.match(byId("event-count").textContent, /of 15 events/);
  range.value = "336";
  range.dispatchEvent(new dom.window.Event("input"));
  assert.match(byId("event-count").textContent, /of 17 events/);
  byId("clear-filters").click();
  const consoleCard = document.querySelector('[data-deploy-target="console.example"]').closest(".card");
  assert.match(consoleCard.querySelector(".build-window").textContent, /Next build time/);
  assert.equal(consoleCard.querySelector(".timer-state").textContent, "Timer running");
  assert.match(consoleCard.querySelector(".build-countdown").textContent, /^\d+m \d{2}s$/);
  assert.ok(consoleCard.querySelector(".next-build").dateTime);
  assert.equal(consoleCard.querySelector(".last-timer").parentElement.hidden, false);
  consoleCard.querySelector('[aria-label="Simulate deploy for console.example"]').click();
  assert.match(byId("scenario-description").textContent, /Simulated deployment for console\.example/);
  assert.equal(byId("fallback").textContent, "3/3");
  const demoActions = [...document.querySelectorAll(".workflow")];
  assert.equal(demoActions.length, 3);
  assert.equal(demoActions[1].href, "https://github.com/shalev-os/mazonhaosher/actions");
  document.querySelector('[aria-label="Simulate deploy for catalog.example"]').click();
  assert.match(byId("scenario-description").textContent, /Simulated deployment for catalog\.example/);
  assert.equal(byId("building").textContent, "1");
  scenario("deploying");
  assert.equal(byId("building").textContent, "1");
  assert.equal(document.querySelector(".build-state").textContent, "Building now");
  assert.equal(byId("host-load").textContent, "1.18");
  assert.match(byId("host-load-history").textContent,/5-min.*15-min/);
  assert.match(byId("host-load-indicator").textContent,/per CPU.*not CPU utilization/);
  for(const resource of ["memory","swap","disk"])assert.match(byId(resource+"-details").textContent,/remaining capacity|No configured capacity/);
  scenario("rollback");
  document.querySelector('[data-severity="error"]').click();
  assert.equal(events().length, 1);
  byId("json-panel").open = true;
  byId("json-panel").dispatchEvent(new dom.window.Event("toggle"));
  const matching = JSON.parse(byId("event-json").textContent);
  assert.equal(matching.length, 1);
  assert.match(matching[0].message, /Previous release restored/);
  assert.equal(matching[0].details.rollback, "restored");
  const warning = document.querySelector('[data-severity="warning"]');
  warning.click();
  assert.equal(events().length, 4);
  assert.equal(warning.getAttribute("aria-pressed"), "true");
  assert.deepEqual(JSON.parse(byId("event-json").textContent).map(event => event.level), ["error", "warning", "warning", "warning"]);
  warning.click();
  events()[0].querySelector(".event-inspect").click();
  assert.match(events()[0].querySelector(".event-context").textContent, /health checkfailed/i);
  assert.deepEqual(JSON.parse(events()[0].querySelector(".event-json").textContent), matching[0]);
  assert.equal(byId("export-csv").disabled, false);
  byId("clear-filters").click();
  scenario("integrity");
  assert.equal(byId("soc-ssh").textContent, "3");
  assert.equal(byId("soc-integrity").textContent, "1");
  assert.match(byId("soc-alerts").textContent, /3 distinct SSH sources/);
  document.querySelector('[data-soc-view="SOC"]').click();
  assert.equal(byId("event-category").value, "SOC");
  assert.equal(events().length, 1);
  byId("clear-filters").click();
  document.querySelector('[data-levels="warning error"]').click();
  assert.equal(byId("event-range").value, "24");
  assert.equal(document.querySelector('[data-severity="error"]').getAttribute("aria-pressed"), "true");
  assert.ok(events().every(row => row.querySelector(".event-level").dataset.level === "warning"));
  byId("clear-filters").click();
  const visibleEvents = () => JSON.parse(byId("event-json").textContent);
  assert.equal(includeLoads.getAttribute("aria-pressed"), "false");
  assert.ok(visibleEvents().some(event => event.component === "Visits" && event.details.httpStatus === 503));
  assert.ok(!visibleEvents().some(event => event.component === "Visits" && event.message === "Page loaded" && event.details.httpStatus === 200));
  includeLoads.click();
  assert.equal(includeLoads.getAttribute("aria-pressed"), "true");
  assert.ok(visibleEvents().some(event => event.component === "Visits" && event.details.httpStatus === 200));
  byId("clear-filters").click();
  assert.equal(includeLoads.getAttribute("aria-pressed"), "false");
  assert.match(byId("attention-items").textContent, /File integrity changes detected/);
  assert.match(byId("attention-next").textContent, /review the file integrity event/);
  assert.equal(byId("attention-next").hidden, false);
  assert.equal(byId("integrity-status").textContent, "Changes detected");
  const alert = document.querySelector(".integrity-attention");
  assert.equal(alert.open, true);
  assert.match(alert.textContent, /2 entries in this finding/);
  assert.match(alert.textContent, /Latest scan:.*Matching AIDE event near the scan.*Sample data/);
  assert.match(alert.textContent, /3\/3 monitored sites reported online.*do not establish/);
  assert.match(alert.textContent, /Timing alone does not tie/);
  assert.match(alert.querySelector('[data-integrity="verification"]').textContent, /Not verified for this scan/);
  assert.equal(alert.querySelector('[data-integrity="verification"]').dataset.verified, "false");
  assert.match(alert.textContent, /before accepting any new baseline/);
  alert.querySelector("button").click();
  assert.equal(byId("event-category").value, "AIDE");
  assert.equal(byId("event-site").value, "server");
  const anchor = events().find(row => row.querySelector(".event-inspect").getAttribute("aria-expanded") === "true");
  assert.match(anchor.textContent, /Integrity baseline differences detected/);
  assert.match(anchor.querySelector(".event-explanation").textContent, /What happened/);
  byId("clear-filters").click();
}
const operations = (name) => byId("operations-" + name);
const workspace = byId("operations-heading").closest("section");
const sectionGrid = workspace.querySelector(".operations-workspace-grid");
assert.equal(sectionGrid.children[0].id, "operations-triage");
assert.equal(sectionGrid.children[1].id, "operations-release-verification");
assert.equal(operations("verification").closest("details"), sectionGrid.children[1]);
assert.ok(workspace.querySelector('a[href="#operations-release-verification"]'));

const changeOperations = (name, value) => {
  operations(name).value = value;
  operations(name).dispatchEvent(new window.Event("change"));
};
assert.match(operations("host").textContent, /CPU load \/ core/);
assert.equal(operations("copy").disabled, false);

if (live) {
  assert.match(operations("verification").textContent, /0123456789abOnline/);
  assert.match(operations("latency").textContent, /No origin latency samples/);
} else {
  scenario("healthy");
  assert.match(operations("verification").textContent, /Health check passed/);
  assert.match(operations("builds").textContent, /8\.4 s/);
  assert.match(operations("queue").textContent, /No CI deferrals/);
  changeOperations("range", "168");
  changeOperations("source", "catalog.example");
  assert.match(operations("releases").textContent, /f82306c/);
  assert.match(operations("queue").textContent, /3a91fc8in_progress/);
  assert.match(operations("traffic").textContent, /50\.0%/);
  assert.match(operations("latency").textContent, /330\.0 ms/);
  assert.doesNotMatch(operations("traffic").textContent, /portfolio\.example/);
  scenario("rollback");
  assert.match(operations("rollbacks").textContent, /restored/);
  operations("rollbacks").querySelector("button").click();
  assert.equal(byId("investigation").hidden, false);
  assert.match(byId("investigation-anchor").textContent, /Previous release restored/);
  byId("close-investigation").click();
  const incidentRow = () => [...operations("incidents").querySelectorAll("tbody tr")]
    .find(row => row.textContent.includes("Previous release restored"));
  incidentRow().querySelector("td:last-child button:last-of-type").click();
  assert.equal(incidentRow(), undefined);
  operations("reviewed").click();
  assert.equal(incidentRow().querySelector("td:last-child button:last-of-type").textContent, "Reopen");
  incidentRow().querySelector("td:last-child button:last-of-type").click();
  assert.equal(incidentRow().querySelector("td:last-child button:last-of-type").textContent, "Mark reviewed");
  operations("copy").click();
  await new Promise(setImmediate);
  assert.match(copiedText, /Scope: catalog\.example/);
  assert.match(copiedText, /Rollbacks: 1/);
  assert.doesNotMatch(copiedText, /203\.0\.113/);
}
assert.match(operations("freshness").textContent, /Status API/);
assert.equal(byId("reliability-export").disabled, false);
if (live) {
  assert.match(operations("budget").textContent, /No retained HTTP responses/);
  const rows = name => [...operations(name).querySelectorAll("tbody tr")].map(row =>
    [...row.cells].map(cell => cell.textContent));
  assert.deepEqual(rows("budget").find(row => row[0] === "ssh.osher.cc"),
    ["ssh.osher.cc", "—", "—", "—", "—", "Not collected"]);
  assert.deepEqual(rows("comparison").find(row => row[0] === "ssh.osher.cc HTTP metrics"),
    ["ssh.osher.cc HTTP metrics", "Not collected", "Not collected", "—"]);
  for (const section of ["pages", "codes", "slow"]) {
    assert.ok(rows(section).some(row => row.includes("ssh.osher.cc") && row.includes("Not collected")));
  }
} else {
  scenario("reliability");
  for (const section of ["budget", "comparison", "pages", "codes", "slow"]) {
    assert.doesNotMatch(operations(section).textContent, /ssh\.osher\.cc/);
  }
  changeOperations("range", "1");
  const row = (name, label) => [...operations(name).querySelectorAll("tbody tr")]
    .find(item => item.cells[0].textContent === label);
  assert.deepEqual([...row("comparison", "HTTP responses").cells].map(cell => cell.textContent),
    ["HTTP responses", "3", "1", "+2"]);
  assert.deepEqual([...row("budget", "catalog.example").cells].map(cell => cell.textContent),
    ["catalog.example", "3", "1", "0", "-1", "Exceeded"]);
  assert.match(operations("pages").textContent, /Catalogue10420\.0 ms/);
  assert.match(operations("codes").textContent, /catalog\.example5031/);
  assert.match(operations("failures").textContent, /server memory limit2/);
  assert.match(operations("recurrence").textContent, /server memory limit2/);
  assert.equal(operations("slow").querySelectorAll("tbody tr").length, 2);
  const threshold = byId("reliability-threshold");
  threshold.value = "500";
  threshold.dispatchEvent(new window.Event("change"));
  assert.equal(operations("slow").querySelectorAll("tbody tr").length, 1);
  operations("slow").querySelector("button").click();
  assert.equal(byId("investigation").hidden, false);
  byId("close-investigation").click();
  changeOperations("range", "168");
  assert.match(operations("cadence").textContent, /catalog\.example2/);
  changeOperations("range", "336");
  assert.match(operations("comparison").textContent, /outside the 14-day retention period/);

  const anchorClick = window.HTMLAnchorElement.prototype.click;
  let downloaded;
  window.HTMLAnchorElement.prototype.click = function () {
    downloaded = { filename: this.download, href: this.href };
  };
  try {
    byId("reliability-export").click();
    assert.equal(downloaded.filename, "reliability-insights.json");
    const content = await (await fetchBlob(downloaded.href)).text();
    const data = JSON.parse(content);
    assert.equal(data.scope, "catalog.example");
    assert.equal(data.slowThresholdMs, 500);
    assert.equal(Object.keys(data.tables).length, 9);
    assert.doesNotMatch(content, /203\.0\.113|server memory limit/);
    assert.ok(data.tables.failures.rows.length);
  } finally {
    window.HTMLAnchorElement.prototype.click = anchorClick;
  }
}
const choice = byId("report-choice");
const category = byId("report-category");
const search = byId("report-search");
const selectReport = id => {
  choice.value = id;
  choice.dispatchEvent(new window.Event("change"));
};
const reportIds = [...choice.options].map(option => option.value);
assert.equal(reportIds.length, live ? 72 : 70);
assert.equal(new Set(reportIds).size, reportIds.length);
assert.equal(category.options.length, live ? 9 : 8);
for (const id of reportIds.filter(id => !["terminal-origin-traffic", "osher-ai-private-service"].includes(id))) {
  selectReport(id);
  assert.match(byId("report-scope").textContent, /matching retained events/);
  assert.equal(byId("report-export").disabled, false);
}
if (live) {
  selectReport("osher-ai-private-service");
  assert.match(byId("operations-report-summary").textContent, /Origin online/);
  assert.match(byId("operations-report-summary").textContent, /signed-in availability not measured/);
  assert.equal(byId("report-export").disabled, false);
} else {
  assert.ok(!reportIds.includes("osher-ai-private-service"));
}
category.value = "HTTP outcomes";
category.dispatchEvent(new window.Event("change"));
assert.equal(choice.options.length, live ? 11 : 10);
if (live) {
  selectReport("terminal-origin-traffic");
  assert.match(byId("report-scope").textContent, /Gateway-origin sample/);
  assert.match(byId("operations-report-summary").textContent, /WebSocketAccepted connections3/);
  assert.match(byId("operations-report-events").textContent, /only aggregates/);
  assert.equal(byId("report-export").disabled,false);
}
search.value = "unavailable";
search.dispatchEvent(new window.Event("input"));
assert.equal(choice.value, "unavailable");
assert.equal(choice.options.length, 1);

if (live) {
  assert.match(operations("report-events").textContent, /No matching events/);
} else {
  assert.match(byId("report-scope").textContent, /catalog\.example.*2 matching/);
  operations("report-events").querySelector("button").click();
  assert.equal(byId("investigation").hidden, false);
  assert.match(byId("investigation-anchor").textContent, /Page loaded/);
  byId("close-investigation").click();
  changeOperations("range", "24");
  assert.match(byId("report-scope").textContent, /1 matching/);
  changeOperations("source", "portfolio.example");
  assert.match(byId("report-scope").textContent, /0 matching/);
  changeOperations("source", "catalog.example");

  const anchorClick = window.HTMLAnchorElement.prototype.click;
  let summaryUrl;
  window.HTMLAnchorElement.prototype.click = function () {
    assert.equal(this.download, "console-unavailable.json");
    summaryUrl = this.href;
  };
  try {
    byId("report-export").click();
    const summary = await (await fetchBlob(summaryUrl)).json();
    assert.equal(summary.source, "catalog.example");
    assert.equal(summary.matches, 1);
    assert.equal(summary.rows[0].count, 1);
    assert.doesNotMatch(JSON.stringify(summary), /clientIp|203\.0\.113/);
  } finally {
    window.HTMLAnchorElement.prototype.click = anchorClick;
  }
}
search.value = "no-such-report";
search.dispatchEvent(new window.Event("input"));
assert.equal(choice.disabled, true);
assert.equal(byId("report-export").disabled, true);
assert.match(byId("report-scope").textContent, /No reports match/);

// Sites with no retained trigger stay visible, without synthetic timeline events.
const { renderReports } = await import(new URL("reports.js", root));
const recordedTrigger = { site: "osher.cc", component: "GitHub Actions", time, level: "info", details: { trigger: "GitHub Actions" } };
const reportTables = new Map();
const reportFixture = {
  events: [recordedTrigger], start: Date.parse(time) - 3600000, end: Date.parse(time), updated: time, source: "",
  siteDomains: ["osher.cc", "deploy.osher.cc", "mazonhaosher.co.il"],
  table: (id, headers, rows) => reportTables.set(id, rows), action: () => "Investigate",
};
category.value = "";
search.value = "";
search.dispatchEvent(new window.Event("input"));
selectReport("publish-triggers");
renderReports(reportFixture);
assert.deepEqual(reportTables.get("report-summary"), [
  ["osher.cc", "GitHub Actions", "1"],
  ["deploy.osher.cc", "No trigger event retained", "0"],
  ["mazonhaosher.co.il", "No trigger event retained", "0"],
  ...(live ? [["ssh.osher.cc", "No trigger event retained", "0"]] : []),
]);
assert.equal(reportTables.get("report-events").length, 1);
assert.equal(byId("report-scope").textContent.includes("GitHub packaging is not a deploy"), live);
renderReports({ ...reportFixture, source: "mazonhaosher.co.il", events: [], siteDomains: ["mazonhaosher.co.il"] });
assert.deepEqual(reportTables.get("report-summary"), [["mazonhaosher.co.il", "No trigger event retained", "0"]]);
renderReports({ ...reportFixture, events: [...reportFixture.events, { ...recordedTrigger, site: "mazonhaosher.co.il" }] });
assert.deepEqual(reportTables.get("report-summary").find(row => row[0] === "mazonhaosher.co.il"), ["mazonhaosher.co.il", "GitHub Actions", "1"]);
const terminalReportTrigger = { ...recordedTrigger, site: "ssh.osher.cc", component: "Deploy", details: { trigger: "Manual deployment" } };
const terminalReportPackage = { ...recordedTrigger, site: "ssh.osher.cc" };
const terminalReportVisit = { ...terminalReportPackage, component: "Visits" };
if (live) {
  renderReports({ ...reportFixture, source: "ssh.osher.cc", events: [recordedTrigger, terminalReportPackage, terminalReportVisit] });
  assert.deepEqual(reportTables.get("report-summary"), [["ssh.osher.cc", "No trigger event retained", "0"]]);
  assert.deepEqual(reportTables.get("report-events"), []);
  assert.match(byId("report-scope").textContent, /ssh\.osher\.cc.*0 matching retained events/);
  renderReports({ ...reportFixture, source: "ssh.osher.cc", events: [terminalReportPackage, terminalReportVisit, terminalReportTrigger] });
  assert.deepEqual(reportTables.get("report-summary"), [["ssh.osher.cc", "Manual deployment", "1"]]);
  assert.deepEqual(reportTables.get("report-events").map(row => row.slice(1,3)), [["ssh.osher.cc","Deploy"]]);
  assert.doesNotMatch(byId("report-scope").textContent, /No terminal deploy trigger/);
} else {
  renderReports({ ...reportFixture, source: "ssh.osher.cc", siteDomains: ["ssh.osher.cc"], events: [terminalReportTrigger] });
  assert.deepEqual(reportTables.get("report-summary"), []);
  assert.deepEqual(reportTables.get("report-events"), []);
  assert.doesNotMatch(byId("report-scope").textContent, /ssh\.osher\.cc/);
}
assert.equal(byId("live").closest(".metrics-availability").dataset.state, live ? "attention" : "online");
assert.equal(byId("building").parentElement.parentElement, byId("fallback").parentElement.parentElement);


console.log(`Deployment console ${live ? "production" : "demo"} checks passed.`);

// Local event summaries use bounded time windows and controlled phrases only.
const { explanationFacts, localEvidence, localExplanation } = await import(new URL("event-explanations.js", root));
const end = new Date("2026-12-16T12:30:00Z").getTime();
const retained = (minutes, code, site = "local-only.internal") => ({
  site, time: new Date(end + minutes * 60000).toISOString(), component: "Visits",
  level: code >= 500 ? "warning" : "info", message: "secret log 203.0.113.123",
  details: { httpStatus: code, originResponseMs: 92, clientIp: "203.0.113.123", path: "/private/log" },
});
const failed = retained(0, 503);
const logs = [failed, retained(-10, 200), retained(15, 429), retained(16, 500), retained(5, 502, "another.internal")];
const options = { live: true, stale: false, updated: new Date(end - 6 * 60000).toISOString(), now: end };
const explainLocally = (record, entries = logs, overrides = {}) => localExplanation(
  explanationFacts(record, entries), localEvidence(record, entries, { ...options, ...overrides }),
);
const failedResult = explainLocally(failed);
assert.match(failedResult.summary, /HTTP 503 with 92 ms/);
assert.match(failedResult.impact, /Measured:.*Overall availability is unknown/);
assert.match(failedResult.checks, /^Wait for a fresh dashboard sample.*check current readiness/i);
assert.match(failedResult.uncertainty, /over 5 minutes old.*1 of 3 retained HTTP responses/);
assert.doesNotMatch(JSON.stringify(failedResult), /internal|203\.0\.113|private\/log|secret log/);
const blocked = { ...failed, component:"Fail2ban", details:{ action:"blocked", sourceIp:"203.0.113.123" } };
assert.match(explainLocally(blocked).impact, /not evidence that an account was accessed/);
const systemd = { ...failed, component:"Systemd", level:"error", details:{ jobType:"restart", jobResult:"failed", unit:"secret.service" } };
assert.match(explainLocally(systemd).summary, /restart failed/);
assert.doesNotMatch(JSON.stringify(explainLocally(systemd)), /secret\.service/);
assert.match(explainLocally(failed, [], { updated: null }).uncertainty, /time unavailable.*no retained records/);
assert.match(explainLocally(failed, [], { stale: true }).uncertainty, /Live connection is stale/);

const { integrityAlertEvidence } = await import(new URL("integrity-alert.js", root));
const scanEnd = Date.parse("2026-12-16T14:00:00Z");
const scanTime = offset => new Date(scanEnd + offset * 60000).toISOString();
const integrityFinding = (offset, details) => ({
  component: "AIDE", site: "server", time: scanTime(offset), details, message: "suppressed /private/path",
});
const countable = integrityFinding(-1, {entries: 2, change: "removed", invocationId: "sensitive-id"});
const header = integrityFinding(0, {baseline: "changed", invocationId: "sensitive-id"});
const old = integrityFinding(-10, {entries: 98, change: "added"});
const unrelated = integrityFinding(-1, {entries: 99, change: "added", invocationId: "another-scan"});
const publication = {component:"Deploy", time:scanTime(-40), details:{outcome:"published", commit:"sensitive-commit"}};
const evidence = integrityAlertEvidence([{online:true},{online:false}], {lastScan:scanTime(0)}, [header, old, unrelated, publication, countable], true, scanTime(-10), scanEnd);
assert.equal(evidence.event, countable);
assert.match(evidence.changed, /2 removed entries/);
assert.match(evidence.when, /retained log snapshot is over 5 minutes old/);
assert.match(evidence.impact, /1\/2 monitored sites reported online/);
assert.match(evidence.checks, /Timing alone does not tie/);
assert.doesNotMatch([evidence.changed, evidence.when, evidence.impact, evidence.checks].join(" "), /private\/path|sensitive|another-scan/);
const noExact = integrityAlertEvidence([], {lastScan:scanTime(0)}, [old], true, null, scanEnd);
assert.equal(noExact.event, null);
assert.match(noExact.when, /No matching AIDE event.*freshness is unknown/);
assert.match(noExact.checks, /does not rule out an approved change/);

const proof = {status:"verified", commit:"1234567890abcdef".repeat(2) + "12345678",
  verifiedFiles:2, source:"validated-deployment", actor:"dot"};
const currentScan = {lastScan:scanTime(0), integrity:"changes"};
const proofEvidence = (data, {offset = 0, liveMode = true, stamp = scanTime(0), sec = currentScan} = {}) => {
  const findings = [integrityFinding(offset, {baseline:"changed", entries:2, deploymentProof:data}), publication];
  return integrityAlertEvidence([], sec, findings, liveMode, stamp, scanEnd);
};
assert.match(proofEvidence(proof).verification, /^Matches a verified deployment · 1234567890ab · 2 verified files\. Deployed by Dot\.$/);
assert.equal(proofEvidence(proof).deploymentVerified, true);
assert.doesNotMatch(proofEvidence({...proof, actor:"unknown"}).verification, /Dot/);
for (const ignored of [undefined, null, [], {...proof, verifiedFiles:0}, {...proof, verifiedFiles:1.2},
  {...proof, source:"release-timestamp"}, {...proof, status:"partial"}, {...proof, actor:"operator"},
  {...proof, commit:proof.commit.toUpperCase()}, {...proof, commit:proof.commit+"\n"}]) {
  assert.match(proofEvidence(ignored).verification, /^Not verified for this scan/);
}
assert.equal(proofEvidence(proof, {liveMode:false}).deploymentVerified, false);
assert.equal(proofEvidence(proof, {offset:-1}).deploymentVerified, false);
assert.equal(proofEvidence(proof, {stamp:scanTime(-6)}).deploymentVerified, false);
assert.equal(proofEvidence(proof, {stamp:null}).deploymentVerified, false);
assert.equal(proofEvidence(proof, {sec:{...currentScan,integrity:"clean"}}).deploymentVerified, false);

if (live) {
  const {renderStatus} = await import(new URL("console.js", root));
  const recent = Date.now() + 2000;
  const at = offset => new Date(recent + offset).toISOString();
  for (const [attested, offset, expected] of [[proof, 0, true], [undefined, 0, false],
    [{...proof, verifiedFiles:0}, 0, false], [proof, -60000, false]]) {
    renderStatus({...snapshot, sampled:at(0), security:{...snapshot.security, integrity:"changes", lastScan:at(0)},
      events:{updated:at(0), entries:[{...event, time:at(offset), level:"warning",
        details:{baseline:"changed", entries:2, deploymentProof:attested}}]}});
    const warning = document.querySelector(".integrity-attention");
    assert.ok(warning.open && !byId("attention-items").hidden, "Deployment proof never closes or hides the alert");
    const row = warning.querySelector('[data-integrity="verification"]');
    assert.equal(row.dataset.verified === "true", expected);
    assert.match(row.textContent, expected ? /Matches a verified deployment.*Deployed by Dot/ : /Not verified for this scan/);
  }
}


const {releaseVerificationSuggestion} = await import(new URL("improvement-proposal.js", root));
const verificationNow = Date.now();
const verificationTime = minutes => new Date(verificationNow + minutes * 60000).toISOString();
const releaseSha = "a".repeat(40);
const currentSites = [{domain:"one.internal",online:true,release:releaseSha}, {domain:"two.internal",online:true,release:releaseSha},
  {domain:"three.internal",online:true,release:"b".repeat(40)}, {domain:"offline.internal",online:false,release:releaseSha}];
const deployProof = (site, minutes) => ({site,component:"Deploy",level:"success",time:verificationTime(minutes),
  message:"Private log",details:{commit:releaseSha,healthCheck:"passed",outcome:"published"}});
const retainedDeploys = [deployProof("one.internal",-1), deployProof("two.internal",-32), deployProof("three.internal",-1),
  {...deployProof("two.internal",-1),level:"warning"}, {...deployProof("two.internal",1),level:"success"}];
const verified = releaseVerificationSuggestion(currentSites, retainedDeploys, verificationTime(0), verificationNow);
assert.match(verified.evidence, /3\. Exact.*1 in the last 30 minutes, 1 older; 1 without/);
assert.doesNotMatch(verified.evidence, /internal|Private log|aaaaaa/);
assert.match(verified.limits, /missing record does not prove a failed check/);
assert.match(releaseVerificationSuggestion(currentSites, retainedDeploys, verificationTime(-6), verificationNow).evidence, /more than 5 minutes old/);
assert.match(releaseVerificationSuggestion(currentSites, retainedDeploys, null, verificationNow).evidence, /No release event snapshot timestamp/);
if (!(live || pilotPreview)) assert.equal(byId("improvement-proposal").querySelector('[data-proposal="evidence"]').textContent, "");

if (live) {
  const {renderStatus} = await import(new URL("console.js", root));
  const updated = new Date(Date.now() + 12000).toISOString();
  const visit = (id, httpStatus, originResponseMs, level = "info") => ({
    site:"osher.cc", time:updated, component:"Visits", level, message:"Page loaded",
    details:{page:id, httpStatus, originResponseMs},
  });
  document.querySelector('[data-live-view="overview"]').click();
  renderStatus({...snapshot, sampled:updated, events:{updated, entries:[
    visit("ordinary", 200, 19), visit("slow", 200, 420), visit("not found", 404, 12),
    visit("unavailable", 503, 10), visit("logged warning", 200, 40, "warning"),
  ]}});
  byId("json-panel").open = true;
  byId("json-panel").dispatchEvent(new window.Event("toggle"));
  const pages = () => JSON.parse(byId("event-json").textContent).map(item => item.details.page);
  assert.deepEqual(pages(), ["slow", "not found", "unavailable", "logged warning"]);
  assert.equal(byId("traffic-rows").rows[0].cells[1].textContent, "5", "traffic includes the hidden routine record");
  document.querySelector('[data-live-view="visits"]').click();
  assert.ok(pages().includes("ordinary"), "explicit Visits shows all retained visits");
  document.querySelector('[data-live-view="overview"]').click();
  assert.ok(!pages().includes("ordinary"), "Overview reapplies default filter");
  byId("include-routine-page-loads").click();
  assert.equal(pages().length, 5);
}

// Evidence timestamp distinguishes fresh, stale, future and unavailable.
{
  const now = Date.parse("2026-12-20T09:00:00Z");
  for (const [value, expected] of [
    ["2026-12-20T08:59:00Z", "Fresh · 2026-12-20 08:59:00 UTC"],
    ["2026-12-20T08:48:00Z", "Stale · 2026-12-20 08:48:00 UTC"],
    ["2026-12-20T09:08:00Z", "Clock mismatch · 2026-12-20 09:08:00 UTC"],
    [null, "Unavailable · no timestamp"],
  ]) assert.equal(releaseVerificationSuggestion([], [], value, now).snapshot, expected);
}

// Continuity is a local evidence summary, not a live failover claim.
{
  const { continuityAssessment, mountContinuity } = await import(new URL("continuity.js", root));
  const now=Date.parse("2026-12-25T19:00:00Z");
  const sampled = new Date(now).toISOString();
  const sites = ["osher.cc","deploy.osher.cc","mazonhaosher.co.il"].map(domain=>({domain,online:true}));
  const standby = { source:"standby-monitor", tunnel:{state:"online",observed_at:now},
    terminal:{state:"online",observed_at:now}, sync:{observed_at:now,completed:4,total:4} };
  const view=continuityAssessment({sites,sampled,available:true,standby},now);
  assert.deepEqual(view.primary_summary,{online:3,observed:3,total:3});
  assert.equal(view.automatic_failover,"unverified");
  assert.equal(view.recovery_archive,"unverified");
  assert.equal(view.restore_drill,"unverified");
  assert.match(view.next,/controlled restore drill/);
  const duplicate=continuityAssessment({sites:[...sites,sites[0]],sampled,available:true,standby},now);
  assert.equal(duplicate.primary_summary.observed,2);
  const stale=continuityAssessment({sites,sampled,available:true,standby},now+301000);
  assert.equal(stale.primary_summary.observed,0);
  assert.equal(stale.standby.checks,"unverified");
  const offline=continuityAssessment({sites:[{domain:"osher.cc",online:false}],sampled,available:true,standby},now);
  assert.match(offline.next,/Investigate the primary outage first/);
  assert.equal(mountContinuity("osher.cc",document.createElement("div")),null);
  const container=document.createElement("div");
  let downloaded;
  const card=mountContinuity("deploy.osher.cc",container,{save:(content,type,filename)=>downloaded={content,type,filename}});
  card.update({sites,sampled,available:true,standby},now);
  card.section.querySelector("button").click();
  assert.equal(downloaded.filename,"osher-continuity-assessment.json");
  assert.equal(JSON.parse(downloaded.content).automatic_failover,"unverified");
  assert.equal(JSON.parse(downloaded.content).primary_summary.online,3);
}

// New candidate guardrails: each checks concrete observable behavior, not feature counts.
const nowGuard = Date.parse(time);
assert.equal(inspectStatusSnapshot(snapshot,nowGuard).ok,true);
assert.equal(inspectEventSnapshot(snapshot.events,nowGuard).ok,true);
for (const value of [null,{}, { ...snapshot,sampled:"not a time"}, {...snapshot,sampled:new Date(nowGuard+60_001).toISOString()},
  {...snapshot,sites:[]}, {...snapshot,sites:[site,site]}, {...snapshot,sites:[{...site,domain:"not-owner.example"}]},
  {...snapshot,sites:[{...site,online:"false"}]}, {...snapshot,sites:[{...site,repo:"other/repo"}]},
  {...snapshot,sites:[{...site,release:"invalid"}]}, {...snapshot,sites:[{...site,published:"unknown"}]},
  {...snapshot,security:{...snapshot.security,integrity:"unrecognized"}}, {...snapshot,security:{...snapshot.security,auditActive:"true"}},
  {...snapshot,security:{...snapshot.security,audit:{lost:-1}}}, {...snapshot,host:{...snapshot.host,load:[.1]}},
  {...snapshot,host:{...snapshot.host,cores:0}}, {...snapshot,host:{...snapshot.host,uptime:-1}},
  {...snapshot,host:{...snapshot.host,memory:{used:101,total:100}}}]) assert.equal(inspectStatusSnapshot(value,nowGuard).ok,false);
for (const value of [null,[],{}, {updated:time,entries:Array(EVENT_LIMIT+1).fill(event)},
  {updated:null,entries:[event]},{updated:"bad",entries:[]},{updated:time,entries:[null]},
  {updated:time,entries:[{...event,level:"critical"}]},{updated:time,entries:[{...event,site:"other.example"}]},
  {updated:time,entries:[{...event,time:new Date(nowGuard+60_001).toISOString()}]},
  {updated:time,entries:[{...event,message:42}]},{updated:time,entries:[{...event,details:[]}]},
  {updated:time,entries:[{...event,details:{commit:2}}]},{updated:time,entries:[{...event,details:{httpStatus:"500"}}]},
  {updated:time,entries:[{...event,details:{originResponseMs:-1}}]}]) assert.equal(inspectEventSnapshot(value,nowGuard).ok,false);
assert.deepEqual(inspectEventSnapshot({updated:null,entries:[]},nowGuard),{ok:true,unavailable:true});
assert.equal(inspectEventSnapshot({updated:time,entries:[]},nowGuard).unavailable,false);
for (const unsafe of ["=1+1", " +2", "\uFEFF@formula", "\u0000-2", "\t=5", "\rplain"]) assert.ok(spreadsheetCell(unsafe).startsWith('"\''));
assert.equal(spreadsheetCell('ordinary "message"'),'"ordinary ""message"""');
assert.equal(spreadsheetCell(42),'"42"');
const ghRev="a".repeat(40);
const ghRun={id:42,head_branch:"main",head_sha:ghRev,head_repository:{full_name:"shalev-os/oshercc"},event:"push",path:".github/workflows/deploy.yml",created_at:time,run_started_at:time,status:"completed",conclusion:"success"};
assert.equal(selectGitHubRuns("shalev-os/oshercc",[{...ghRun,created_at:"bad"}]).build,undefined);
assert.equal(githubRunStatus({build:ghRun,fetched:undefined},[],nowGuard).headline,"GitHub status unavailable");
assert.equal(githubRunStatus({build:ghRun,fetched:nowGuard+30001},[],nowGuard).headline,"GitHub status unavailable");
assert.doesNotMatch(githubRunStatus({build:ghRun,fetched:nowGuard},[{release:ghRev,online:false}],nowGuard).headline,/Serving on server/);
assert.ok(document.querySelector('.dashboard-skip-link[href="#dashboard-main"]'));
assert.equal(byId("refresh-status").hidden,!live);
if (live) {
  const {renderStatus}=await import(new URL("console.js",root));
  const fresh=new Date(Date.now()+30000).toISOString();
  const baseline={...snapshot,sampled:fresh,events:{updated:fresh,entries:[{...event,time:fresh,message:"Retained fixture A"}]}};
  renderStatus(baseline);
  document.querySelector('[data-live-view="overview"]').click();
  assert.match(events()[0].textContent,/Retained fixture A/);
  renderStatus({...baseline,events:{updated:fresh,entries:[{...event,time:fresh,message:123}]}});
  assert.equal(byId("event-evidence-note").hidden,false);
  assert.match(byId("event-evidence-note").textContent,/Invalid event record/);
  assert.match(events()[0].textContent,/Retained fixture A/);
  renderStatus(baseline);
  assert.equal(byId("event-evidence-note").hidden,true);
  const invalidStream=new window.MessageEvent("message",{data:JSON.stringify({updated:fresh,entries:[{...event,time:"bad"}]})});
  socket.dispatchEvent(invalidStream);
  assert.match(byId("event-evidence-note").textContent,/Invalid event record/);
  assert.match(events()[0].textContent,/Retained fixture A/);
  const stream=new window.MessageEvent("message",{data:JSON.stringify({updated:fresh,entries:[{...event,time:fresh,message:"Retained stream"}]})});
  socket.dispatchEvent(stream);
  assert.equal(byId("event-evidence-note").hidden,true);
  renderStatus(baseline);
  assert.match(events()[0].textContent,/Retained stream/,"An equal-timestamp poll cannot overwrite the newer accepted stream frame");
}
console.log(`New dashboard evidence and interaction regressions passed (${live ? "production fixture" : "demo"}).`);

// New event search/view workflows, independent of the older acceptance points.
const sampleVisit={time:"2026-12-29T12:00:00Z",site:"osher.cc",component:"Visits",level:"warning",message:"Origin request failed slowly",details:{httpStatus:503,originResponseMs:1200,clientIp:"203.0.113.9",commit:"abcde12345"}};
for (const query of ['origin failed','"origin request"','source:osher.cc category:Visits level:warning', 'status:5xx','status:503','commit:abcde','ip:203.0.113','after:2026-12-29 before:2026-12-30','origin -success']) assert.equal(matchesEventQuery(sampleVisit,compileEventQuery(query)),true,query);
for (const query of ['"request origin"','-slowly','level:error','status:4xx','status:404','status:missing','source:server','before:2026-12-29','after:2026-12-30','commit:ffff','ip:10.10']) assert.equal(matchesEventQuery(sampleVisit,compileEventQuery(query)),false,query);
assert.equal(compileEventQuery('status:banana').invalid,true);
assert.equal(compileEventQuery('before:yesterday').invalid,true);
assert.equal(compileEventQuery('"unfinished quote').problem.length>0,true);
assert.equal(compileEventQuery(Array.from({length:25},(_,i)=>String(i)).join(' ')).terms.length,20);
assert.equal(matchesHttpEvidence(sampleVisit,"5xx","1000"),true);
assert.equal(matchesHttpEvidence(sampleVisit,"4xx",""),false);
assert.equal(matchesHttpEvidence(sampleVisit,"","missing"),false);
assert.equal(matchesHttpEvidence({...sampleVisit,details:{}},"missing","missing"),true);
assert.equal(matchesHttpEvidence({...sampleVisit,component:"Deploy"},"missing","missing"),false);
const savedView=viewPreferences({source:"osher.cc",category:"Visits",range:"24",severity:["warning","injected"],http:"5xx",latency:"1000",query:"private",ip:"203.0.113.9",commit:"abcdef",event:sampleVisit,pageSize:"25",utc:true});
assert.deepEqual(savedView.severity,["warning"]);
assert.equal(savedView.http,"5xx");assert.equal(savedView.latency,"1000");assert.equal(savedView.pageSize,"25");
assert.doesNotMatch(JSON.stringify(savedView),/private|203\.0\.113|abcdef|Origin request/);
assert.equal(readView({getItem(){throw Error("denied");}},"x"),null);
assert.equal(readView({getItem(){return "invalid";}},"x"),null);
assert.equal(readView({getItem(){return JSON.stringify(savedView);}},"x").source,"osher.cc");
const briefCounts=eventCountBrief([sampleVisit],sampleVisit.time);
assert.match(briefCounts,/HTTP 5xx: 1/);
assert.doesNotMatch(briefCounts,/osher\.cc|203\.0\.113|abcde|Origin request/);
const compared=comparePinned(sampleVisit,{...sampleVisit,time:"2026-12-29T12:00:03Z",details:{httpStatus:200,originResponseMs:200}});
assert.equal(compared.duration,3000);assert.equal(compared.latencyDelta,-1000);assert.deepEqual(compared.http,[503,200]);
assert.equal(comparePinned(sampleVisit,null),null);

if(!live)scenario("healthy");
else {
  const {renderStatus}=await import(new URL("console.js",root));
  const newest=new Date(Date.now()+45000).toISOString();
  renderStatus({...snapshot,sampled:newest,events:{updated:newest,entries:Array.from({length:105},(_,i)=>({...sampleVisit,time:newest,message:`HTTP event ${i}`,details:{httpStatus:i%2===0?503:404,originResponseMs:i*25}}))}});
  document.querySelector('[data-live-view="overview"]').click();
}
const clearFilters=()=>{if(!byId("clear-filters").hidden)byId("clear-filters").click();else if(!byId("reset-empty-results").hidden)byId("reset-empty-results").click();};
clearFilters();
byId("event-page-size").value="5";byId("event-page-size").dispatchEvent(new window.Event("change"));
if(live){assert.equal(byId("show-up-to-hundred").hidden,false);byId("show-up-to-hundred").click();assert.equal(events().length,100);byId("show-less").click();assert.equal(events().length,5);}
byId("event-query").value="status:bad";byId("event-query").dispatchEvent(new window.Event("input"));
assert.equal(byId("event-query-note").hidden,false);assert.equal(events().length,0);
byId("reset-empty-results").click();assert.equal(byId("event-query-note").hidden,true);
document.querySelector('[data-http-preset="5xx"]').click();assert.equal(byId("event-http").value,"5xx");assert.equal(byId("event-category").value,"Visits");assert.ok(events().length);
assert.ok(byId("active-filters").querySelector('[data-filter-key="event-http"]'));
byId("copy-filtered-counts").click();await new Promise(setImmediate);assert.match(copiedText,/HTTP 5xx: /);assert.doesNotMatch(copiedText,/203\.0\.113|osher\.cc|catalog\.example/);
byId("event-query").value="private query";byId("event-query").dispatchEvent(new window.Event("input"));
byId("save-event-view").click();const stored=window.sessionStorage.getItem(`osher-event-view-v1:${live?"private":"demo"}`);assert.ok(stored);assert.doesNotMatch(stored,/private query/);assert.equal(JSON.parse(stored).http,"5xx");
clearFilters();byId("restore-event-view").click();assert.equal(byId("event-query").value,"");assert.equal(byId("event-http").value,"5xx");
byId("forget-event-view").click();assert.equal(window.sessionStorage.getItem(`osher-event-view-v1:${live?"private":"demo"}`),null);
clearFilters();
if(!byId("clear-event-pins").disabled)byId("clear-event-pins").click();
for(const i of [0,1]){events()[i].querySelector(".event-inspect").click();events()[i].querySelector(".event-pin").click();}
assert.equal(byId("pinned-count").textContent,"2");assert.equal(byId("pin-comparison").hidden,false);assert.match(byId("pin-comparison-result").textContent,/seconds apart/);
byId("copy-pin-comparison").click();await new Promise(setImmediate);assert.match(copiedText,/Timing and shared dimensions do not establish cause/);
byId("clear-event-pins").click();assert.equal(byId("pinned-count").textContent,"0");assert.equal(byId("undo-event-pins").hidden,false);
byId("undo-event-pins").click();assert.equal(byId("pinned-count").textContent,"2");assert.equal(byId("pin-comparison").hidden,false);
byId("clear-event-pins").click();assert.equal(byId("pin-comparison").hidden,true);
console.log(`New event workbench regressions passed (${live?"private fixture":"demo"}).`);

// Report discovery, favorites, sort and evidence-safe exports.
const sampleCatalog=[{id:"first",title:"HTTP status codes",category:"HTTP outcomes"},{id:"second",title:"Origin latency",category:"Response performance"}];
assert.deepEqual(reportChoices(sampleCatalog,{search:"http codes"}).map(item=>item.id),["first"]);
assert.deepEqual(reportChoices(sampleCatalog,{search:"performance latency"}).map(item=>item.id),["second"]);
assert.deepEqual(reportChoices(sampleCatalog,{favoritesOnly:true,favorites:new Set(["second"])}).map(item=>item.id),["second"]);
assert.deepEqual(validatedFavoriteIds(["first","first","unknown",{"query":"private"}],sampleCatalog),["first"]);
assert.deepEqual(readReportFavorites({getItem(){throw Error("blocked");}},"k",sampleCatalog),[]);
const sortRows=[{source:"b",group:"=danger",count:3,p95:20,samples:2},{source:"a",group:"safe",count:2,p95:70,samples:2}];
assert.equal(sortedReportRows(sortRows,"source")[0].source,"a");
assert.equal(sortedReportRows(sortRows,"count")[0].source,"b");
assert.equal(sortedReportRows(sortRows,"p95")[0].source,"a");
const exportReport={report:"first",title:"HTTP status codes",source:"private.example",collectedAt:time,window:{from:time,to:time},evidence_state:"unverified",matches:5,rows:sortRows};
assert.match(aggregateReportMessage(exportReport),/matches: 5.*groups: 2/);
assert.doesNotMatch(aggregateReportMessage(exportReport),/private\.example|danger|safe/);
assert.match(reportCsv(exportReport),/evidenceState/);assert.ok(reportCsv(exportReport).includes('"unverified"'));
assert.ok(reportCsv(exportReport).includes('"\'=danger"'));
byId("report-reset").click();
const reportFirst=choice.value;
assert.equal(byId("report-previous").disabled,true);
byId("report-next").click();assert.notEqual(choice.value,reportFirst);byId("report-previous").click();assert.equal(choice.value,reportFirst);
const favoriteKey="osher-report-favorites-v1:"+(live?"private":"demo");
byId("report-favorite").click();
assert.equal(byId("report-favorite").getAttribute("aria-pressed"),"true");
assert.deepEqual(JSON.parse(window.localStorage.getItem(favoriteKey)),[reportFirst]);
byId("report-favorites-only").checked=true;byId("report-favorites-only").dispatchEvent(new window.Event("change"));
assert.equal(choice.options.length,1);assert.equal(choice.value,reportFirst);
byId("report-favorite").click();assert.equal(choice.options.length,0);
assert.deepEqual(JSON.parse(window.localStorage.getItem(favoriteKey)),[]);
byId("report-reset").click();
byId("operations-source").value="";byId("operations-source").dispatchEvent(new window.Event("change"));
assert.ok([...byId("operations-range").options].some(o=>o.value==="6"));
assert.ok([...byId("operations-range").options].some(o=>o.value==="48"));
byId("operations-range").value="6";byId("operations-range").dispatchEvent(new window.Event("change"));
selectReport("publish-triggers");
assert.match(byId("report-scope").textContent,/last 6 hours/);
byId("report-copy-counts").click();await new Promise(setImmediate);
assert.match(copiedText,/Retained report summary/);assert.doesNotMatch(copiedText,/catalog\.example|osher\.cc/);
assert.equal(byId("report-export-csv").disabled,false);
const originalAnchorClick=window.HTMLAnchorElement.prototype.click;
let reportDownload;
window.HTMLAnchorElement.prototype.click=function(){reportDownload={name:this.download,href:this.href};};
try {
  byId("report-export-csv").click();assert.match(reportDownload.name,/console-publish-triggers.csv/);
  const csv=await(await fetchBlob(reportDownload.href)).text();
  assert.match(csv,/collectedAt,windowFrom,windowTo,evidenceState/);
} finally {window.HTMLAnchorElement.prototype.click=originalAnchorClick;}
byId("operations-range").value="24";byId("operations-range").dispatchEvent(new window.Event("change"));
byId("operations-utc").click();assert.equal(byId("operations-utc").getAttribute("aria-pressed"),"true");
selectReport("unavailable");
if(live){
  assert.equal(byId("report-expand-events").hidden,false);
  byId("report-expand-events").click();assert.equal(byId("operations-report-events").querySelectorAll("tbody tr").length,50);
  assert.match(byId("operations-report-events").textContent,/UTC/);
}
byId("operations-utc").click();assert.equal(byId("operations-utc").getAttribute("aria-pressed"),"false");
assert.match(byId("traffic-coverage").textContent,/with HTTP outcomes.*with latency/);
window.history.replaceState(null,"","#sites-heading");window.dispatchEvent(new window.Event("hashchange"));
assert.ok([...document.querySelectorAll(".dashboard-nav a")].some(link=>link.hash==="#sites-heading"&&link.getAttribute("aria-current")==="location"));
window.history.replaceState(null,"","#reports-heading");window.dispatchEvent(new window.Event("hashchange"));
assert.ok([...document.querySelectorAll(".dashboard-nav a")].some(link=>link.hash==="#reports-heading"&&link.getAttribute("aria-current")==="location"));
console.log(`New report navigation and evidence coverage regressions passed (${live?"private fixture":"demo"}).`);

// Session timeline and unchanged DOM regression.
const sampleAt=Date.now()-30000;
const sample0={...snapshot,sampled:new Date(sampleAt).toISOString(),sites:[{...site,online:true,timer:true,release:"a".repeat(40)}]};
const sample1={...sample0,sampled:new Date(sampleAt+1000).toISOString(),sites:[{...sample0.sites[0],online:false,timer:false,release:"b".repeat(40),building:true}],
  security:{...sample0.security,auditActive:false,fail2ban:false,integrity:"changes",integrityTimer:false},
  host:{...sample0.host,load:[5,1,.5],memory:{used:99,total:100},swap:{used:95,total:100},disk:{used:85,total:100}}};
const firstObservation=normalizeObservation(sample0),secondObservation=normalizeObservation(sample1);
assert.equal(normalizeObservation({...sample0,sites:[site,site]}),null);
const transitions=observedChanges(firstObservation,secondObservation);
for(const kind of ["site","release","delivery","timer","security","resource"])assert.ok(transitions.some(row=>row.kind===kind),kind);
assert.ok(transitions.some(row=>row.label==="CPU load per core"&&row.after==="at least two per core"));
assert.equal(observedChanges(secondObservation,firstObservation).length,0);
const coverageChanges=observedChanges(firstObservation,normalizeObservation({...sample0,sampled:new Date(sampleAt+360000).toISOString(),sites:[]}));
assert.ok(coverageChanges.some(row=>row.label==="Site evidence"&&row.after==="not observed"));
assert.ok(coverageChanges.some(row=>row.label==="Observation interval"));
assert.equal(coverageChanges.some(row=>row.after==="reported offline"),false);
const ledger=buildSessionLedger({limit:6});
assert.equal(ledger.observe(sample0),true);assert.equal(ledger.view().records.length,0);
assert.equal(ledger.observe(sample1,{available:false}),false);assert.equal(ledger.view().records.length,0);
assert.equal(ledger.observe(sample1),true);assert.equal(ledger.view().records.length,6);assert.ok(ledger.view().dropped>0);
assert.equal(ledger.observe(sample0),false);
assert.equal(ledger.connection("fresh",sampleAt+100),true);assert.equal(ledger.connection("interrupted",sampleAt+200),true);
assert.equal(ledger.connection("interrupted",sampleAt+300),false);
assert.equal(ledger.iface("ssh.osher.cc","origin-online",sampleAt+1000),true);
assert.equal(ledger.iface("ssh.osher.cc","online",sampleAt+2000),true);
assert.match(ledger.view().records[0].after,/authenticated check online/);
assert.equal(ledger.iface("ssh.osher.cc","offline",sampleAt+1000),false);
assert.equal(ledger.review(),true);assert.equal(ledger.view().unreviewed,0);assert.equal(ledger.undo(),true);assert.ok(ledger.view().unreviewed>0);
assert.ok(filterSessionChanges(ledger.view(),{kind:"interface"}).every(row=>row.kind==="interface"));
const sessionCounts=sessionChangeCounts(ledger.view(),filterSessionChanges(ledger.view(),{}));
assert.equal(sessionCounts.retained_changes,6);assert.doesNotMatch(JSON.stringify(sessionCounts),/ssh\.osher\.cc|osher\.cc|aaaaaaaa|bbbbbbbb/);
if(!live){
  scenario("healthy");await new Promise(setImmediate);scenario("rollback");
}else{
  const {renderStatus}=await import(new URL("console.js",root));
  const at=new Date(Date.now()+50000).toISOString();
  const stable={...snapshot,sampled:at,sites:[{...site,release:"c".repeat(40)}],events:{updated:at,entries:[{...event,time:at,message:"Immutable row fixture"}]}};
  renderStatus(stable);
  document.querySelector('[data-live-view="overview"]').click();
  const eventNode=events()[0];const siteNode=byId("sites").querySelector("[data-site-domain]");
  const tableNode=byId("operations-verification").querySelector("table");
  renderStatus({...stable,sites:structuredClone(stable.sites),events:structuredClone(stable.events)});
  assert.equal(events()[0],eventNode,"Identical collection should retain actual event row");
  assert.equal(byId("sites").querySelector("[data-site-domain]"),siteNode,"Identical site evidence should retain card");
  assert.equal(byId("operations-verification").querySelector("table"),tableNode,"Identical table rows should retain DOM");
  const at2=new Date(Date.now()+55000).toISOString();
  renderStatus({...stable,sampled:at2,sites:[{...stable.sites[0],release:"d".repeat(40),online:false,failed:true}],
    events:{updated:at2,entries:[{...event,time:at2,message:"New row fixture"}]}});
  assert.notEqual(events()[0],eventNode);assert.match(events()[0].textContent,/New row fixture/);
  assert.match(byId("session-change-list").textContent,/Release revision/);
}
assert.ok(byId("session-change-list").children.length);
assert.equal(byId("review-session-changes").disabled,false);
byId("review-session-changes").click();assert.match(byId("session-change-status").textContent,/0 not reviewed/);
assert.equal(byId("undo-session-review").hidden,false);
byId("session-change-new").checked=true;byId("session-change-new").dispatchEvent(new window.Event("change"));
assert.match(byId("session-change-list").textContent,/No observed changes match/);
byId("undo-session-review").click();assert.equal(byId("copy-session-changes").disabled,false);
byId("copy-session-changes").click();await new Promise(setImmediate);
assert.match(copiedText,/selected_changes/);assert.doesNotMatch(copiedText,/osher\.cc|catalog\.example|Release revision/);
console.log(`New session change and stable rendering regressions passed (${live?"private fixture":"demo"}).`);

// Run all new private-workbench acceptance points in an independent DOM process.
if (live) {
  const result=spawnSync(process.execPath,[fileURLToPath(new URL("check-operations-insights.mjs",import.meta.url))],{stdio:"inherit"});
  assert.equal(result.status,0,"Operations insights acceptance checks failed");
}

// Workspace navigation and panel layout are strictly local fixed-target actions.
const {normalizeWorkspace,findWorkspaceTargets}=await import("../deployment-console/workspace-nav.js");
assert.deepEqual(normalizeWorkspace({schema:1,pins:["event-query","constructor","event-query","https://example.com"],layout:null}),{schema:1,pins:["event-query"],layout:null});
assert.deepEqual(normalizeWorkspace({schema:1,pins:[],layout:["operations-release-verification","operations-triage","report-search"]}).layout,["operations-release-verification"]);
assert.deepEqual(findWorkspaceTargets("origin latency","Operations",false,[],()=>true).map(row=>row[0]),["operations-latency"]);
assert.equal(findWorkspaceTargets("test","",false,[],()=>true).length,0);
const wsDialog=byId("workspace-nav-dialog");wsDialog.showModal=()=>{wsDialog.open=true;};wsDialog.close=()=>{wsDialog.open=false;wsDialog.dispatchEvent(new window.Event("close"));};
const group=byId("workspace-nav-group"),queryNav=byId("workspace-nav-search"),foldScope=byId("workspace-fold-scope");
const show=()=>byId("workspace-nav-open").click();
show();assert.equal(document.activeElement,queryNav);assert.equal(wsDialog.open,true);
queryNav.value="origin latency";queryNav.dispatchEvent(new window.Event("input"));assert.match(byId("workspace-nav-status").textContent,/1 matching/);
wsDialog.querySelector('[data-workspace-pin="operations-latency"]').click();assert.match(byId("workspace-nav-status").textContent,/1\/8 pinned/);
byId("workspace-nav-pinned").checked=true;byId("workspace-nav-pinned").dispatchEvent(new window.Event("change"));assert.equal(wsDialog.querySelectorAll('[data-workspace-target]').length,1);
wsDialog.querySelector('[data-workspace-target="operations-latency"]').click();assert.equal(wsDialog.open,false);assert.equal(byId("operations-latency").closest('details').open,true);assert.equal(document.activeElement,byId("operations-latency"));
show();assert.match(byId("workspace-nav-recent").textContent,/Origin latency/);foldScope.value="Operations";foldScope.dispatchEvent(new window.Event("change"));
const beforeFold=byId("operations-triage").open;byId("workspace-layout-close").click();assert.match(byId("workspace-layout-status").textContent,/0\/8/);assert.equal(byId("operations-triage").open,beforeFold);
byId("workspace-layout-undo").click();assert.equal(byId("operations-latency").closest('details').open,true);
byId("workspace-layout-open").click();assert.match(byId("workspace-layout-status").textContent,/8\/8/);
byId("workspace-layout-save").click();byId("workspace-layout-close").click();byId("workspace-layout-restore").click();assert.match(byId("workspace-layout-status").textContent,/8\/8/);
byId("workspace-layout-reset").click();assert.match(byId("workspace-layout-status").textContent,/1\/8/);
byId("workspace-nav-close").click();assert.equal(document.activeElement,byId("workspace-nav-open"));
console.log(`New workspace navigation and panel layout regressions passed (${live?"private fixture":"demo"}).`);

// Progressive disclosure does not remove or change evidence or control IDs.
const {revealDashboardTarget}=await import("../deployment-console/simple-layout.js");
byId("event-query").blur();byId("sites-heading").focus();window.dispatchEvent(new window.KeyboardEvent("keydown",{altKey:true,key:"j"}));assert.equal(wsDialog.open,true);byId("workspace-nav-close").click();assert.equal(document.activeElement,byId("sites-heading"));
const advanced=byId("advanced-tools");assert.ok(advanced);assert.equal(byId("attention-heading").closest("#advanced-tools"),null);assert.equal(byId("sites-heading").closest("#advanced-tools"),null);assert.equal(byId("activity-heading").closest("#advanced-tools"),null);assert.ok(byId("host-heading").closest("#advanced-evidence"));assert.ok(byId("reports-heading").closest("#advanced-analysis"));assert.ok(byId("event-site").closest(".log-options"));assert.ok(byId("event-query").closest(".log-primary"));advanced.open=false;byId("advanced-analysis").open=false;assert.equal(revealDashboardTarget(document,"operations-latency"),byId("operations-latency"));assert.equal(advanced.open,true);assert.equal(byId("advanced-analysis").open,true);assert.equal(byId("operations-latency").closest("details").open,true);assert.equal(revealDashboardTarget(document,"unknown-id"),null);
console.log(`New compact progressive-disclosure regressions passed (${live?"private fixture":"demo"}).`);
