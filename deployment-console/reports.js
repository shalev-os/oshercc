import { reportChoices, validatedFavoriteIds, readReportFavorites, sortedReportRows, aggregateReportMessage, reportCsv } from "./report-tools.js";
import { privateAiHost } from "./private-ai-status.js";
import { downloadFile } from "./download.js";
import { terminalTrafficRows, terminalTrafficState } from "./terminal-traffic.js";
import { reportCatalog } from "./report-catalog.js";

const byId = id => document.getElementById(id);
const category = byId("report-category");
const search = byId("report-search");
const choice = byId("report-choice");
const download = byId("report-export");
const time = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" });
const count = new Intl.NumberFormat();
const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const rowLimit = 20;
const extendedLimit = 50;
const utcTime = new Intl.DateTimeFormat(undefined,{dateStyle:"short",timeStyle:"short",timeZone:"UTC"});
const terminalDomain = "ssh.osher.cc";
const privateTrafficReport = { id: "terminal-origin-traffic", title: "Terminal HTTP and WebSocket traffic", category: "HTTP outcomes" };
const aiHost = privateAiHost(location.hostname);
const aiReport = { id: "osher-ai-private-service", title: "Osher AI service status", category: "Service status" };
const catalog = aiHost ? [...reportCatalog, privateTrafficReport, aiReport] : reportCatalog;
let context;
let summary;
let shownReports=[];
let lastReport;
let groupLimit=rowLimit,eventLimit=rowLimit;
const favoriteKey="osher-report-favorites-v1:"+ (aiHost?"private":"demo");
let favorites=new Set();
try{favorites=new Set(readReportFavorites(window.localStorage,favoriteKey,catalog));}catch{/* restricted storage */}
const favoriteOnly=byId("report-favorites-only");
const favoriteButton=byId("report-favorite");
const previousButton=byId("report-previous");
const nextButton=byId("report-next");
const exportCsv=byId("report-export-csv");
const copyCounts=byId("report-copy-counts");
const sort=byId("report-sort");
const expandGroups=byId("report-expand-groups");
const expandEvents=byId("report-expand-events");
const feedback=message=>{byId("report-action-status").textContent=message;};
const exportStates=(json=false,csv=false,copy=false)=>{download.disabled=!json;exportCsv.disabled=!csv;copyCounts.disabled=!copy;};
const formatTime=value=> (context?.utc?utcTime:time).format(new Date(value))+(context?.utc?" UTC":"");

function updateNavigation(){
  const index=shownReports.findIndex(report=>report.id===choice.value);
  previousButton.disabled=index<=0;nextButton.disabled=index<0||index>=shownReports.length-1;
  byId("report-position").textContent=index>=0?`Report ${index+1} of ${shownReports.length}`:"No reports";
  favoriteButton.disabled=index<0;
  const favored=index>=0&&favorites.has(choice.value);
  favoriteButton.setAttribute("aria-pressed",String(favored));
  favoriteButton.textContent=favored?"Remove favorite":"Favorite";
}
function moveReport(step){
  const index=shownReports.findIndex(report=>report.id===choice.value);
  const report=shownReports[index+step];
  if(!report)return;
  choice.value=report.id;draw();updateNavigation();
  if((step<0?previousButton:nextButton).disabled)choice.focus({preventScroll:true});
}


for (const name of new Set(catalog.map(report => report.category))) {
  category.add(new Option(name, name));
}

function updateChoices() {
  const selected = choice.value;
  const reports = reportChoices(catalog,{category:category.value,search:search.value,favoritesOnly:favoriteOnly.checked,favorites});
  shownReports=reports;
  choice.replaceChildren(...reports.map(report => new Option(report.title, report.id)));
  if (reports.some(report => report.id === selected)) choice.value = selected;
  choice.disabled = !reports.length;
  draw();
  updateNavigation();
}

function bucket(event, dimension) {
  switch (dimension) {
    case "hour": return new Date(event.time).toISOString().slice(0, 13) + ":00Z";
    case "day": return new Date(event.time).toISOString().slice(0, 10);
    case "component": return event.component;
    default: return dimension ? event.details?.[dimension] ?? "Unknown" : null;
  }
}

function summarize(matches, report, siteDomains) {
  const groups = new Map();
  for (const event of matches) {
    const group = bucket(event, report.dimension);
    const key = JSON.stringify([event.site, group]);
    if (!groups.has(key)) groups.set(key, { source: event.site, group, count: 0, values: [] });
    const row = groups.get(key);
    row.count++;
    const value = event.details?.[report.measure];
    if (Number.isFinite(value) && value >= 0) row.values.push(value);
  }
  if (report.id === "publish-triggers") {
    const observedSites = new Set(matches.map(event => event.site));
    for (const source of siteDomains) {
      if (!observedSites.has(source)) {
        groups.set(JSON.stringify([source, null]), { source, group: null, count: 0, values: [] });
      }
    }
  }
  return [...groups.values()].map(({ values, ...group }) => {
    if (!report.measure) return group;
    values.sort((a, b) => a - b);
    const samples = values.length;
    return {
      ...group, samples,
      average: samples ? values.reduce((sum, value) => sum + value, 0) / samples : null,
      p95: values[Math.ceil(samples * .95) - 1] ?? null,
      max: values.at(-1) ?? null,
    };
  }).sort((a, b) => b.count - a.count || a.source.localeCompare(b.source) ||
    String(a.group).localeCompare(String(b.group)));
}

const dimensions = {
  hour: "UTC hour", day: "UTC day", component: "Component", trigger: "Trigger",
  ciStatus: "CI status", package: "Package", error: "Error code", page: "Page",
  httpStatus: "HTTP status", originProtocol: "Origin protocol", action: "Action",
  jail: "Jail", rule: "Audit rule", unit: "Unit", jobResult: "Job result",
  priority: "Priority", source: "Collector",
};

function draw() {
  const report = catalog.find(item => item.id === choice.value);
  if(lastReport!==report?.id){lastReport=report?.id;groupLimit=rowLimit;eventLimit=rowLimit;}
  summary = null;
  const normalReport=Boolean(report&&report!==aiReport&&report!==privateTrafficReport&&context?.updated);
  byId("report-row-actions").hidden=!normalReport;
  if(!normalReport){expandGroups.hidden=true;expandEvents.hidden=true;}
  updateNavigation();
  byId("report-title").textContent = report?.title ?? "No matching reports";
  const results = byId("report-title").parentElement;
  results.hidden = !report || !context?.updated;
  const scope = byId("report-scope");
  if (!report) {
    scope.textContent = "No reports match this search.";
    exportStates();
    return;
  }
  if (report === aiReport && context) {
    results.hidden = false;
    const view = !context.source || context.source === aiHost ? context.aiEvidence : null;
    scope.textContent = view ? "Current private-origin observation; independent of the selected history range."
      : "Select Osher AI or All sources to view this report.";
    context.table("report-summary", ["Check", "Evidence"], view ? [
      ["Origin", view.headline], ["Access", view.access], ["Release", view.release],
      ["Fallback", view.fallback], ["Traffic", view.traffic],
    ] : [], "No evidence for the selected source.");
    const events = context.events.filter(event => event.site === aiHost);
    context.table("report-events", ["Time", "Source", "Event", "Action"], events.slice(0, eventLimit)
      .map(event => [formatTime(event.time), event.site, event.message, [context.action(event)]]),
      "No retained service events in this window.");
    if (view) {
      summary = {report:report.id, source:aiHost, ...view};
    }
    exportStates(Boolean(summary));
    return;
  }
  if (report === privateTrafficReport && context) {
    results.hidden = false;
    const scopeAllows = !context.source || context.source === terminalDomain;
    const view = scopeAllows ? context.terminalTraffic : null;
    const rows = terminalTrafficRows(view);
    scope.textContent = scopeAllows ? terminalTrafficState(view) : "Select ssh.osher.cc or All sources to view Terminal traffic.";
    context.table("report-summary", ["Protocol", "Metric", "Value"], rows,
      "No verified aggregate is available for this report.");
    context.table("report-events", ["Time", "Source", "Event"], [],
      "This report contains only aggregates; no individual requests or sessions are retained here.");
    if (view?.state === "measured") {
      const { source: measurement_source, ...aggregate } = view;
      summary = { report: report.id, source: terminalDomain, measurement_source, ...aggregate };
    }
    exportStates(Boolean(summary));
    return;
  }
  if (!context?.updated) {
    scope.textContent = "Waiting for a log snapshot.";
    exportStates();
    return;
  }

  const { events, updated, start, end, table, action } = context;
  const terminal = location.hostname === "deploy.osher.cc" ? terminalDomain : null;
  const source = context.source === terminalDomain && !terminal ? "" : context.source;
  const terminalScope = terminal && (!source || source === terminal);
  const siteDomains = context.siteDomains.filter(domain =>
    (!source || source === domain) && (terminal || domain !== terminalDomain));
  if (terminalScope && !siteDomains.includes(terminal)) siteDomains.push(terminal);
  const components = [report.component].flat();
  const matches = events.filter(event =>
    (!source || source === event.site) && (terminal || event.site !== terminalDomain) &&
    // Terminal Actions only packages the UI; require collector-recorded deployment for its trigger report.
    (report.id !== "publish-triggers" || event.site !== terminalDomain || event.component === "Deploy") &&
    (!report.component || components.includes(event.component)) && report.match(event));
  const p95Choice=[...sort.options].find(option=>option.value==="p95");
  p95Choice.disabled=!report.measure;
  if(p95Choice.disabled&&sort.value==="p95")sort.value="count";
  const rows = sortedReportRows(summarize(matches, report, siteDomains),sort.value);
  const format = value => value === null ? "—" : `${decimal.format(value)} ${report.unit}`;

  const noTerminalTrigger = report.id === "publish-triggers" && terminalScope && !matches.some(event => event.site === terminal);
  const terminalCoverage = noTerminalTrigger
    ? " · No terminal deploy trigger retained. GitHub packaging is not a deploy."
    : "";
  const evidence=context.logProblem?"unverified":"retained";
  const coverage=context.logProblem?" · Collection unverified; retained historical evidence only.":"";
  scope.textContent = `${source || "All sources"} · last ${(end - start) / 3600000} hours · ${count.format(matches.length)} matching retained events${terminalCoverage}${coverage}`;
  const previousFocus=document.activeElement;
  expandGroups.hidden=rows.length<=rowLimit;
  expandGroups.textContent=groupLimit===rowLimit?`Show up to ${Math.min(extendedLimit,rows.length)} groups`:"Show 20 groups";
  expandEvents.hidden=matches.length<=rowLimit;
  if((previousFocus===expandGroups&&expandGroups.hidden)||(previousFocus===expandEvents&&expandEvents.hidden))sort.focus({preventScroll:true});
  expandEvents.textContent=eventLimit===rowLimit?`Show up to ${Math.min(extendedLimit,matches.length)} events`:"Show 20 events";
  table("report-summary", [
    "Source", ...(report.dimension ? [dimensions[report.dimension]] : []), "Events",
    ...(report.measure ? ["Samples", "Average", "P95", "Maximum"] : []),
  ], rows.slice(0, groupLimit).map(row => [
    row.source, ...(report.dimension ? [row.group ?? "No trigger event retained"] : []), count.format(row.count),
    ...(report.measure ? [count.format(row.samples), format(row.average), format(row.p95), format(row.max)] : []),
  ]), "No retained events match this report.", `Showing ${Math.min(rows.length, groupLimit)} of ${rows.length} groups · sorted by ${sort.selectedOptions[0]?.textContent || "event count"}.`);
  table("report-events", ["Time", "Source", "Component", "Severity", "Event"],
    matches.slice(0, eventLimit).map(event => [
      formatTime(event.time), event.site, event.component, event.level, [action(event)],
    ]), "No matching events to investigate.", `Showing ${Math.min(matches.length, eventLimit)} of ${matches.length} matching events.`);

  summary = {
    report: report.id, title: report.title, source: source || null, collectedAt: updated,
    window: { from: new Date(start).toISOString(), to: new Date(end).toISOString() },
    dimension: report.dimension ?? null, unit: report.unit ?? null, matches: matches.length, rows,
    evidence_state:evidence, group_sort:sort.value, displayed_group_limit:groupLimit,
  };
  exportStates(true,true,true);
}

category.addEventListener("change", updateChoices);
search.addEventListener("input", updateChoices);
choice.addEventListener("change", draw);
favoriteOnly.addEventListener("change",updateChoices);
previousButton.addEventListener("click",()=>moveReport(-1));
nextButton.addEventListener("click",()=>moveReport(1));
byId("report-reset").addEventListener("click",()=>{
  category.value="";search.value="";favoriteOnly.checked=false;updateChoices();search.focus({preventScroll:true});
});
favoriteButton.addEventListener("click",()=>{
  const id=choice.value;if(!catalog.some(report=>report.id===id))return;
  if(favorites.has(id))favorites.delete(id);else favorites.add(id);
  favorites=new Set(validatedFavoriteIds([...favorites],catalog));
  try{window.localStorage.setItem(favoriteKey,JSON.stringify([...favorites]));feedback(favorites.has(id)?"Favorite saved in this browser.":"Favorite removed.");}
  catch{feedback("Favorites updated for this page; browser storage unavailable.");}
  updateChoices();
  if(favoriteButton.disabled)favoriteOnly.focus({preventScroll:true});
});
sort.addEventListener("change",draw);
expandGroups.addEventListener("click",()=>{groupLimit=groupLimit===rowLimit?extendedLimit:rowLimit;draw();});
expandEvents.addEventListener("click",()=>{eventLimit=eventLimit===rowLimit?extendedLimit:rowLimit;draw();});
exportCsv.addEventListener("click",()=>{
  const csv=reportCsv(summary);if(csv)downloadFile(csv,"text/csv;charset=utf-8",`console-${summary.report}.csv`);
});
copyCounts.addEventListener("click",async()=>{
  const value=aggregateReportMessage(summary);if(!value)return;
  try{await window.navigator.clipboard.writeText(value);feedback(value===aggregateReportMessage(summary)?"Report counts copied.":"Previous report counts copied.");}
  catch{feedback("Clipboard unavailable.");}
});
download.addEventListener("click", () => {
  if (summary) downloadFile(JSON.stringify(summary, null, 2), "application/json", `console-${summary.report}.json`);
});
updateChoices();

export function renderReports(data) {
  context = data;
  draw();
}
