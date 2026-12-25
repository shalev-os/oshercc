const hour = 3600000;
export const sources = ["server", "osher.cc", "deploy.osher.cc", "mazonhaosher.co.il", "ssh.osher.cc", "ai.osher.cc"];
export const levels = ["info", "success", "warning", "error"];
export const categories = ["Visits", "Deploy", "Build", "AIDE", "Fail2ban", "Auditd", "SOC", "Systemd", "Host services", "Kernel", "Lynis", "Other"];
export const windows = [1, 6, 24, 48, 168, 336];
export const thresholds = [250, 500, 1000, 2000];
export const presets = {
  overview: {hours:24,source:"",level:"",category:"",latency:1000},
  incidents: {hours:24,source:"",level:"error",category:"",latency:1000},
  release: {hours:48,source:"",level:"",category:"Deploy",latency:1000},
  performance: {hours:24,source:"",level:"",category:"Visits",latency:500},
  security: {hours:168,source:"server",level:"",category:"SOC",latency:1000},
};
export function scopeOf(input) {
  return {
    hours: windows.includes(Number(input?.hours)) ? Number(input.hours) : 24,
    source: sources.includes(input?.source) ? input.source : "",
    level: levels.includes(input?.level) ? input.level : "",
    category: categories.includes(input?.category) ? input.category : "",
    latency: thresholds.includes(Number(input?.latency)) ? Number(input.latency) : 1000,
  };
}
const time = value => typeof value === "string" ? Date.parse(value) : typeof value === "number" && value > 0 ? value : NaN;
const iso = value => Number.isFinite(value) && Math.abs(value) < 8640000000000000 ? new Date(value).toISOString() : null;
const validNumber = (value, max=Number.MAX_SAFE_INTEGER) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
const sha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value) ? value : null;
const unknown = "unverified";
export const formatPercent = n => n === null ? "—" : n.toFixed(1) + "%";

export function freshness(value, now, maxAge=5*60000) {
  const observed = time(value);
  if (!iso(observed)) return {state:"unavailable",at:null,ageMinutes:null};
  const delta = now-observed;
  if (delta < -60000) return {state:"clock mismatch",at:iso(observed),ageMinutes:null};
  return {state:delta > maxAge ? "stale" : "fresh",at:iso(observed),ageMinutes:Math.max(0,Math.floor(delta/60000))};
}

export function retainedEvidence(entries, collected, now=Date.now()) {
  const stamp = freshness(collected,now);
  const end = time(collected);
  const quality = { received:Array.isArray(entries)?entries.length:0, accepted:0, invalid:0, outside:0, duplicate:0, otherCategory:0, truncated:0 };
  if (stamp.state === "unavailable" || stamp.state === "clock mismatch") return {stamp, end:null, events:[], quality};
  const rows = Array.isArray(entries) ? entries : [];
  const raw = rows.slice(0,10000);
  quality.truncated = rows.length - raw.length;
  const events = [], seen=new Set();
  for (const event of raw) {
    const at=time(event?.time);
    if (!sources.includes(event?.site) || !levels.includes(event?.level) || !iso(at)) { quality.invalid++; continue; }
    if (at > end || at <= end - 336*hour) { quality.outside++; continue; }
    const component=categories.includes(event.component)?event.component:"Other";
    const details=event.details ?? {};
    const status=Number.isInteger(details.httpStatus) && details.httpStatus>=100 && details.httpStatus<600 ? details.httpStatus:null;
    const duration=validNumber(details.originResponseMs,24*hour)?details.originResponseMs:null;
    const commit=sha(details.commit);
    const outcome=["published","rollback","deferred","failed","started","verified","completed"].includes(details.outcome)?details.outcome:null;
    const health=["passed","failed"].includes(details.healthCheck)?details.healthCheck:null;
    // No raw messages, IPs, query payloads, command arguments, or arbitrary labels enter the model.
    // Only exact object duplicates are collapsed; distinct records with identical aggregate fields count separately.
    let identity;
    try { identity=JSON.stringify(event); } catch {quality.invalid++; continue;}
    if (seen.has(identity)) {quality.duplicate++; continue;}
    seen.add(identity);
    if (component==="Other" && event.component!=="Other") quality.otherCategory++;
    events.push({at,source:event.site,category:component,level:event.level,status,duration,commit,outcome,health});
  }
  events.sort((a,b)=>b.at-a.at);
  quality.accepted=events.length;
  return {stamp,end,events,quality};
}

const count = (rows,field,values) => values.map(label=>({label,count:rows.filter(e=>e[field]===label).length}));
const alerts = rows => rows.filter(e=>e.level==="error"||e.level==="warning");
function scoped(events, scope, start, end) {
  return events.filter(e=>e.at>start && e.at<=end && (!scope.source||e.source===scope.source)
    && (!scope.level||e.level===scope.level) && (!scope.category||e.category===scope.category));
}
export function percentile(values,fraction) {
  const sorted=values.filter(n=>validNumber(n)).sort((a,b)=>a-b);
  if (!sorted.length||!Number.isFinite(fraction)||fraction<=0||fraction>1) return null;
  return sorted[Math.ceil(sorted.length*fraction)-1];
}
export function httpMetrics(rows,latency=1000) {
  const requests=rows.filter(e=>e.category==="Visits" && ["osher.cc","deploy.osher.cc","mazonhaosher.co.il"].includes(e.source));
  const measured=requests.filter(e=>e.status!==null);
  const durations=requests.map(e=>e.duration).filter(n=>n!==null);
  const n5xx=measured.filter(e=>e.status>=500).length;
  const n4xx=measured.filter(e=>e.status>=400&&e.status<500).length;
  return {visits:requests.length,responses:measured.length,noStatus:requests.length-measured.length,
    families:[1,2,3,4,5].map(n=>({label:n+"xx",count:measured.filter(e=>Math.floor(e.status/100)===n).length})),
    errors5xx:n5xx,errors4xx:n4xx,rate5xx:measured.length?100*n5xx/measured.length:null,
    latencySamples:durations.length,noLatency:requests.length-durations.length,p50:percentile(durations,.5),
    p95:percentile(durations,.95),p99:percentile(durations,.99),max:durations.length?Math.max(...durations):null,
    slowThreshold:latency,slow:durations.filter(n=>n>latency).length,latencyLowSample:durations.length<20};
}
export function eventBuckets(rows,start,end,size=12) {
  if (!Number.isFinite(start)||!Number.isFinite(end)||end<=start) return [];
  return Array.from({length:size},(_,i)=>{
    const from=start+(end-start)*i/size,to=start+(end-start)*(i+1)/size;
    const entries=rows.filter(e=>e.at>from&&e.at<=to);
    return {start:iso(from),end:iso(to),total:entries.length,error:entries.filter(e=>e.level==="error").length,
      warning:entries.filter(e=>e.level==="warning").length,published:entries.filter(e=>e.category==="Deploy"&&e.outcome==="published"&&e.health==="passed").length};
  });
}
export function clusters(rows) {
  const map=new Map();
  for (const e of alerts(rows)) {
    const key=[e.source,e.category,e.level].join("|");
    const group=map.get(key)??{source:e.source,category:e.category,level:e.level,events:0,first:e.at,last:e.at};
    group.events++;
    group.first=Math.min(group.first,e.at);
    group.last=Math.max(group.last,e.at);
    map.set(key,group);
  }
  return [...map.values()].sort((a,b)=>b.events-a.events||b.last-a.last||a.source.localeCompare(b.source))
    .map(g=>({...g,first:iso(g.first),last:iso(g.last),repeated:g.events>1,spanMinutes:Math.floor((g.last-g.first)/60000)}));
}
export function releaseMatrix(sites,statusStamp,available,events,logStamp) {
  return ["osher.cc","deploy.osher.cc","mazonhaosher.co.il"].map(domain=>{
    const matches=Array.isArray(sites)?sites.filter(s=>s?.domain===domain):[];
    const site=matches.length===1?matches[0]:null;
    const current=available&&statusStamp.state==="fresh"&&site;
    const commit=current?sha(site.release):null;
    const availability=current&&typeof site.online==="boolean"?(site.online?"online":"offline"):unknown;
    const records=commit?events.filter(e=>e.source===domain&&e.category==="Deploy"&&e.commit===commit&&e.outcome==="published"&&e.health):[];
    const latest=records[0];
    const conflict=latest&&records.some(r=>r.at===latest.at&&r.health!==latest.health);
    const proof=!commit?"current release unverified":!latest?"no matching retained proof":conflict?"conflicting latest publication evidence":
      latest.health==="passed"?"passing publication retained":"failing publication retained";
    return {domain,availability,release:commit?commit.slice(0,12):null,proof,proofAt:latest?iso(latest.at):null,
      logFreshness:logStamp.state,matchingProofs:records.length,buildActive:current?site.deploying===true:false};
  });
}
const ratio = m => validNumber(m?.used)&&validNumber(m?.total)&&m.total>0&&m.used<=m.total ? 100*m.used/m.total:null;
export function hostHistory(previous,sampled,host,available,now=Date.now()) {
  const out=Array.isArray(previous)?previous:[];
  const at=time(sampled);
  if (!available||freshness(sampled,now).state!=="fresh"||!iso(at)||at>now||at<=(out.at(-1)?.at??0)||!host) return out;
  const load=validNumber(host.load?.[0])&&validNumber(host.cores)&&host.cores>0 ? host.load[0]/host.cores:null;
  const sample={at,memory:ratio(host.memory),disk:ratio(host.disk),swap:ratio(host.swap),load};
  return [...out,sample].slice(-120);
}
export function capacitySummary(history) {
  const samples=Array.isArray(history)?history:[];
  return ["memory","disk","swap","load"].map(key=>{
    const measured=samples.filter(s=>validNumber(s[key]));
    const last=measured.at(-1),first=measured[0],elapsed=last&&first?last.at-first.at:0;
    const values=measured.map(e=>e[key]);
    const threshold=key==="load"?1:85;
    const current=last?.[key]??null;
    const rate=elapsed>=5*60000&&values.length>=3?(current-first[key])/(elapsed/hour):null;
    return {resource:key,samples:values.length,latest:current,peak:values.length?Math.max(...values):null,
      minimum:values.length?Math.min(...values):null,change:values.length>1?current-first[key]:null,
      hourlyChange:rate,threshold,condition:current===null?"not measured":current>=threshold?"above review threshold":"below review threshold",
      latestAt:last?iso(last.at):null};
  });
}
const recommendation=(evidence,scope,rows,http,groups,releases,capacity)=>{
  const notes=[];
  if(evidence.stamp.state!=="fresh") notes.push("Refresh the retained log before acting on current conditions.");
  if(http.errors5xx) notes.push("Review retained 5xx responses and compare origin logs.");
  if(groups.some(g=>g.repeated)) notes.push("Review repeated warning/error groups; repetition is not proof of a shared root cause.");
  if(releases.some(r=>r.proof==="failing publication retained"||r.proof==="conflicting latest publication evidence")) notes.push("Inspect the latest failing or conflicting publication evidence before any further deployment.");
  if(capacity.some(r=>r.condition==="above review threshold")) notes.push("Review elevated host resource samples; this is not a capacity forecast.");
  if(!rows.length) notes.push("No retained events match this scope. Absence is not evidence of normal operation.");
  if(scope.category==="Visits" && !http.responses) notes.push("HTTP response evidence is unavailable for these filters.");
  return notes.length?notes:["Inspect supporting evidence before proposing any operational change."];
};
export function buildInsights(input={},rawScope={},history=[],now=Date.now()) {
  const scope=scopeOf(rawScope);
  const evidence=retainedEvidence(input.events,input.eventsAt,now);
  const status=freshness(input.sampled,now);
  if(input.available!==true&&status.state==="fresh") status.state="connection unavailable";
  const end=evidence.end,start=end===null?null:end-scope.hours*hour;
  const rows=end===null?[]:scoped(evidence.events,scope,start,end);
  const previousStart=start===null?null:start-scope.hours*hour;
  const previous=previousStart===null||scope.hours===336?[]:scoped(evidence.events,scope,previousStart,start);
  const comparisonSupported=previousStart!==null && previousStart>=end-336*hour && previous.length>0;
  const http=httpMetrics(rows,scope.latency),before=httpMetrics(previous,scope.latency);
  const group=clusters(rows);
  const releases=releaseMatrix(input.sites,status,input.available===true,evidence.events,evidence.stamp);
  const capacity=capacitySummary(history);
  return {schema:1,assessedAt:iso(now),scope,status,log:evidence.stamp,quality:evidence.quality,
    period:{start:iso(start),end:iso(end),previousStart:comparisonSupported?iso(previousStart):null,previousEnd:comparisonSupported?iso(start):null},
    totals:{events:rows.length,alerts:alerts(rows).length,errors:rows.filter(e=>e.level==="error").length,warnings:rows.filter(e=>e.level==="warning").length,
      sources:new Set(rows.map(e=>e.source)).size,categories:new Set(rows.map(e=>e.category)).size},
    breakdown:{sources:count(rows,"source",sources),categories:count(rows,"category",categories),levels:count(rows,"level",levels)},
    trend:eventBuckets(rows,start,end),http,
    comparison:comparisonSupported?{events:rows.length-previous.length,alerts:alerts(rows).length-alerts(previous).length,
      responses:http.responses-before.responses,rate5xx:http.rate5xx!==null&&before.rate5xx!==null?http.rate5xx-before.rate5xx:null,
      p95:http.p95!==null&&before.p95!==null?http.p95-before.p95:null,previousEvents:previous.length}:null,
    incidents:{groups:group.slice(0,30),totalGroups:group.length,repeatedGroups:group.filter(g=>g.repeated).length},
    releases,capacity,capacityHistory:{samples:history.length,firstAt:history.length?iso(history[0].at):null,lastAt:history.length?iso(history.at(-1).at):null},
    recommendations:recommendation(evidence,scope,rows,http,group,releases,capacity),
    limits:["Retained records are not a full availability measurement.","No raw event content, client identifiers or secrets included.",
      "Host resource history is limited to this dashboard session.","Release proof is historical; source and severity filters apply to event aggregates, not release verification or host samples.",
      "Standby and automatic failover are evaluated separately in Continuity assessment."],
  };
}
export function insightsCSV(view) {
  // Fixed text + validated source and numeric fields; no user-entered cell or raw telemetry.
  const cell=v=>'"'+String(v??"").replaceAll('"','""')+'"';
  const rows=[["scope","metric","value"],["quality","retained",view.quality.accepted],
    ["scope","hours",view.scope.hours],["window","from",view.period.start],["window","to",view.period.end],
    ["freshness","status",view.status.state],["freshness","logs",view.log.state],
    ...Object.entries(view.totals).map(([k,v])=>["total",k,v]),
    ...view.breakdown.sources.map(x=>["source",x.label,x.count]),
    ...view.breakdown.levels.map(x=>["severity",x.label,x.count]),
    ...view.breakdown.categories.map(x=>["category",x.label,x.count]),
    ...view.trend.map(x=>["interval end",x.end,x.total]),
    ...view.http.families.map(x=>["HTTP family",x.label,x.count])];
  return rows.map(row=>row.map(cell).join(",")).join("\r\n");
}
export function saveScope(storage,scope) {
  try {storage.setItem("osher-insights-scope-v1",JSON.stringify(scopeOf(scope)));return true;} catch{return false;}
}
export function loadScope(storage) {
  try {return scopeOf(JSON.parse(storage.getItem("osher-insights-scope-v1")));} catch{return scopeOf(null);}
}
export function clearScope(storage) {
  try {storage.removeItem("osher-insights-scope-v1");return true;}catch{return false;}
}
