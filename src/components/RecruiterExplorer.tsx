import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Bookmark, Check, ClipboardCopy, Download, ExternalLink, Filter, Printer } from "lucide-react";
import "./portfolio-explorer.css";

const evidence = [
  { id:"tier2", title:"Tier 2 support", area:"Support", detail:"Investigated live customer issues and partnered with Development and DevOps at Voicenter (2023–2026).", tools:"Jira · Kibana", link:"#experience" },
  { id:"voice", title:"Cloud telephony", area:"Support", detail:"Supported strategic customers and troubleshot VoIP networks and phone systems.", tools:"Asterisk · VoIP", link:"#experience" },
  { id:"api", title:"API integration", area:"Support", detail:"Worked with API integrations and technical troubleshooting across products.", tools:"APIs · Jira", link:"#lab" },
  { id:"cloud", title:"Cloud infrastructure", area:"Infrastructure", detail:"Worked with AWS and server investigations; portfolio releases run on Linux and Nginx.", tools:"AWS · Nginx · Linux", link:"#projects" },
  { id:"network", title:"Network troubleshooting", area:"Infrastructure", detail:"Analyzed VoIP networks and diagnosed issues across servers.", tools:"Networking · PRTG", link:"#experience" },
  { id:"linux", title:"Linux foundations", area:"Infrastructure", detail:"Linux Essentials certification and Linux-based portfolio project work.", tools:"LPI · Linux", link:"#education" },
  { id:"windows", title:"Windows Server", area:"Infrastructure", detail:"Microsoft MCSA: Windows Server 2016 credential.", tools:"MCSA · Windows Server", link:"#education" },
  { id:"sql", title:"Data investigation", area:"Support", detail:"Worked with SQL and Kibana during customer support; synthetic report investigation is available in the lab.", tools:"SQL · Kibana", link:"#lab" },
  { id:"qa", title:"Quality assurance", area:"Quality", detail:"Performed daily QA testing in a Sagemcom lab for Altice products (2018–2021).", tools:"Reproduction · Verification", link:"#experience" },
  { id:"docs", title:"Documentation and training", area:"Quality", detail:"Wrote guides and presentations and helped train strategic-customer support colleagues.", tools:"Guides · Presentations", link:"#experience" },
  { id:"release", title:"Validated releases", area:"Quality", detail:"The portfolio uses a validated main branch and local health checks with a rollback path.", tools:"GitHub Actions · Nginx", link:"#projects" },
  { id:"cyber", title:"Cyber-defense training", area:"Quality", detail:"Completed a Cyber Defense Practitioner program; view the published credentials.", tools:"Cyber defense · Training", link:"#education" },
] as const;
const roles = [
  { id:"support", title:"Technical Support / Tier 2", summary:"Customer-facing investigation, clear escalation and incident ownership.", ids:["tier2","voice","api","sql","docs","network"] },
  { id:"it", title:"IT / Infrastructure", summary:"Systems, networking, cloud service investigation and documented credentials.", ids:["cloud","network","linux","windows","cyber","release"] },
  { id:"application", title:"Application Support", summary:"Application behavior, evidence-led diagnosis, integration and data investigation.", ids:["api","sql","tier2","qa","docs","release"] },
  { id:"qa", title:"QA / Technical Quality", summary:"Repeatable reproduction, verification and cross-team communication.", ids:["qa","docs","release","tier2","api","sql"] },
] as const;
const compactRoles:Record<string,string>={support:"Tier 2",it:"IT / Infra",application:"Application",qa:"QA"};
const areas = ["All","Support","Infrastructure","Quality"] as const;
type Evidence = typeof evidence[number];
type RoleId = typeof roles[number]["id"];

function buildBrief(role: typeof roles[number], items: readonly Evidence[]) {
  return ["Shalev Osher | " + role.title, role.summary, "", ...items.map(item=> item.title + ": " + item.detail + " (" + item.tools + ") — Source: https://osher.cc/" + item.link), "", "Portfolio: https://osher.cc/", "Public contact: shalev@osher.cc"].join("\n");
}
function bookmarkQuery(){
 const tokens=new URLSearchParams(window.location.search).get("evidence")?.split(",")??[];
 const allowed=new Set<string>(evidence.map(item=>item.id));
 return [...new Set(tokens.filter(token=>allowed.has(token)))];
}
function saveText(text:string,filename:string,mime="text/plain;charset=utf-8") {
  const url=URL.createObjectURL(new Blob([text],{type:mime}));
  const a=document.createElement("a"); a.href=url; a.download=filename; document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function RecruiterExplorer() {
  const [roleId,setRoleId]=useState<RoleId>(()=>{const id=new URLSearchParams(window.location.search).get("role");return roles.some(role=>role.id===id)?id as RoleId:"support";});
  const [order,setOrder]=useState("original");
  const [linkStatus,setLinkStatus]=useState("");
  const [area,setArea]=useState<typeof areas[number]>("All");
  const [query,setQuery]=useState("");
  const [roleOnly,setRoleOnly]=useState(false);
  const [bookmarks,setBookmarks]=useState<string[]>(bookmarkQuery);
  const [savedOnly,setSavedOnly]=useState(false);
  const [copyStatus,setCopyStatus]=useState("");
  const role=roles.find(item=>item.id===roleId)!;
  useEffect(()=>{
    let frame=0;let nextFrame=0;
    function reveal(){
      const hash=window.location.hash.slice(1);
      if(!evidence.some(item=>"evidence-"+item.id===hash))return;
      setArea("All");setQuery("");setRoleOnly(false);setSavedOnly(false);
      cancelAnimationFrame(frame);cancelAnimationFrame(nextFrame);
      frame=requestAnimationFrame(()=>{nextFrame=requestAnimationFrame(()=>{const target=document.getElementById(hash);if(target){target.setAttribute("tabindex","-1");target.focus?.({preventScroll:true});target.scrollIntoView?.({block:"start",behavior:"auto"});}});});
    }
    function repeatLink(event:MouseEvent){
      const link=event.target instanceof Element?event.target.closest("a[href^='#evidence-']"):null;
      if(link?.getAttribute("href")===window.location.hash)reveal();
    }
    window.addEventListener("hashchange",reveal);document.addEventListener("click",repeatLink);
    reveal();return()=>{window.removeEventListener("hashchange",reveal);document.removeEventListener("click",repeatLink);cancelAnimationFrame(frame);cancelAnimationFrame(nextFrame);};
  },[]);
  const recommended=evidence.filter(item=>(role.ids as readonly string[]).includes(item.id));
  const visible=useMemo(()=>{const matching=evidence.filter(item=>{
    const roleMatches=(role.ids as readonly string[]).includes(item.id);
    const text=(item.title+" "+item.detail+" "+item.tools+" "+item.area).toLowerCase();
    return (area==="All"||item.area===area)&&(!roleOnly||roleMatches)&&(!savedOnly||bookmarks.includes(item.id))&&query.toLowerCase().trim().split(/\s+/).every(word=>text.includes(word));
  });
    if(order==="relevant")matching.sort((a,b)=>Number((role.ids as readonly string[]).includes(b.id))-Number((role.ids as readonly string[]).includes(a.id)));
    if(order==="title")matching.sort((a,b)=>a.title.localeCompare(b.title,"en"));
    return matching;
  },[role,area,query,roleOnly,savedOnly,bookmarks,order]);
  const selectedEvidence=bookmarks.flatMap(id=>evidence.filter(item=>item.id===id));
  const brief=buildBrief(role,bookmarks.length?selectedEvidence:recommended);
  function downloadHTML(){
    const escaped=brief.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Shalev Osher — recruiter brief</title><style>body{font:16px/1.6 system-ui;color:#111;background:#fff;max-width:820px;margin:2rem auto;padding:1rem}h1{font-size:1.6rem}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}@media print{body{margin:0;max-width:none;padding:0}}</style></head><body><main><h1>Recruiter brief</h1><pre>'+escaped+'</pre></main></body></html>';
    saveText(html,"shalev-osher-"+role.id+"-brief.html","text/html;charset=utf-8");
    setCopyStatus("Printable HTML brief downloaded.");
  }
  async function copy() { try { await navigator.clipboard.writeText(brief); setCopyStatus("Brief copied."); } catch { setCopyStatus("Copy unavailable. Download the text brief instead."); } }
  async function copyRoleLink(){
    const url="https://osher.cc/?role="+encodeURIComponent(roleId)+"#role-fit";
    try{await navigator.clipboard.writeText(url);setLinkStatus("Role link copied.");}
    catch{setLinkStatus("Share this link: "+url);}
  }
  async function copySelectionLink(){
    const url="https://osher.cc/?role="+encodeURIComponent(roleId)+"&evidence="+encodeURIComponent(bookmarks.join(","))+"#recruiter-brief";
    try{await navigator.clipboard.writeText(url);setCopyStatus("Selection link copied.");}
    catch{setCopyStatus("Share this selection: "+url);}
  }
  function saveVisible(){setBookmarks(previous=>[...new Set([...previous,...visible.map(item=>item.id)])]);setCopyStatus("");}
  function removeVisible(){setBookmarks(previous=>previous.filter(id=>!visible.some(item=>item.id===id)));setCopyStatus("");}
  function toggle(id:string) { setBookmarks(previous=>previous.includes(id)?previous.filter(item=>item!==id):[...previous,id]); setCopyStatus(""); }
  return <section id="role-fit" className="so-explorer" aria-labelledby="role-fit-title">
    <div className="so-wrap">
      <header className="so-explorer-heading"><p className="so-label">Recruiter workspace</p><h2 id="role-fit-title">Find the relevant evidence.</h2><p>Select the role you are hiring for, explore verified résumé evidence, and assemble a concise brief. This is not an automated candidate rating.</p></header>
      <div className="so-role-options" role="group" aria-label="Target role">{roles.map(item=><button type="button" key={item.id} aria-label={item.title} title={item.title} aria-pressed={roleId===item.id} onClick={()=>{setRoleId(item.id);setCopyStatus("");setLinkStatus("");}}><span className="so-action-label-full" aria-hidden="true">{item.title}</span><span className="so-action-label-compact" aria-hidden="true">{compactRoles[item.id]}</span><ArrowRight size={16} aria-hidden="true"/></button>)}</div>
      <div className="so-role-summary"><div><h3>{role.title}</h3><p>{role.summary}</p></div><div className="so-role-links"><a className="so-text-link" href="#experience">Full experience <ArrowRight size={16} aria-hidden="true"/></a><button type="button" className="so-secondary" onClick={copyRoleLink}>Copy role link</button></div></div>{linkStatus&&<p role="status" className="so-role-link-status">{linkStatus}</p>}
      <details className="so-disclosure so-evidence-disclosure"><summary>Filter and organize evidence</summary><div className="so-evidence-tools">
        <label>Search evidence<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Example: Linux, Jira, SQL"/></label>
        <label><Filter size={16} aria-hidden="true"/> Area<select value={area} onChange={event=>setArea(event.target.value as typeof area)}>{areas.map(item=><option key={item}>{item}</option>)}</select></label>
        <label>Evidence order<select value={order} onChange={event=>setOrder(event.target.value)}><option value="original">Default</option><option value="relevant">Relevant first</option><option value="title">Alphabetical</option></select></label><label className="so-check"><input type="checkbox" checked={roleOnly} onChange={event=>setRoleOnly(event.target.checked)}/> Relevant to role only</label>
        <label className="so-check"><input type="checkbox" checked={savedOnly} onChange={event=>setSavedOnly(event.target.checked)}/> Saved only ({bookmarks.length})</label>
        <button type="button" onClick={()=>{setQuery("");setArea("All");setRoleOnly(false);setSavedOnly(false);setOrder("original");}}>Reset filters</button>
      </div>{visible.length>0&&<div className="so-evidence-bulk" role="group" aria-label="Visible evidence actions"><button type="button" className="so-secondary" disabled={visible.every(item=>bookmarks.includes(item.id))} onClick={saveVisible}>Save visible</button><button type="button" className="so-secondary" disabled={!visible.some(item=>bookmarks.includes(item.id))} onClick={removeVisible}>Remove visible</button></div>}</details>
      <p className="so-result-count" aria-live="polite">{visible.length} of {evidence.length} evidence items</p>
      {visible.length>0?<div className="so-evidence-grid">{visible.map(item=><article key={item.id} id={"evidence-"+item.id}><div className="so-evidence-top"><span>{item.area}</span><button type="button" aria-label={"Save "+item.title} aria-pressed={bookmarks.includes(item.id)} onClick={()=>toggle(item.id)}>{bookmarks.includes(item.id)?<Check size={18} aria-hidden="true"/>:<Bookmark size={18} aria-hidden="true"/>}</button></div><h3>{item.title}</h3><p>{item.detail}</p><small>{item.tools}</small>{(role.ids as readonly string[]).includes(item.id)&&<span className="so-evidence-match">Relevant to selected role</span>}<a href={item.link} aria-label={"Explore evidence: "+item.title}>Explore evidence <ArrowRight size={15} aria-hidden="true"/></a></article>)}</div>:<p className="so-empty">No evidence matches these filters. Reset the filters or try a different search.</p>}
      <aside className="so-recruiter-brief" id="recruiter-brief"><div><p className="so-label">Your briefing pack</p><h3>{bookmarks.length?"Selected evidence":"Suggested role evidence"}</h3><p>{bookmarks.length?bookmarks.length:recommended.length} evidence items. Save relevant cards to customize this brief. Nothing is transmitted or stored on the server.</p><p className="so-brief-source-note">The export includes a link to each supporting portfolio section.</p></div><details className="so-disclosure so-brief-disclosure"><summary>Brief download and sharing options</summary><div className="so-brief-actions"><button type="button" aria-label="Copy brief" onClick={copy}><ClipboardCopy size={16} aria-hidden="true"/><span className="so-action-label-full" aria-hidden="true">Copy brief</span><span className="so-action-label-compact" aria-hidden="true">Copy</span></button><button type="button" aria-label="Download text" onClick={()=>saveText(brief,"shalev-osher-"+role.id+"-brief.txt")}><Download size={16} aria-hidden="true"/><span className="so-action-label-full" aria-hidden="true">Download text</span><span className="so-action-label-compact" aria-hidden="true">Download</span></button><button type="button" onClick={()=>saveText(brief.split("\n").map((line,index)=>index===0?"# "+line:line).join("\n"),"shalev-osher-"+role.id+"-brief.md")}>Markdown</button><button type="button" aria-label="Download printable HTML brief" onClick={downloadHTML}>HTML brief</button><button type="button" aria-label="Print portfolio" onClick={()=>window.print()}><Printer size={16} aria-hidden="true"/><span className="so-action-label-full" aria-hidden="true">Print portfolio</span><span className="so-action-label-compact" aria-hidden="true">Print</span></button>{bookmarks.length>0&&<><button type="button" onClick={copySelectionLink}>Share selection</button><button type="button" onClick={()=>{setBookmarks([]);setSavedOnly(false);setCopyStatus("");}}>Clear saved</button></>}</div><p role="status">{copyStatus}</p></details><details><summary>Preview plain-text brief</summary><pre>{brief}</pre></details><pre className="so-brief-for-print" aria-hidden="true">{brief}</pre><a href="#contact">Discuss a role <ExternalLink size={15} aria-hidden="true"/></a></aside>
    </div>
  </section>;
}
