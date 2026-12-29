import { useState } from "react";
import { Download, Plus } from "lucide-react";
import "./career.css";

const experiencesData = [
    {
      company: "Voicenter", role: "Technical Support Specialist Tier 2", period: "2023 - 2026",
      description: [
        "Collaborated with Development and DevOps teams using Jira to resolve issues and improve workflows",
        "Supported VIP and standard clients across the company's products",
        "Worked with API integrations, Kibana, networking, and Amazon Web Services (AWS)",
        "Tested features and servers at the request of Development and DevOps teams",
        "Co-developed a troubleshooting tool with the Development team",
        "Diagnosed and resolved live issues across servers using PRTG",
      ],
    },
    {
      company: "Voicenter", role: "Technical Support Specialist - Strategic Customers", period: "2021 - 2023",
      description: [
        "Provided technical support for telephone systems on the cloud",
        "Wrote guides and presentations, conducted apprenticeships, and administered exercises",
        "Managed the accounts of the largest clients on-site",
        "Worked with ASTERISK, SQL, alongside IT, engineering, and development departments",
      ],
    },
    {
      company: "Voicenter", role: "Technical Support Engineer Tier 1", period: "2021",
      description: [
        "Conducted analysis of current VoIP networks and computer systems",
        "Resolved VoIP network complications through troubleshooting",
        "Evaluated and enhanced network security measures and protocols",
        "Offered initial technical support to clients via calls, emails, or tickets",
      ],
    },
    {
      company: "ILDC", role: "Quality Assurance Tester", period: "2018 - 2021",
      description: [
        "Executed QA tests within Sagemcom LAB for Altice (HOT) company's products",
        "Performed daily quality assurance testing of set-top boxes to ensure adherence to standards",
      ],
    },
    {
      company: "IDF", role: "Military Service", period: "2015 - 2018",
      description: [
        "Performed vehicle treatments and utilized test equipment to ensure optimal functionality",
        "Removed and installed vehicle assemblies in accordance with established procedures",
      ],
    },
];

export default function Experience() {
  const [company,setCompany]=useState("All");
  const [query,setQuery]=useState("");
  const [order,setOrder]=useState("newest");
  const [expanded,setExpanded]=useState<string[]>(["Technical Support Specialist Tier 2"]);
  const filtered=experiencesData.filter(item=>(company==="All"||item.company===company)&&query.toLowerCase().trim().split(/\s+/).every(word=>[item.company,item.role,item.period,...item.description].join(" ").toLowerCase().includes(word)));
  if(order==="oldest")filtered.reverse();
  function toggle(role:string){setExpanded(previous=>previous.includes(role)?previous.filter(item=>item!==role):[...previous,role]);}
  return (
    <section id="experience" className="career-section" aria-labelledby="experience-heading">
      <div className="career-inner career-split">
        <header className="career-heading">
          <p className="career-eyebrow">Career history</p>
          <h2 id="experience-heading">Where I’ve worked.</h2>
          <p>From hands-on quality assurance to cloud telephony and production support at Voicenter (2021–2026).</p>
          <aside className="career-resume-downloads" aria-labelledby="career-resume-title">
            <h3 id="career-resume-title">Résumé downloads</h3>
            <p>Choose your preferred language and file format.</p>
            <div><a href="/cv/shalev-osher.pdf" download><Download size={15} aria-hidden="true" /> English PDF</a><a href="/cv/shalev-osher-he.pdf" download><Download size={15} aria-hidden="true" /> Hebrew PDF</a><a href="/cv/shalev-osher.docx" download><Download size={15} aria-hidden="true" /> English Word</a><a href="/cv/shalev-osher-he.docx?v=rtl2" download><Download size={15} aria-hidden="true" /> Hebrew Word</a></div>
          </aside>
        </header>
        <div className="career-experience-browser"><details className="so-disclosure so-career-disclosure"><summary>Filter career history</summary><div className="career-experience-controls"><label>Filter employer<select value={company} onChange={event=>setCompany(event.target.value)}>{["All",...new Set(experiencesData.map(item=>item.company))].map(item=><option key={item}>{item}</option>)}</select></label><label>Search career history<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="AWS, QA, VoIP..." /></label><label>Career order<select value={order} onChange={event=>setOrder(event.target.value)}><option value="newest">Most recent first</option><option value="oldest">Earliest first</option></select></label><div className="career-experience-actions" role="group" aria-label="Career expansion"><button type="button" aria-label="Expand visible" disabled={!filtered.length} onClick={()=>setExpanded(previous=>[...new Set([...previous,...filtered.map(item=>item.role)])])}><span className="so-action-label-full" aria-hidden="true">Expand visible</span><span className="so-action-label-compact" aria-hidden="true">Expand</span></button><button type="button" aria-label="Collapse all" onClick={()=>setExpanded([])}><span className="so-action-label-full" aria-hidden="true">Collapse all</span><span className="so-action-label-compact" aria-hidden="true">Collapse</span></button></div><p aria-live="polite">{filtered.length} roles</p>{(company!=="All"||query||order!=="newest")&&<button type="button" onClick={()=>{setCompany("All");setQuery("");setOrder("newest");}}>Reset career filters</button>}</div></details>{!filtered.length&&<p className="so-empty">No career entries match. Try another search or reset filters.</p>}<ol className="career-timeline">
          {filtered.map(({ company, role, period, description }) => (
            <li key={role}>
              <details className="career-role" open={expanded.includes(role)}>
                <summary onClick={event=>{event.preventDefault();toggle(role);}}>
                  <span className="career-role-period">{period.replace(" - ", " – ")}</span>
                  <span>
                    <span className="career-company">{company}</span>
                    <span className="career-role-title">{role}</span>
                  </span>
                  <Plus size={20} aria-hidden="true" />
                </summary>
                <ul>
                  {description.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </details>
            </li>
          ))}
        </ol></div>
      </div>
    </section>
  );
}
