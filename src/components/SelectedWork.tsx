import { useEffect, useState } from "react";
import { ArrowUpRight, Check, GitBranch, PackageCheck, Server, Terminal, MessageSquare } from "lucide-react";
import consolePreview from "@/assets/deployment-console-preview";
import mazonPreview from "@/assets/mazonhaosher-project.jpg";
import "./selected-work.css";

const releaseSteps = [
  { icon: GitBranch, title: "GitHub Actions", detail: "Test and build" },
  { icon: PackageCheck, title: "Linux", detail: "Deploy validated main" },
  { icon: Server, title: "Nginx", detail: "Serve and verify" },
];

const projects = [
  {
    id: "portfolio",
    kind: "Personal portfolio · Infrastructure",
    title: "osher.cc",
    description: "osher.cc runs on Linux with Nginx behind Cloudflare Tunnel. My infrastructure also includes a separate Windows Server running IIS. GitHub Actions validates changes, and the Linux server automatically deploys the validated main branch. If the local health check fails, the server restores the previous release.",
    stack: ["React", "GitHub Actions", "Linux", "Nginx", "Cloudflare Tunnel"],
    website: "https://osher.cc/",
    repository: "https://github.com/shalev-os/oshercc",
  },
  {
    id: "mazon",
    kind: "Small business · Web catalogue",
    title: "Mazon HaOsher",
    description: "A Hebrew storefront for Almog’s handmade cookies, cakes, and desserts. Her photography anchors a browsable catalogue, with product details and a WhatsApp enquiry for each item.",
    stack: ["React", "TypeScript", "Hebrew RTL", "Linux", "Nginx"],
    website: "https://mazonhaosher.co.il/",
    repository: "https://github.com/shalev-os/mazonhaosher",
  },
];

const caseNotes:Record<string,{outcome:string;checks:string;boundary:string}>={
  portfolio:{outcome:"A repeatable release process for the public portfolio.",checks:"GitHub Actions validate the candidate; Linux serves and locally health-checks the release.",boundary:"The public site does not expose the private operations interface."},
  dashboard:{outcome:"A clearer operations view of releases and evidence.",checks:"The public demo includes repeatable sample scenarios for a release, rollback and integrity alert.",boundary:"Public demo data are synthetic; production dashboard access remains private."},
  terminal:{outcome:"Browser-based access to a terminal with reconnect and on-screen keyboard.",checks:"The public repository documents the terminal project and its user-facing controls.",boundary:"Live terminal and host credentials are not publicly accessible."},
  ai:{outcome:"A private browser chat interface with local and cloud model options.",checks:"The community source documents the application independently of private conversations.",boundary:"Production access, server configuration and conversation data remain private."}
};
function CaseNotes({id}:{id:string}){
 const note=caseNotes[id];
 if(!note)return null;
 return <details className="so-project-case"><summary>Case study notes</summary><dl><dt>Purpose</dt><dd>{note.outcome}</dd><dt>Evidence and verification</dt><dd>{note.checks}</dd><dt>Access boundary</dt><dd>{note.boundary}</dd></dl></details>;
}
const catalog = [
  {id:"portfolio",title:"osher.cc",group:"Web",keywords:"React GitHub Actions Linux Nginx Cloudflare infrastructure"},
  {id:"mazon",title:"Mazon HaOsher",group:"Web",keywords:"Hebrew RTL TypeScript storefront catalogue"},
  {id:"dashboard",title:"Deployment Console",group:"Infrastructure",keywords:"JavaScript Python systemd Cloudflare observability monitoring"},
  {id:"terminal",title:"Osher Terminal",group:"Infrastructure",keywords:"WebSocket tmux Bash Cloudflare keyboard reconnect"},
  {id:"ai",title:"Osher AI",group:"AI",keywords:"Ollama JavaScript Linux local cloud models"},
] as const;
export default function SelectedWork() {
  const [group,setGroup]=useState("All");
  const [search,setSearch]=useState("");
  const [access,setAccess]=useState("All");
  useEffect(()=>{
    let frame=0;let nextFrame=0;
    function reveal(){
      const id=window.location.hash.slice(1);
      if(!catalog.some(item=>"project-"+item.id===id))return;
      setGroup("All");setSearch("");setAccess("All");
      cancelAnimationFrame(frame);cancelAnimationFrame(nextFrame);
      frame=requestAnimationFrame(()=>{nextFrame=requestAnimationFrame(()=>{const target=document.getElementById(id);if(target){target.setAttribute("tabindex","-1");target.focus?.({preventScroll:true});target.scrollIntoView?.({block:"start",behavior:"auto"});}});});
    }
    function repeatLink(event:MouseEvent){
      const link=event.target instanceof Element?event.target.closest("a[href^='#project-']"):null;
      if(link?.getAttribute("href")===window.location.hash)reveal();
    }
    window.addEventListener("hashchange",reveal);document.addEventListener("click",repeatLink);reveal();
    return()=>{window.removeEventListener("hashchange",reveal);document.removeEventListener("click",repeatLink);cancelAnimationFrame(frame);cancelAnimationFrame(nextFrame);};
  },[]);
  const matching=catalog.filter(item=>(group==="All"||item.group===group)&&(access==="All"||(access==="Public experience"?["portfolio","mazon","dashboard"].includes(item.id):["terminal","ai"].includes(item.id)))&&search.toLowerCase().trim().split(/\s+/).every(word=>(item.title+" "+item.keywords).toLowerCase().includes(word)));
  const show=(id:string)=>matching.some(item=>item.id===id);
  return (
    <section id="projects" className="selected-work" aria-labelledby="selected-work-title">
      <header className="selected-work__intro">
        <p className="selected-work__label">Selected work</p>
        <h2 id="selected-work-title">From idea to live site.</h2>
        <p>Two live websites, a deployment dashboard, a browser terminal and a private AI chat project.</p>
      </header>

      <details className="so-disclosure so-project-disclosure"><summary>Filter projects</summary><div className="so-project-filters">
        <div role="group" aria-label="Filter projects">{["All","Web","Infrastructure","AI"].map(choice=><button key={choice} type="button" aria-pressed={group===choice} onClick={()=>setGroup(choice)}>{choice}</button>)}</div>
        <label>Find a project<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search technology or name"/></label>
        <label>Project access<select value={access} onChange={event=>setAccess(event.target.value)}><option>All</option><option>Public experience</option><option>Private runtime</option></select></label><p aria-live="polite">{matching.length} of {catalog.length} projects</p>
        {(group!=="All"||search||access!=="All")&&<button type="button" onClick={()=>{setGroup("All");setSearch("");setAccess("All");}}>Clear project filters</button>}
      </div></details>
      {matching.length===0&&<p className="so-empty">No projects match. Try another name or technology.</p>}
      <div className="selected-work__grid">
        {projects.filter(project=>show(project.id)).map((project) => (
          <article className="selected-work__project" key={project.id} id={"project-"+project.id}>
            {project.id === "portfolio" ? (
              <div className="selected-work__visual selected-work__pipeline">
                <p className="selected-work__diagram-heading"><span aria-hidden="true" /> Release path</p>
                <ol className="selected-work__steps">
                  {releaseSteps.map(({ icon: Icon, title, detail }) => (
                    <li key={title}>
                      <Icon size={20} aria-hidden="true" />
                      <strong>{title}</strong>
                      <span>{detail}</span>
                    </li>
                  ))}
                </ol>
                <p className="selected-work__diagram-note"><Check size={15} aria-hidden="true" /> Backup before release · Local health check</p>
              </div>
            ) : (
              <div className="selected-work__visual selected-work__preview">
                <div className="selected-work__browser">
                  <div className="selected-work__browser-bar" aria-hidden="true"><span /> mazonhaosher.co.il</div>
                  <img src={mazonPreview} alt="Mazon HaOsher’s Hebrew storefront with Almog’s cookie photography and a cream and burgundy layout" loading="lazy" decoding="async" width={1904} height={897} />
                </div>
              </div>
            )}
            <p className="selected-work__label selected-work__kind">{project.kind}</p>
            <h3>{project.title}</h3>
            <p className="selected-work__description">{project.description}</p><CaseNotes id={project.id}/>
            <ul className="selected-work__stack" aria-label={`${project.title} technologies`}>
              {project.stack.map((technology) => <li key={technology}>{technology}</li>)}
            </ul>
            <div className="selected-work__links">
              <a href={project.website} target="_blank" rel="noopener noreferrer" aria-label={`Visit ${project.title} (opens in a new tab)`}>Live site <ArrowUpRight size={16} aria-hidden="true" /></a>
              <a href={project.repository} target="_blank" rel="noopener noreferrer" aria-label={`View ${project.title} source on GitHub (opens in a new tab)`}>GitHub <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </article>
        ))}
        {show("dashboard")&&<article id="project-dashboard" className="selected-work__project selected-work__feature">
          <a className="selected-work__visual selected-work__console-preview" href="/deployment-console/" aria-label="Open the interactive Deployment Console demo">
            <img src={consolePreview} alt="Deployment Console demo with site health metrics and scenario controls" loading="lazy" decoding="async" width={1200} height={675} />
          </a>
          <div className="selected-work__feature-copy">
            <p className="selected-work__label selected-work__kind">Infrastructure · Observability</p>
            <h3>Deployment Console</h3>
            <p className="selected-work__description">A private dashboard for Linux deployments, with release and host health, a 24-hour activity view, searchable event logs with a built-in JSON inspector, and file integrity checks. The interactive demo lets you follow a release, see a rollback, and inspect an integrity alert using sample data.</p>
            <CaseNotes id="dashboard"/><ul className="selected-work__stack" aria-label="Deployment Console technologies">
              {["JavaScript", "Python", "systemd", "Cloudflare Access"].map((technology) => <li key={technology}>{technology}</li>)}
            </ul>
            <div className="selected-work__links">
              <a href="/deployment-console/">Interactive demo</a>
              <a href="https://github.com/shalev-os/oshercc/tree/main/deployment-console" target="_blank" rel="noopener noreferrer">GitHub source <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </div>
        </article>}
        {show("terminal")&&<article id="project-terminal" className="selected-work__project selected-work__feature">
          <div className="selected-work__visual selected-work__terminal-preview" aria-hidden="true">
            <div className="selected-work__terminal-window">
              <div className="selected-work__terminal-bar">
                <span /><span /><span />
                <Terminal size={16} />
              </div>
              <div className="selected-work__terminal-body">
                <div><b>❯</b> echo "Welcome to Osher"</div>
                <div>Welcome to Osher</div>
                <div><b>❯</b> <span className="selected-work__terminal-cursor" /></div>
              </div>
            </div>
          </div>
          <div className="selected-work__feature-copy">
            <p className="selected-work__label selected-work__kind">Infrastructure · Web terminal</p>
            <h3>Osher Terminal</h3>
            <p className="selected-work__description">A browser terminal with a full on-screen keyboard, scrollback search, and reconnect support. The public GitHub repository documents the project; the live terminal is private.</p>
            <CaseNotes id="terminal"/><ul className="selected-work__stack" aria-label="Osher Terminal technologies">
              {["WebSocket", "tmux", "Bash", "Cloudflare Access"].map((technology) => <li key={technology}>{technology}</li>)}
            </ul>
            <div className="selected-work__links">
              <a href="https://github.com/shalev-os/osher-terminal" target="_blank" rel="noopener noreferrer" aria-label="View Osher Terminal source on GitHub (opens in a new tab)">GitHub source <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </div>
        </article>}
        {show("ai")&&<article id="project-ai" className="selected-work__project selected-work__feature">
          <div className="selected-work__visual selected-work__pipeline selected-work__ai-preview" aria-hidden="true">
            <MessageSquare size={28} />
            <strong>Osher AI · model selection</strong>
            <div><span>Local model</span><span>Cloud model</span></div>
            <p>Illustration · no live chat data</p>
          </div>
          <div className="selected-work__feature-copy">
            <p className="selected-work__label selected-work__kind">Infrastructure · AI application</p>
            <h3>Osher AI</h3>
            <p className="selected-work__description">A browser chat application with local and cloud model options. The community repository is separate from the private service; the live deployment and conversation data are not public.</p>
            <CaseNotes id="ai"/><ul className="selected-work__stack" aria-label="Osher AI technologies">{["Ollama", "JavaScript", "Linux"].map(technology => <li key={technology}>{technology}</li>)}</ul>
            <div className="selected-work__links"><a href="https://github.com/shalev-os/osher-ai-community" target="_blank" rel="noopener noreferrer" aria-label="View Osher AI community source on GitHub (opens in a new tab)">GitHub community source <ArrowUpRight size={16} aria-hidden="true" /></a></div>
          </div>
        </article>}
      </div>
    </section>
  );
}
