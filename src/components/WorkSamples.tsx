import {useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,ClipboardCopy,Download,Link2} from "lucide-react";
import "./work-samples.css";

type EvidenceRow={finding:string;meaning:string};
type Sample={id:string;title:string;area:string;summary:string;scope:string;observed:EvidenceRow[];unknown:string;recommendation:string;validation:string;source:string};
export const workSamples:readonly Sample[]=[
  {id:"voice-escalation",title:"Tier 2 escalation ticket",area:"Technical support",summary:"A fictional outbound call failure investigation organized for the receiving technical team.",scope:"One office, outbound voice calls only; inbound calls and other offices still work.",observed:[{finding:"Ticket: outbound calls fail after the office network change.",meaning:"Identify the affected office and avoid assuming a platform-wide incident."},{finding:"Synthetic SIP response: 403 Forbidden.",meaning:"The gateway receives a rejection instead of a timeout."},{finding:"Approved gateway configuration still refers to the office’s former address.",meaning:"Compare the approved configuration to the new address with the service owner."}],unknown:"The new address and its approval have not yet been independently confirmed.",recommendation:"Escalate the scoped evidence to the voice platform owner. Request validation of the approved address and a targeted change, not a broad restart.",validation:"Confirm an affected outbound call succeeds, unaffected sites remain healthy and rollback information is recorded.",source:"#lab"},
  {id:"integration-handoff",title:"API integration handoff",area:"Application support",summary:"A fictional webhook delivery incident documented without logging credentials.",scope:"A single synthetic integration stopped delivering notifications after an approved credential rotation.",observed:[{finding:"Synthetic delivery status: HTTP 401.",meaning:"Connectivity is established; investigate authentication rather than network timeout."},{finding:"Manual dashboard operations succeed.",meaning:"The issue appears scoped to delivery."},{finding:"The integration configuration still references the retired credential version.",meaning:"Confirm the approved replacement through the owning team without collecting secret values."}],unknown:"The new credential has not been tested by the integration owner.",recommendation:"Ask the owner to validate credential rotation and run one synthetic test event.",validation:"Verify one successful delivery and record the response category only. Do not include tokens or secrets in the ticket.",source:"#lab"},
  {id:"sql-investigation",title:"SQL and log investigation note",area:"Application support",summary:"A synthetic example of separating report latency evidence from a database hypothesis.",scope:"One reporting view slowed after a filter change; other application views remain responsive.",observed:[{finding:"Mock monitoring: sustained latency on one report route only.",meaning:"Compare the affected route to the baseline and avoid declaring a general outage."},{finding:"Illustrative plan observation: a table scan rather than the intended index path.",meaning:"The filter shape is a credible lead, not yet proof of cause."},{finding:"Mock timeline: latency appeared in the first release window after the filter change.",meaning:"Correlate the timing with the change record, without assuming causation."}],unknown:"Representative synthetic-data query plans before and after the proposed change are not yet available.",recommendation:"Document the suspected filter regression; request a read-only query-plan comparison in an approved test environment.",validation:"Record repeatable before/after measurements, result correctness and the agreed rollback path. Do not test destructive queries.",source:"#lab"},
  {id:"qa-reproduction",title:"QA reproduction and acceptance",area:"Quality assurance",summary:"A fictional reproducibility note for an interrupted filter workflow.",scope:"A test build of a searchable list occasionally retains a previous filter when the user changes categories.",observed:[{finding:"Reproduction: select one category, enter a search term, then switch categories.",meaning:"Test with controlled synthetic entries and record the exact interaction sequence."},{finding:"Expected: results reflect the new category and active query.",meaning:"Define the intended behavior independently of the suspected cause."},{finding:"Observed: prior-category entries remain until the query changes.",meaning:"Provide a concrete screenshot or text record using synthetic data."}],unknown:"The behavior has not been checked across all browser engines or input modes.",recommendation:"Create a deterministic regression test and coordinate the fix with the feature owner.",validation:"Repeat the exact steps with keyboard and touch, empty results, mobile viewport and both themes.",source:"#experience"},
  {id:"release-verification",title:"Release verification checklist",area:"IT & infrastructure",summary:"A fictional release evidence handoff that distinguishes successful deployment from build completion.",scope:"A public demo service receives a validated candidate release through an approved deployment procedure.",observed:[{finding:"Candidate build and targeted regression tests passed.",meaning:"This supports release readiness but is not proof of production deployment."},{finding:"Mock deployed commit is compared with the approved candidate.",meaning:"Confirm both identifiers match before claiming the release is active."},{finding:"Local health check and public endpoint checks are separate observations.",meaning:"A passing local check alone does not establish public reachability."}],unknown:"Production verification is pending in this fictional record.",recommendation:"Record artifact, deployed identity, endpoint result and timestamp. Escalate discrepancies rather than report success prematurely.",validation:"Check the original user-facing flow, confirm the prior release is available for rollback and document unresolved evidence.",source:"#projects"},
  {id:"storage-handoff",title:"Infrastructure capacity alert",area:"IT & infrastructure",summary:"A synthetic capacity investigation with an explicit retention boundary.",scope:"A log volume approaches its capacity threshold while traffic remains responsive.",observed:[{finding:"Mock storage alert identifies one volume, not the entire host.",meaning:"Use aggregate utilization and the affected mount scope to prioritize review."},{finding:"Read-only inspection identifies large rotated logs.",meaning:"Distinguish archived files from active service files."},{finding:"Approved retention policy applies to archive handling.",meaning:"Preserve required records and coordinate any proposed cleanup with the owner."}],unknown:"No archive eligibility or actual cleanup approval is represented in this sample.",recommendation:"Provide a scoped storage review and a proposed approved archival plan. Do not delete active or unreviewed logs.",validation:"Measure free space and verify application logging and monitoring continue functioning.",source:"#lab"},
  {id:"defensive-triage",title:"Defensive security alert triage",area:"Cyber defense",summary:"A fictional suspicious-login monitoring note based on authorized defensive review.",scope:"An approved monitoring system flags repeated failed authentication attempts in one synthetic service.",observed:[{finding:"Mock event summary: failed authentication count increased in the review window.",meaning:"Compare with ordinary baseline and verify data freshness."},{finding:"No confirmed successful unauthorized login is present in the supplied sample.",meaning:"Treat the alert as a lead, not a confirmed compromise."},{finding:"Approved records permit time, service and event-category review.",meaning:"Avoid collecting credentials, unnecessary personal data or raw sensitive payloads."}],unknown:"Whether the activity is legitimate, misconfigured or malicious is not established.",recommendation:"Follow the incident process, preserve authorized evidence and escalate to the responsible security team.",validation:"Record the owner’s decision, scope of affected service and verified follow-up findings. Do not disable access controls.",source:"#education"},
  {id:"service-desk",title:"Service desk troubleshooting note",area:"IT & infrastructure",summary:"A fictional workstation access ticket organized for a clear handoff.",scope:"One workstation cannot access an approved service while colleagues retain access.",observed:[{finding:"Affected workstation: service sign-in fails.",meaning:"First verify visible error and whether other applications still work."},{finding:"Other users can access the service.",meaning:"Narrow the investigation to the user or device context."},{finding:"Mock change record notes a recent configuration update.",meaning:"Confirm whether the timing and scope relate; do not assume the update is the cause."}],unknown:"No actual device identity, account details or credentials exist in this sample.",recommendation:"Use approved support procedures to collect safe diagnostics and involve the appropriate team if the issue remains unresolved.",validation:"Confirm the original authorized workflow succeeds, record the practical steps taken and document remaining uncertainty.",source:"#experience"},
];

const areas=["All",...new Set(workSamples.map(sample=>sample.area))];
function fromQuery(){const value=new URLSearchParams(window.location.search).get("sample");return workSamples.some(sample=>sample.id===value)?value!:workSamples[0].id;}
function plainText(sample:Sample){
 return ["SYNTHETIC WORK SAMPLE — not customer data",sample.title,sample.summary,"","Scope: "+sample.scope,"","Observed evidence and meaning:",...sample.observed.map(row=>"- "+row.finding+" "+row.meaning),"","Unknown: "+sample.unknown,"Recommended handoff: "+sample.recommendation,"Verification criteria: "+sample.validation,"Related portfolio section: https://osher.cc/"+sample.source].join("\n");
}
function download(value:string,filename:string,type:string){
 const url=URL.createObjectURL(new Blob([value],{type}));const link=document.createElement("a");link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function WorkSamples(){
 const [selected,setSelected]=useState(fromQuery);
 const [area,setArea]=useState("All");
 const [query,setQuery]=useState("");
 const [status,setStatus]=useState("");
 const [fallback,setFallback]=useState("");
 const copyGeneration=useRef(0);
 useEffect(()=>{
   function selectSample(event:Event){
     const id=(event as CustomEvent<unknown>).detail;
     if(typeof id!=="string"||!workSamples.some(item=>item.id===id))return;
     copyGeneration.current++;setSelected(id);setArea("All");setQuery("");setStatus("");setFallback("");
   }
   window.addEventListener("portfolio:show-sample",selectSample);
   return()=>window.removeEventListener("portfolio:show-sample",selectSample);
 },[]);
 const visible=useMemo(()=>workSamples.filter(item=>(area==="All"||item.area===area)&&query.trim().toLowerCase().split(/\s+/).every(word=>[item.title,item.area,item.summary,item.scope,item.recommendation].join(" ").toLowerCase().includes(word))),[area,query]);
 const active=visible.find(sample=>sample.id===selected)??visible[0];
 const clearStatus=()=>{copyGeneration.current++;setStatus("");setFallback("");};
 const reset=()=>{setArea("All");setQuery("");clearStatus();};
 async function copy(value:string,success:string){
   const generation=++copyGeneration.current;
   try{await navigator.clipboard.writeText(value);if(generation!==copyGeneration.current)return;setStatus(success);setFallback("");}
   catch{if(generation!==copyGeneration.current)return;setFallback(value);setStatus("Copy unavailable. Select the text below.");}
 }
 return <section id="work-samples" className="so-samples" aria-labelledby="work-samples-title"><div className="so-wrap">
   <header><p className="so-label">Practical outputs</p><h2 id="work-samples-title">See the handoff, not just the diagnosis.</h2><p>Browse eight explicitly fictional support artifacts. Each shows how an investigation can be documented, bounded and verified. These are illustrations, not records of customers or real incidents.</p></header>
   <details className="so-disclosure so-sample-disclosure"><summary>Filter work samples</summary><div className="so-sample-controls">
     <label>Find a work sample<input type="search" placeholder="SQL, release, ticket..." value={query} onChange={event=>{setQuery(event.target.value);clearStatus();}}/></label>
     <label>Work sample area<select value={area} onChange={event=>{setArea(event.target.value);clearStatus();}}>{areas.map(item=><option key={item}>{item}</option>)}</select></label>
     <button type="button" className="so-secondary" onClick={reset}>Reset sample filters</button>
   </div></details>
   <p className="so-result-count" aria-live="polite">{visible.length} of {workSamples.length} sample artifacts</p>
   {visible.length===0&&<p className="so-empty">No matching sample artifacts. Try another topic or reset the filters.</p>}
   {active&&<>
     <div className="so-sample-tabs" role="group" aria-label="Choose work sample">{visible.map(item=><button type="button" key={item.id} aria-pressed={active.id===item.id} onClick={()=>{setSelected(item.id);clearStatus();}}>{item.title}</button>)}</div>
     <article className="so-sample-card" aria-labelledby="sample-title">
       <p className="so-label">Synthetic sample · {active.area}</p><h3 id="sample-title">{active.title}</h3><p>{active.summary}</p>
       <h4>Scope</h4><p>{active.scope}</p>
       <h4>Evidence and interpretation</h4><dl className="so-sample-evidence">{active.observed.map(item=><div key={item.finding}><dt>{item.finding}</dt><dd>{item.meaning}</dd></div>)}</dl>
       <h4>What is not established</h4><p>{active.unknown}</p>
       <h4>Recommended handoff</h4><p>{active.recommendation}</p>
       <h4>Verification criteria</h4><p>{active.validation}</p>
       <a className="so-text-link" href={active.source}>Explore related portfolio evidence <ArrowRight size={16} aria-hidden="true"/></a>
       <details className="so-disclosure so-export-disclosure"><summary>Export or share this sample</summary><div className="so-sample-actions" role="group" aria-label="Sample export actions">
         <button type="button" className="so-secondary" onClick={()=>copy(plainText(active),"Sample copied.")}><ClipboardCopy size={16} aria-hidden="true"/> Copy sample</button>
         <button type="button" className="so-secondary" onClick={()=>download(plainText(active),"osher-sample-"+active.id+".txt","text/plain;charset=utf-8")}><Download size={16} aria-hidden="true"/> Text</button>
         <button type="button" className="so-secondary" onClick={()=>download(JSON.stringify({schemaVersion:1,synthetic:true,sourceUrl:"https://osher.cc/"+active.source,sample:active},null,2),"osher-sample-"+active.id+".json","application/json;charset=utf-8")}><Download size={16} aria-hidden="true"/> JSON</button>
         <button type="button" className="so-secondary" onClick={()=>copy("https://osher.cc/?sample="+encodeURIComponent(active.id)+"#work-samples","Sample link copied.")}><Link2 size={16} aria-hidden="true"/> Share link</button>
       </div></details>
       <p role="status">{status}</p>{fallback&&<label>Copyable sample or link<textarea value={fallback} readOnly rows={6}/></label>}
       <p className="so-sample-note">Exports are generated locally from synthetic data; no information is submitted.</p>
     </article>
   </>}
 </div></section>;
}
