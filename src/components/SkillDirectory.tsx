import {useMemo,useRef,useState} from "react";
import {ArrowRight,ClipboardCopy,Download} from "lucide-react";
import "./skill-directory.css";

type Skill={id:string;name:string;area:string;source:string;scope:string;target:string};
const skills:readonly Skill[]=[
 {id:"voip",name:"VoIP / Asterisk",area:"Support",source:"Career history",scope:"Cloud telephone systems, network behavior and customer troubleshooting.",target:"#evidence-voice"},
 {id:"jira",name:"Jira",area:"Support",source:"Career history",scope:"Issue tracking and clear handoff to Development and DevOps.",target:"#evidence-tier2"},
 {id:"apis",name:"API integrations",area:"Support",source:"Career history",scope:"Investigation of application and integration behavior.",target:"#evidence-api"},
 {id:"network",name:"Networking",area:"Infrastructure",source:"Career history",scope:"VoIP networks, server communication and fault investigation.",target:"#evidence-network"},
 {id:"prtg",name:"PRTG",area:"Infrastructure",source:"Career history",scope:"Diagnosing reported live issues across servers.",target:"#evidence-network"},
 {id:"aws",name:"AWS",area:"Infrastructure",source:"Career history",scope:"Cloud service and production support investigations.",target:"#evidence-cloud"},
 {id:"linux",name:"Linux",area:"Infrastructure",source:"Credential",scope:"Linux Essentials credential and Linux project environment.",target:"#evidence-linux"},
 {id:"windows",name:"Windows Server",area:"Infrastructure",source:"Credential",scope:"Microsoft MCSA: Windows Server 2016.",target:"#evidence-windows"},
 {id:"sql",name:"SQL",area:"Data",source:"Career history",scope:"Data investigation while supporting technical customers.",target:"#evidence-sql"},
 {id:"kibana",name:"Kibana",area:"Data",source:"Career history",scope:"Log and issue investigation in production support.",target:"#evidence-sql"},
 {id:"qa",name:"Quality assurance",area:"Quality",source:"Career history",scope:"Daily testing of set-top boxes in a product lab.",target:"#evidence-qa"},
 {id:"docs",name:"Documentation and training",area:"Quality",source:"Career history",scope:"Guides, clear escalation notes and team training activities.",target:"#evidence-docs"},
 {id:"release",name:"GitHub Actions / release validation",area:"Quality",source:"Portfolio project",scope:"Tested build and deployment evidence in public portfolio projects.",target:"#project-portfolio"},
 {id:"nginx",name:"Nginx / web hosting",area:"Infrastructure",source:"Portfolio project",scope:"Portfolio delivery on Linux with a local health check and rollback approach.",target:"#project-portfolio"},
 {id:"security",name:"Cyber defense training",area:"Security",source:"Credential",scope:"Published Cyber Defense Practitioner training and completion evidence.",target:"#evidence-cyber"},
];
const areas=["All",...new Set(skills.map(item=>item.area))];
const sources=["All",...new Set(skills.map(item=>item.source))];
const csvCell=(value:string)=>'"'+value.replace(/"/g,'""')+'"';
export default function SkillDirectory(){
 const [area,setArea]=useState("All");
 const [source,setSource]=useState("All");
 const [linkedSkill,setLinkedSkill]=useState(()=>{const id=new URLSearchParams(window.location.search).get("skill");return skills.some(item=>item.id===id)?id!:"";});
 const initiallyLinked=useRef(Boolean(linkedSkill));
 const [query,setQuery]=useState(()=>skills.find(item=>item.id===linkedSkill)?.name??"");
 const [order,setOrder]=useState("default");
 const [status,setStatus]=useState("");
 const [fallback,setFallback]=useState("");
 const copyGeneration=useRef(0);
 const visible=useMemo(()=>{const filtered=skills.filter(item=>(!linkedSkill||item.id===linkedSkill)&&(area==="All"||item.area===area)&&(source==="All"||item.source===source)&&query.toLowerCase().trim().split(/\s+/).every(word=>[item.name,item.area,item.source,item.scope].join(" ").toLowerCase().includes(word)));if(order==="title")filtered.sort((a,b)=>a.name.localeCompare(b.name,"en"));if(order==="source")filtered.sort((a,b)=>a.source.localeCompare(b.source,"en")||a.name.localeCompare(b.name,"en"));return filtered;},[area,source,query,order,linkedSkill]);
 function clearStatus(){copyGeneration.current++;setStatus("");setFallback("");}
 function reset(){setArea("All");setSource("All");setQuery("");setLinkedSkill("");setOrder("default");clearStatus();}
 async function copy(value:string,success:string){const generation=++copyGeneration.current;try{await navigator.clipboard.writeText(value);if(generation!==copyGeneration.current)return;setStatus(success);setFallback("");}catch{if(generation!==copyGeneration.current)return;setStatus("Copy unavailable. Select the text below.");setFallback(value);}}
 function copySkills(){return copy(visible.map(item=>item.name+" — "+item.source+": "+item.scope+" https://osher.cc/"+item.target).join("\n"),"Skills summary copied.");}
 function csv(){
   const header=["Skill","Area","Evidence type","Scope","Public evidence URL"];
   const data=[header,...visible.map(item=>[item.name,item.area,item.source,item.scope,"https://osher.cc/"+item.target])].map(row=>row.map(csvCell).join(",")).join("\r\n");
   const url=URL.createObjectURL(new Blob([data],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="shalev-osher-skills-evidence.csv";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus("Skills CSV downloaded.");
 }
 return <section id="skill-directory" className="so-skill-directory" aria-labelledby="skill-directory-title"><div className="so-wrap">
   <header><p className="so-label">Evidence-indexed skills</p><h2 id="skill-directory-title">Find the technical evidence.</h2><p>Quickly locate documented skills by evidence type. Career history, credentials and portfolio projects are distinguished; no subjective skill scores or unrelated proficiency claims are assigned.</p></header>
   <details className="so-disclosure so-skill-disclosure" open={initiallyLinked.current || undefined}><summary>Search and filter skills</summary><div className="so-skill-controls">
     <label>Find a technical skill<input type="search" placeholder="VoIP, SQL, Linux..." value={query} onChange={e=>{setQuery(e.target.value);setLinkedSkill("");clearStatus();}}/></label>
     <label>Skill area<select value={area} onChange={e=>{setArea(e.target.value);setLinkedSkill("");clearStatus();}}>{areas.map(item=><option key={item}>{item}</option>)}</select></label>
     <label>Evidence type<select value={source} onChange={e=>{setSource(e.target.value);setLinkedSkill("");clearStatus();}}>{sources.map(item=><option key={item}>{item}</option>)}</select></label>
     <label>Skill order<select value={order} onChange={e=>{setOrder(e.target.value);clearStatus();}}><option value="default">Default</option><option value="title">Alphabetical</option><option value="source">Evidence type</option></select></label>
     <button type="button" className="so-secondary" onClick={reset}>Reset skill filters</button>
   </div></details>
   <p className="so-result-count" aria-live="polite">{visible.length} of {skills.length} documented skills</p>
   {visible.length?<><ul className="so-skill-list" aria-label="Documented skill evidence">{visible.map(item=><li key={item.id} id={"skill-"+item.id}><div><h3>{item.name}</h3><p className="so-skill-source">{item.area} · {item.source}</p></div><p>{item.scope}</p><a className="so-text-link" href={item.target} aria-label={"View evidence: "+item.name}>Evidence <ArrowRight size={15} aria-hidden="true"/></a></li>)}</ul><details className="so-disclosure so-export-disclosure"><summary>Export or share skills</summary><div className="so-skill-actions" role="group" aria-label="Skills summary actions"><button type="button" className="so-secondary" onClick={copySkills}><ClipboardCopy size={16} aria-hidden="true"/> Copy visible skills</button><button type="button" className="so-secondary" onClick={csv}><Download size={16} aria-hidden="true"/> CSV</button>{visible.length===1&&<button type="button" className="so-secondary" onClick={()=>copy("https://osher.cc/?skill="+encodeURIComponent(visible[0].id)+"#skill-directory","Skill link copied.")}>Copy skill link</button>}</div></details></>:<p className="so-empty">No skill evidence matches. Reset filters or try another term.</p>}
   <p role="status">{status}</p>{fallback&&<label>Copyable skills or link<textarea value={fallback} readOnly rows={5}/></label>}
 </div></section>;
}
