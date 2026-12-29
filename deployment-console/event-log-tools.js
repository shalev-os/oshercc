const fields = new Set(["source","category","level","message","commit","ip","status","before","after"]);
const index = new WeakMap();
const lower = value => String(value ?? "").toLowerCase();
const normalizedDate = value => /^(?:\d{4}-\d{2}-\d{2}|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?Z)$/i.test(value) && Number.isFinite(Date.parse(value));
const validStatus = value => Number.isInteger(value) && value >=100 && value <=599;
const validLatency = value => Number.isFinite(value) && value >=0;
export const queryLimit = 500;
export function compileEventQuery(input) {
  const query = String(input ?? "").trim().slice(0,queryLimit);
  const terms = [];
  let i=0, problem="";
  while (i<query.length && terms.length<20) {
    while (/\s/u.test(query[i] || "")) i++;
    if(i>=query.length) break;
    const exclude=query[i]==="-" && i+1<query.length && !/\s/u.test(query[i+1]);
    if(exclude)i++;
    let field="all";
    const hint=query.slice(i).match(/^([a-z]+):/i);
    if(hint && fields.has(lower(hint[1]))){field=lower(hint[1]);i+=hint[0].length;}
    let value="";
    if(query[i]==='"'){
      i++;
      while(i<query.length && query[i]!=='"')value+=query[i++];
      if(query[i]==='"')i++; else problem="Missing closing quote; matching the remaining text.";
    }else while(i<query.length&&!/\s/u.test(query[i]))value+=query[i++];
    value=value.trim().toLowerCase();
    if(!value){problem ||=(field==="all"?"Use a nonempty phrase.":`Enter a value after ${field}:`);continue;}
    if(["before","after"].includes(field)&&!normalizedDate(value)){
      problem=`${field}: requires YYYY-MM-DD or an ISO UTC timestamp.`;
      return {terms:[],problem,invalid:true,visits:false};
    }
    if(field==="status"&&!/^(?:[1-5]\d\d|[1-5]xx|missing)$/.test(value)){
      return {terms:[],problem:"status: requires an HTTP code, family (5xx), or missing.",invalid:true,visits:true};
    }
    terms.push({field,value,exclude});
  }
  if(i<query.length)problem="Search uses the first 20 terms.";
  return {terms,problem,invalid:false,visits:terms.some(term=>term.field==="status")};
}
function evidence(event) {
  let result=index.get(event);
  if(result)return result;
  const detail=event.details || {};
  const fields={source:lower(event.site),category:lower(event.component),level:lower(event.level),message:lower(event.message),
    commit:lower(detail.commit),ip:[lower(detail.sourceIp),lower(detail.clientIp)].filter(Boolean).join(" "),status:detail.httpStatus,
    at:Date.parse(event.time)};
  result={...fields,all:[fields.source,fields.category,fields.level,fields.message,lower(JSON.stringify(detail))].join(" ")};
  index.set(event,result);
  return result;
}
export function matchesEventQuery(event, compiled) {
  if(compiled.invalid)return false;
  if(!compiled.terms.length)return true;
  const row=evidence(event);
  for(const {field,value,exclude} of compiled.terms){
    let matched=false;
    if(field==="before" || field==="after") matched=field==="before" ? row.at<Date.parse(value) : row.at>=Date.parse(value);
    else if(field==="status") matched=event.component==="Visits"&&(value==="missing"?!validStatus(row.status):validStatus(row.status)&&(value.endsWith("xx")?Math.floor(row.status/100)===Number(value[0]):row.status===Number(value)));
    else if(field==="level") matched=row.level===value;
    else matched=String(row[field]??"").includes(value);
    if(exclude?matched:!matched)return false;
  }
  return true;
}
export const httpFamilies=["","1xx","2xx","3xx","4xx","5xx","missing"];
export const latencyFilters=["","250","1000","missing"];
export function matchesHttpEvidence(event, family, latency) {
  if(!family&&!latency)return true;
  if(event.component!=="Visits")return false;
  const {httpStatus:status,originResponseMs:ms}=event.details||{};
  if(family&&!(family==="missing"?!validStatus(status):validStatus(status)&&Math.floor(status/100)===Number(family[0])))return false;
  if(latency&&!(latency==="missing"?!validLatency(ms):validLatency(ms)&&ms>=Number(latency)))return false;
  return true;
}
const permittedSources=new Set(["","osher.cc","deploy.osher.cc","mazonhaosher.co.il","ai.osher.cc","ssh.osher.cc","server","portfolio.example","console.example","catalog.example"]);
const permittedCategories=new Set(["","Visits","Deploy","Build","GitHub Actions","AIDE","Fail2ban","Auditd","SOC","Systemd","Host services","Host errors","Kernel","Lynis"]);
const levels=["info","success","warning","error"];
const choice=(value,choices,fallback="")=>choices.includes(value)?value:fallback;
// Only catalogued scope preferences enter the saved view; no arbitrary search
// term, client IP, commit, incident body, related/pinned event, or timestamp.
export function viewPreferences(raw) {
  return {schema:1,source:permittedSources.has(raw?.source)?raw.source:"",category:permittedCategories.has(raw?.category)?raw.category:"",range:choice(raw?.range,["","1","24","48","168","336"]),
    severity:levels.filter(level=>Array.isArray(raw?.severity)&&raw.severity.includes(level)),
    includeRoutine:raw?.includeRoutine===true,utc:raw?.utc===true,order:choice(raw?.order,["newest","oldest"],"newest"),pageSize:choice(raw?.pageSize,["5","10","25","50"],"5"),
    http:choice(raw?.http,httpFamilies),latency:choice(raw?.latency,latencyFilters)};
}
export function readView(storage,key) {
  try{const data=JSON.parse(storage?.getItem(key)??"null");return data?.schema===1?viewPreferences(data):null;}catch{return null;}
}
export function eventCountBrief(events, collected) {
  const counts=Object.fromEntries(levels.map(level=>[level,events.filter(event=>event.level===level).length]));
  const visits=events.filter(event=>event.component==="Visits");
  const measured=visits.filter(event=>validStatus(event.details?.httpStatus));
  return ["Filtered retained event counts",`Collected (UTC): ${typeof collected==="string"&&Number.isFinite(Date.parse(collected))?new Date(collected).toISOString():"unverified"}`,
    `Total: ${events.length} · Info ${counts.info} · Success ${counts.success} · Warning ${counts.warning} · Error ${counts.error}`,
    `Page loads: ${visits.length} · Recorded HTTP outcomes: ${measured.length} · missing status ${visits.length-measured.length}`,
    `HTTP 4xx: ${measured.filter(event=>Math.floor(event.details.httpStatus/100)===4).length} · HTTP 5xx: ${measured.filter(event=>Math.floor(event.details.httpStatus/100)===5).length}`,
    "Counts reflect the selected retained records, not complete coverage or current availability. No raw messages, addresses, queries, domains or commits included."].join("\n");
}
export function comparePinned(first,second) {
  const firstAt=Date.parse(first?.time),secondAt=Date.parse(second?.time);
  if(!first||!second||!Number.isFinite(firstAt)||!Number.isFinite(secondAt))return null;
  const a=first.details||{},b=second.details||{};
  const duration=secondAt-firstAt;
  return {duration,sourceSame:first.site===second.site,categorySame:first.component===second.component,
    severity:[first.level,second.level],http:[validStatus(a.httpStatus)?a.httpStatus:null,validStatus(b.httpStatus)?b.httpStatus:null],
    latency:[validLatency(a.originResponseMs)?a.originResponseMs:null,validLatency(b.originResponseMs)?b.originResponseMs:null],
    latencyDelta:validLatency(a.originResponseMs)&&validLatency(b.originResponseMs)?b.originResponseMs-a.originResponseMs:null};
}
