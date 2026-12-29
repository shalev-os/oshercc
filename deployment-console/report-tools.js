import { spreadsheetCell } from "./snapshot-validation.js";

export function reportChoices(catalog,{category="",search="",favoritesOnly=false,favorites=new Set()}={}) {
  const words=String(search).trim().toLowerCase().slice(0,200).split(/\s+/u).filter(Boolean);
  return catalog.filter(report=>(!category||report.category===category)&&(!favoritesOnly||favorites.has(report.id))&&
    words.every(word=>`${report.title} ${report.category}`.toLowerCase().includes(word)));
}
export function validatedFavoriteIds(value,catalog) {
  const ids=new Set(catalog.map(report=>report.id));
  return [...new Set(Array.isArray(value)?value.filter(id=>typeof id==="string"&&ids.has(id)):[])].slice(0,100);
}
export function readReportFavorites(storage,key,catalog) {
  try{return validatedFavoriteIds(JSON.parse(storage.getItem(key)||"[]"),catalog);}catch{return [];}
}
export function sortedReportRows(rows,sort) {
  const stable=(a,b)=>a.source.localeCompare(b.source)||String(a.group).localeCompare(String(b.group));
  const count=(a,b)=>b.count-a.count||stable(a,b);
  const p95=(a,b)=>(Number.isFinite(b.p95)?b.p95:-1)-(Number.isFinite(a.p95)?a.p95:-1)||count(a,b);
  return [...rows].sort(sort==="source"?stable:sort==="p95"?p95:count);
}
export function aggregateReportMessage(summary) {
  if(!summary||!Array.isArray(summary.rows)||!summary.window)return "";
  const measured=summary.rows.some(row=>Object.hasOwn(row,"samples"));
  return ["Retained report summary",summary.title,`Window (UTC): ${summary.window.from} → ${summary.window.to}`,
    `Collected: ${summary.collectedAt} · evidence: ${summary.evidence_state}`,
    `Selection: ${summary.source?"one selected source":"all sources"} · matches: ${summary.matches} · groups: ${summary.rows.length}`,
    ...(measured?[`Measurement samples: ${summary.rows.reduce((n,row)=>n+(row.samples||0),0)}`]:[]),
    "Counts are retained observations, not complete coverage. No raw events, labels, sources, identifiers or commands are included."].join("\n");
}
export function reportCsv(summary) {
  if(!summary||!Array.isArray(summary.rows)||!summary.window)return "";
  const measured=summary.rows.some(row=>Object.hasOwn(row,"samples"))||Boolean(summary.unit);
  const fields=["report","collectedAt","windowFrom","windowTo","evidenceState","source","dimension","group","events",...(measured?["samples","average","p95","maximum","unit"]:[])];
  const rows=summary.rows.map(row=>[
    summary.report,summary.collectedAt,summary.window.from,summary.window.to,summary.evidence_state,row.source,summary.dimension,row.group,row.count,
    ...(measured?[row.samples,row.average,row.p95,row.max,summary.unit]:[]),
  ].map(spreadsheetCell).join(","));
  return "\uFEFF"+[fields.join(","),...rows].join("\r\n");
}
