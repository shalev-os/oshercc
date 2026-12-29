// Session-only observation ledger. No historical replay, persistent storage,
// command execution, automatic remediation, or causal inference.
export const HISTORY_LIMIT=60;
const knownHosts=new Set(["osher.cc","deploy.osher.cc","mazonhaosher.co.il","ai.osher.cc","ssh.osher.cc","portfolio.example","console.example","catalog.example"]);
const kinds=["site","release","delivery","timer","security","resource","coverage","connection","interface"];
const bool=value=>value===true?"active":value===false?"inactive":"unverified";
const reach=value=>value===true?"reported online":value===false?"reported offline":"unverified";
const build=site=>site.deploying===true?"deploying":site.building===true?"building":site.failed===true?"last deployment failed":"idle";
const sha=value=>typeof value==="string"&&/^[a-f0-9]{7,64}$/i.test(value)?value.slice(0,12):"unverified";
const timer=site=>site.manualDeploy||site.sharedTimer?"not independent":bool(site.timer);
const pressure=metric=>Number.isFinite(metric?.used)&&Number.isFinite(metric?.total)&&metric.total>0&&metric.used>=0?
  metric.used/metric.total>=.95?"95% or higher":metric.used/metric.total>=.85?"85% or higher":"below 85%":"unmeasured";
const load=host=>Number.isFinite(host?.load?.[0])&&host.load[0]>=0&&Number.isFinite(host.cores)&&host.cores>0?
  host.load[0]/host.cores>=2?"at least two per core":host.load[0]/host.cores>=1?"at least one per core":"below one per core":"unmeasured";
const sensorIntegrity=value=>["clean","changes","running","pending","failed"].includes(value)?value:"unverified";
const timeOf=value=>typeof value==="string"?Date.parse(value):Number.NaN;
const categoryLabel={site:"Site availability",release:"Release revision",delivery:"Deployment activity",timer:"Fallback timer",
  security:"Security sensor",resource:"Host resources",coverage:"Observation coverage",connection:"Status connection",interface:"Private interface"};
const toneAfter=value=>["reported offline","offline","last deployment failed","failed","95% or higher","inactive","changes"].includes(value)?"review":
  ["unverified","unmeasured","85% or higher","at least two per core","interrupted"].includes(value)?"note":"observed";

export function normalizeObservation(data){
  const at=timeOf(data?.sampled);
  if(!Number.isFinite(at)||!Array.isArray(data?.sites))return null;
  const sites={};
  for(const site of data.sites){
    if(!knownHosts.has(site?.domain)||Object.hasOwn(sites,site.domain))return null;
    sites[site.domain]={site:reach(site.online),release:sha(site.release),delivery:build(site),timer:timer(site)};
  }
  const security=data.security||{},host=data.host||{};
  return {at,sites,sensors:{"System audit":bool(security.auditActive),"SSH protection":bool(security.fail2ban),
      "File integrity":sensorIntegrity(security.integrity),"File integrity timer":bool(security.integrityTimer)},
    resources:{"Memory pressure":pressure(host.memory),"Swap pressure":pressure(host.swap),"Root disk pressure":pressure(host.disk),"CPU load per core":load(host)}};
}
export function observedChanges(previous,current){
  if(!previous||!current||current.at<=previous.at)return [];
  const records=[];
  const add=(kind,source,label,before,after,tone=toneAfter(after))=>{
    if(before!==after)records.push({kind,source,label,before,after,at:current.at,previousAt:previous.at,tone});
  };
  const allSites=new Set([...Object.keys(previous.sites),...Object.keys(current.sites)]);
  for(const host of allSites){
    const a=previous.sites[host],b=current.sites[host];
    if(!a||!b){add("coverage",host,"Site evidence",a?"observed":"not observed",b?"observed":"not observed","note");continue;}
    for(const field of ["site","release","delivery","timer"])add(field,host,categoryLabel[field],a[field],b[field]);
  }
  for(const label of Object.keys(current.sensors))add("security","server",label,previous.sensors[label],current.sensors[label]);
  for(const label of Object.keys(current.resources))add("resource","server",label,previous.resources[label],current.resources[label]);
  if(current.at-previous.at>300000)records.push({kind:"coverage",source:"server",label:"Observation interval",
    before:"Last accepted sample",after:`${Math.round((current.at-previous.at)/60000)} minutes between accepted samples`,
    at:current.at,previousAt:previous.at,tone:"note"});
  return records;
}
export function buildSessionLedger({limit=HISTORY_LIMIT}={}){
  const capacity=Number.isSafeInteger(limit)&&limit>0?Math.min(limit,HISTORY_LIMIT):HISTORY_LIMIT;
  let previous=null,firstAt=null,records=[],sequence=0,dropped=0,availability,connectionAt;
  const interfaces=new Map();
  let reviewedThrough=0,undoReview;
  function append(rows){
    for(const row of rows)records.unshift({...row,id:++sequence});
    if(records.length>capacity){dropped+=records.length-capacity;records.length=capacity;}
  }
  function observe(data,{available=true}={}){
    if(!available)return false;
    const normalized=normalizeObservation(data);
    if(!normalized||(previous&&normalized.at<=previous.at))return false;
    firstAt ??= normalized.at;
    append(observedChanges(previous,normalized));
    previous=normalized;
    return true;
  }
  function connection(state,at=Date.now()){
    if(!["fresh","interrupted"].includes(state)||!Number.isFinite(at))return false;
    if(availability===undefined){availability=state;connectionAt=at;return true;}
    if(availability===state||at<connectionAt)return false;
    append([{kind:"connection",source:"server",label:"Observed status connection",before:availability,after:state,
      at,previousAt:connectionAt,tone:state==="fresh"?"observed":"note"}]);
    availability=state;connectionAt=at;
    return true;
  }
  function iface(source,state,at=Date.now()){
    if(!["ai.osher.cc","ssh.osher.cc"].includes(source)||!["origin-online","online","offline","unverified"].includes(state)||!Number.isFinite(at))return false;
    const label=state==="origin-online"?"origin online":state==="online"?(source==="ai.osher.cc"?"origin online":"authenticated check online"):state==="offline"?"reported offline":"unverified";
    const prior=interfaces.get(source);
    if(prior&&at<prior.at)return false;
    if(prior?.label===label){interfaces.set(source,{label,at});return false;}
    if(prior)append([{kind:"interface",source,label:"Private interface evidence",before:prior.label,after:label,
      at,previousAt:prior.at,tone:toneAfter(label)}]);
    interfaces.set(source,{label,at});return true;
  }
  function review(){
    if(reviewedThrough===sequence)return false;
    undoReview=reviewedThrough;reviewedThrough=sequence;return true;
  }
  function undo(){if(undoReview===undefined)return false;reviewedThrough=undoReview;undoReview=undefined;return true;}
  function view(){return {firstAt,lastAt:previous?.at??null,availability,records:records.map(row=>({...row,unreviewed:row.id>reviewedThrough})),
    dropped,unreviewed:records.filter(row=>row.id>reviewedThrough).length,canUndo:undoReview!==undefined};}
  return {observe,connection,iface,review,undo,view};
}
export function filterSessionChanges(view,{source="",kind="",newOnly=false}={}){
  return view.records.filter(row=>(!source||row.source===source)&&(!kind||row.kind===kind)&&(!newOnly||row.unreviewed));
}
export function sessionChangeCounts(view,rows){
  return {schema:1,first_sample_utc:view.firstAt===null?null:new Date(view.firstAt).toISOString(),
    last_sample_utc:view.lastAt===null?null:new Date(view.lastAt).toISOString(),connection:view.availability??"unverified",
    retained_changes:view.records.length,dropped_older_changes:view.dropped,selected_changes:rows.length,
    review_signals:rows.filter(row=>row.tone==="review").length,unreviewed:rows.filter(row=>row.unreviewed).length,
    counts:kinds.map(kind=>({kind,count:rows.filter(row=>row.kind===kind).length})),
    caveat:"Client-observed session transitions only. No changes does not establish uptime, complete coverage, or absence of incidents. No source names, release IDs, raw events or private data exported."};
}
const format=at=>new Date(at).toISOString().replace("T"," ").slice(0,19)+" UTC";
export function mountSessionChanges(section,{copy,save}){
  const ledger=buildSessionLedger();
  const find=selector=>section.querySelector(selector);
  const source=find("#session-change-source"),kind=find("#session-change-kind"),newOnly=find("#session-change-new");
  const review=find("#review-session-changes"),undo=find("#undo-session-review"),copyBtn=find("#copy-session-changes"),saveBtn=find("#export-session-changes");
  const list=find("#session-change-list"),note=find("#session-change-status"),feedback=find("#session-change-feedback");
  for(const k of kinds)kind.add(new Option(categoryLabel[k]||k,k));
  let signature="";
  const selection=view=>filterSessionChanges(view,{source:source.value,kind:kind.value,newOnly:newOnly.checked});
  function render(){
    const view=ledger.view();
    const selected=source.value;
    const sources=[...new Set(view.records.map(row=>row.source))].sort();
    if([...source.options].slice(1).map(o=>o.value).join("|")!==sources.join("|")){
      source.replaceChildren(new Option("All sources",""),...sources.map(value=>new Option(value,value)));
      if(sources.includes(selected))source.value=selected;
    }
    const rows=selection(view);
    const text=view.firstAt===null?"Waiting for the first valid sample; it will be the baseline.":
      `${view.records.length} retained observed changes · ${view.unreviewed} not reviewed${view.dropped? ` · ${view.dropped} older changes omitted`:""} · ${view.availability??"connection unverified"}.`;
    if(note.textContent!==text)note.textContent=text;
    review.disabled=!view.unreviewed;undo.hidden=!view.canUndo;copyBtn.disabled=saveBtn.disabled=!rows.length;
    const key=JSON.stringify(rows);
    if(key===signature)return;signature=key;
    list.replaceChildren(...rows.map(row=>{
      const item=document.createElement("li");item.dataset.tone=row.tone;
      const title=document.createElement("strong");title.textContent=`${row.source} · ${row.label}`;
      const value=document.createElement("p");value.textContent=`${row.before} → ${row.after}`;
      const observed=document.createElement("time");observed.dateTime=new Date(row.at).toISOString();observed.textContent=format(row.at);
      const badge=document.createElement("small");badge.textContent=row.unreviewed?"Not reviewed":"Reviewed";
      item.append(title,value,observed,badge);return item;
    }));
    if(!rows.length){const empty=document.createElement("li");empty.textContent=view.records.length?"No observed changes match the selected filters.":"No transitions observed yet. This is not a health check.";list.append(empty);}
  }
  for(const control of [source,kind,newOnly])control.addEventListener("change",render);
  review.addEventListener("click",()=>{if(ledger.review()){render();undo.focus({preventScroll:true});}});
  undo.addEventListener("click",()=>{if(ledger.undo()){render();review.focus({preventScroll:true});}});
  copyBtn.addEventListener("click",async()=>{
    const view=ledger.view(),summary=sessionChangeCounts(view,selection(view));
    try{await copy(JSON.stringify(summary,null,2));feedback.textContent="Aggregate change counts copied.";}catch{feedback.textContent="Clipboard unavailable.";}
  });
  saveBtn.addEventListener("click",()=>{const view=ledger.view(),summary=sessionChangeCounts(view,selection(view));save(JSON.stringify(summary,null,2),"application/json","session-change-counts.json");});
  render();
  return {observe:(data,meta)=>{if(ledger.observe(data,meta))render();},
    connection:(state,at)=>{if(ledger.connection(state,at))render();},iface:(source,state,at)=>{if(ledger.iface(source,state,at))render();},ledger};
}
