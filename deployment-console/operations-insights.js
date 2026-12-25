import { sources, levels, categories, windows, thresholds, presets, scopeOf, formatPercent, buildInsights,
  insightsCSV, saveScope, loadScope, clearScope, hostHistory } from "./operations-insights-model.js";
import { downloadFile } from "./download.js";

export function mountInsights(hostname, anchor, {inspect=()=>{}, storage, copy, save=downloadFile, now=Date.now}={}) {
  if (hostname!=="deploy.osher.cc" || !anchor?.parentElement) return null;
  const panel=document.createElement("section");
  panel.id="operations-insights";panel.className="card insights-panel";
  panel.setAttribute("aria-labelledby","insights-heading");
  const add=(tag,text,parent=panel,cls)=>{
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    if(cls)el.className=cls;
    parent.append(el);return el;
  };
  const heading=add("h2","Operations insights");
  heading.id="insights-heading";heading.tabIndex=-1;
  add("p","Private retained-evidence workbench. Review freshness, operational trends and release proof without running commands or changing services.",panel,"insights-note");
  const top=add("nav",undefined,panel,"insights-jumps");
  top.setAttribute("aria-label","Insight section shortcuts");
  const announcement=add("p","Waiting for evidence",panel,"insights-announcement");
  announcement.setAttribute("role","status");
  const controls=add("fieldset",undefined,panel,"insights-controls");
  add("legend","Evidence scope",controls);
  const selects=new Map();
  function select(key,caption,values,all) {
    const label=add("label",caption,controls);
    const el=add("select",undefined,label);el.id="insights-"+key;
    if(all)el.append(new Option(all,""));
    for(const value of values) el.append(new Option(key==="hours"?value+" h":key==="latency"?value+" ms":value,String(value)));
    selects.set(key,el);
    el.addEventListener("change",()=>{scope=readControls();render();});
    return el;
  }
  select("hours","Window",windows);
  select("source","Source",sources,"All sources");
  select("level","Severity",levels,"All severities");
  select("category","Category",categories,"All categories");
  select("latency","Slow response over",thresholds);
  const preset=add("label","Quick scope",controls);
  const presetSelect=add("select",undefined,preset);
  presetSelect.id="insights-preset";
  presetSelect.append(new Option("Choose a preset",""));
  for(const name of Object.keys(presets))presetSelect.append(new Option(name,name));
  const actions=add("div",undefined,panel,"insights-actions");
  const button=(name,action,parent=actions)=>{
    const b=add("button",name,parent);b.type="button";b.addEventListener("click",action);return b;
  };
  const notice=add("p","Scope changes are temporary unless saved in this browser.",panel,"insights-note");
  notice.setAttribute("role","status");
  let scope=loadScope(storage),input={},history=[],view,lastPaint="";
  const writeControls=()=>{for(const [key,el]of selects)el.value=String(scope[key]);};
  const readControls=()=>scopeOf(Object.fromEntries([...selects].map(([key,el])=>[key,el.value])));
  const announce=text=>{if(notice.textContent!==text)notice.textContent=text;};
  writeControls();
  presetSelect.addEventListener("change",()=>{
    if(!Object.hasOwn(presets,presetSelect.value))return;
    scope=scopeOf(presets[presetSelect.value]);writeControls();render();presetSelect.value="";
    announce("Preset applied; use Save scope to keep it.");
  });
  button("Save scope",()=>announce(saveScope(storage,scope)?"Saved scope in this browser only.":"Browser storage unavailable; current scope remains active."));
  button("Restore saved",()=>{scope=loadScope(storage);writeControls();render();announce("Restored browser-local scope.");});
  button("Reset scope",()=>{const ok=clearScope(storage);scope=scopeOf(null);writeControls();render();
    announce(ok?"Scope reset and saved preference removed.":"Scope reset for this session; storage unavailable.");});
  button("Copy summary",async()=>{
    if(!view)return;
    try{await copy(JSON.stringify(view,null,2));announce("Aggregate evidence copied. No raw event content.");}
    catch{announce("Clipboard unavailable. Download JSON instead.");}
  });
  button("Export JSON",()=>view&&save(JSON.stringify(view,null,2),"application/json","osher-operations-insights.json"));
  button("Export CSV",()=>view&&save(insightsCSV(view),"text/csv;charset=utf-8","osher-operations-insights.csv"));
  const summary=add("div",undefined,panel,"insights-metrics");
  const tiles={};
  for(const [key,label] of Object.entries({events:"Retained events",alerts:"Warnings and errors",errors:"Errors",warnings:"Warnings",
    sources:"Reporting sources",categories:"Categories"})) {
    const tile=add("div",undefined,summary);add("span",label,tile);tiles[key]=add("strong","—",tile);
  }
  const sections=new Map();
  function section(id,title,open=false) {
    const detail=add("details",undefined,panel,"insights-section");
    detail.id="insights-"+id;detail.open=open;
    add("summary",title,detail);
    const body=add("div",undefined,detail,"insights-body");sections.set(id,body);
    const link=add("a",title,top);link.href="#"+detail.id;
    link.addEventListener("click",()=>{detail.open=true;detail.querySelector("summary").focus({preventScroll:true});});
    return body;
  }
  section("quality","Evidence quality",true);
  section("timeline","Time distribution",true);
  section("breakdown","Breakdown by source, category and severity");
  section("comparison","Previous window");
  section("http","HTTP evidence");
  section("incidents","Incident groups");
  section("releases","Serving release proof");
  section("capacity","Session capacity observations");
  section("actions","Review checklist",true);
  section("limits","Method and privacy");
  anchor.after(panel);
  const set=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  const number=n=>typeof n==="number"&&Number.isFinite(n)?String(Math.round(n*100)/100):"—";
  const stamp=v=>v??"Unavailable";
  function table(parent,caption,headers,rows) {
    const wrap=add("div",undefined,parent,"insights-table-wrap");wrap.tabIndex=0;
    wrap.setAttribute("role","region");wrap.setAttribute("aria-label",caption);
    const t=add("table",undefined,wrap);add("caption",caption,t);
    const head=t.createTHead().insertRow();
    for(const title of headers){const th=add("th",title,head);th.scope="col";}
    const body=t.createTBody();
    for(const row of rows){const tr=body.insertRow();for(const value of row){const td=tr.insertCell();
      if(value instanceof window.HTMLElement)td.append(value);else td.textContent=String(value??"—");
    }}
    if(!rows.length){const td=body.insertRow().insertCell();td.colSpan=headers.length;td.textContent="No retained evidence in this scope.";}
    return t;
  }
  const deferred=new Set();
  function repaint(id,draw) {
    const target=sections.get(id);
    // Do not replace an actively focused result table during a refresh.
    if(target.contains(document.activeElement)){deferred.add(id);return;}
    deferred.delete(id);
    target.replaceChildren();draw(target);
  }
  function render() {
    view=buildInsights(input,scope,history,now());
    const stable=JSON.stringify({...view,assessedAt:null});
    if(stable===lastPaint)return;
    lastPaint=stable;
    for(const [key,el] of Object.entries(tiles))set(el,String(view.totals[key]));
    set(announcement,`Status: ${view.status.state}; retained logs: ${view.log.state}. ${view.period.start??"Unknown start"} → ${view.period.end??"Unknown end"} (UTC).`);
    repaint("quality",target=>{
      table(target,"Collection timestamps",["Feed","State","Collected at (UTC)","Age (min)"],[
        ["Site/host status",view.status.state,stamp(view.status.at),number(view.status.ageMinutes)],
        ["Event log",view.log.state,stamp(view.log.at),number(view.log.ageMinutes)]]);
      table(target,"Retained-event quality",["Check","Count"],[
        ["Rows received",view.quality.received],["Safely aggregated",view.quality.accepted],
        ["Invalid source, level or time",view.quality.invalid],["Outside retained interval",view.quality.outside],
        ["Identical rows collapsed",view.quality.duplicate],["Unknown categories grouped as Other",view.quality.otherCategory],
        ["Rows beyond processing cap",view.quality.truncated]]);
      add("p","Counts describe the received snapshot, not complete source coverage. A zero count is not a health check.",target,"insights-note");
    });
    repaint("timeline",target=>{
      const max=Math.max(1,...view.trend.map(x=>x.total));
      const chart=add("div",undefined,target,"insights-chart");
      chart.setAttribute("aria-hidden","true");
      for(const x of view.trend) {
        const row=add("div",undefined,chart,"insights-bar-row");
        add("span",x.end.slice(11,16),row);const meter=add("div",undefined,row,"insights-bar");
        const bar=add("div",undefined,meter);bar.style.width=(100*x.total/max)+"%";
        if(x.error){const err=add("i",undefined,bar);err.style.width=(100*x.error/x.total)+"%";}
        add("strong",String(x.total),row);
      }
      table(target,"Equal duration UTC buckets",["Start","End","Total","Errors","Warnings","Passed publish"],view.trend.map(x=>[x.start.slice(0,16),x.end.slice(0,16),x.total,x.error,x.warning,x.published]));
      add("p","Bars represent retained event counts; empty buckets do not prove uptime.",target,"insights-note");
    });
    repaint("breakdown",target=>{
      for(const [key,rows] of Object.entries(view.breakdown))table(target,key[0].toUpperCase()+key.slice(1),["Group","Events"],
        [...rows].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label)).map(x=>[x.label,x.count]));
    });
    repaint("comparison",target=>{
      if(!view.comparison) {add("p","No comparable retained preceding window.",target);return;}
      add("p",`Previous: ${view.period.previousStart} → ${view.period.previousEnd}; ${view.comparison.previousEvents} retained events.`,target);
      table(target,"Difference from preceding equal interval",["Metric","Change"],[
        ["Events",number(view.comparison.events)],["Warnings and errors",number(view.comparison.alerts)],
        ["HTTP responses",number(view.comparison.responses)],["5xx rate (percentage points)",number(view.comparison.rate5xx)],
        ["P95 latency (ms)",number(view.comparison.p95)]]);
    });
    repaint("http",target=>{
      const h=view.http;
      table(target,"Retained website response evidence",["Metric","Value"],[
        ["Visit rows",h.visits],["Measured status codes",h.responses],["Missing status",h.noStatus],
        ["4xx responses",h.errors4xx],["5xx responses",h.errors5xx],["5xx share (not uptime)",formatPercent(h.rate5xx)],
        ["Latency measurements",h.latencySamples],["Missing latency",h.noLatency],["P50 (ms)",number(h.p50)],["P95 (ms)",number(h.p95)],
        ["P99 (ms)",number(h.p99)],["Maximum (ms)",number(h.max)],[`Over ${h.slowThreshold} ms`,h.slow]]);
      table(target,"Response families",["Status class","Count"],h.families.map(x=>[x.label,x.count]));
      add("p",h.latencyLowSample?"Fewer than 20 latency measurements — percentiles are especially sensitive to outliers.":"Percentiles use nearest-rank retained measurements.",target);
      add("p","Terminal and AI request bodies or traffic are not analysed here.",target,"insights-note");
    });
    repaint("incidents",target=>{
      add("p",`${view.incidents.totalGroups} groups; ${view.incidents.repeatedGroups} repeated groups. At most 30 shown. Shared category does not establish shared root cause. Inspect opens current log with matching filters.`,target);
      table(target,"Warnings and errors by source, category and severity",["Source","Category","Severity","Count","First observed","Last observed","Span (min)","Review"],view.incidents.groups.map(x=>{
        const b=document.createElement("button");b.type="button";b.textContent=x.category==="Other"?"Inspect source":"Inspect";
        b.title="Open current event log with these filters; it may have newer observations.";
        b.dataset.insightFocus=[x.source,x.category,x.level].join("|");b.addEventListener("click",()=>inspect(x,view.scope));
        return [x.source,x.category,x.level,x.events,x.first,x.last,x.spanMinutes,b];
      }));
    });
    repaint("releases",target=>{
      table(target,"Current reported release vs historical publication evidence",["Site","Availability","Release","Proof","Last proof","Matches","Log age","Deploy reported active"],view.releases.map(r=>
        [r.domain,r.availability,r.release,r.proof,r.proofAt,r.matchingProofs,r.logFreshness,r.buildActive?"Yes":"Not verified active"]));
      add("p","Release proof uses all retained logs and the exact reported commit rather than the event scope. Passing publication is not continuous uptime.",target,"insights-note");
    });
    repaint("capacity",target=>{
      add("p",`${view.capacityHistory.samples} distinct fresh samples in the open dashboard session; reset on reload. ${view.capacityHistory.firstAt??"No first sample"} → ${view.capacityHistory.lastAt??"No last sample"}.`,target);
      table(target,"Host resource observations (% except normalized load)",["Resource","Samples","Latest","Peak","Min","Change","Change/hour","Review level","Condition","Last observed"],
        view.capacity.map(c=>[c.resource,c.samples,number(c.latest),number(c.peak),number(c.minimum),number(c.change),number(c.hourlyChange),number(c.threshold),c.condition,c.latestAt]));
      add("p","Review levels are advisory (85% of capacity or load/core 1); hourly changes require at least 3 observations spanning 5 minutes. Not a forecast. A stale status still leaves historical session measurements.",target,"insights-note");
    });
    repaint("actions",target=>{
      const list=add("ul",undefined,target);for(const note of view.recommendations)add("li",note,list);
    });
    repaint("limits",target=>{
      const list=add("ul",undefined,target);for(const note of view.limits)add("li",note,list);
    });
  }
  panel.addEventListener("focusout",()=>queueMicrotask(()=>{
    if([...deferred].some(id=>!sections.get(id).contains(document.activeElement))){lastPaint="";render();}
  }));
  const update=data=>{
    input=data??{};
    history=hostHistory(history,input.sampled,input.host,input.available===true,now());
    render();
  };
  render();
  return {panel,update,view:()=>view};
}
