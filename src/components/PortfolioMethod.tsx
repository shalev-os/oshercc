import { useState } from "react";
import { ArrowRight, ClipboardCheck, GitBranch, Search, ShieldCheck } from "lucide-react";
const steps=[
  {title:"Understand the impact",icon:Search,description:"Scope affected users and systems. Separate symptoms from assumptions and record what works.",deliverable:"A concise incident description with expected and actual behavior."},
  {title:"Collect useful evidence",icon:ClipboardCheck,description:"Use relevant logs, timestamps, query results and safe reproduction steps. Avoid secrets and unnecessary personal data.",deliverable:"A clear ticket containing reproducible evidence and known limitations."},
  {title:"Coordinate the fix",icon:GitBranch,description:"Choose a targeted change and coordinate it with the owning technical team. Preserve an explicit rollback path.",deliverable:"A tested, reviewable change or escalation with ownership."},
  {title:"Verify and document",icon:ShieldCheck,description:"Check the original symptom, watch for side effects, and document the outcome. Avoid calling an issue resolved without proof.",deliverable:"Verification evidence and a reusable troubleshooting note."},
] as const;
const compactSteps=["Understand","Collect","Coordinate","Verify"];
const questions=[
  ["What roles are relevant?","Technical support, application support, IT and infrastructure roles are the focus of this portfolio. The role explorer links the evidence associated with each track."],
  ["Is the experience evidence based on actual work?","Career history and credentials reflect the published résumé. Lab incidents are explicitly fictional examples that demonstrate a troubleshooting approach, not customer records."],
  ["Can recruiters download a résumé?","English and Hebrew PDF and Word copies are available in Résumé downloads under Career history, and in the résumé preview dialog."],
  ["Can I see project source?","The selected public repositories and sample deployment-console demo are linked in Selected Work. Private production services are not exposed."],
  ["How should I contact Shalev?","The contact section provides email, phone, LinkedIn access from the footer and a private-local draft composer. Review and send using your email app."],
  ["Does the site collect form submissions?","The contact form opens your own email app. The recruiter evidence selection, work sample filters and troubleshooting exercise state are kept only in the active page."],
] as const;
export default function PortfolioMethod(){
 const [active,setActive]=useState(0);
 const step=steps[active]; const Icon=step.icon;
 return <>
 <section id="method" className="so-method" aria-labelledby="method-title"><div className="so-wrap"><p className="so-label">Working process</p><h2 id="method-title">From signal to resolution.</h2><p>Four practical steps for technical investigation and accountable support. Select a step to see its expected output.</p><div className="so-method-grid"><ol>{steps.map((item,index)=><li key={item.title}><button type="button" aria-label={String(index+1).padStart(2,"0")+" · "+item.title} aria-current={active===index?"step":undefined} onClick={()=>setActive(index)}><span className="so-action-label-full" aria-hidden="true">{String(index+1).padStart(2,"0")} · {item.title}</span><span className="so-action-label-compact" aria-hidden="true">{String(index+1).padStart(2,"0")} · {compactSteps[index]}</span><ArrowRight size={16} aria-hidden="true"/></button></li>)}</ol><article aria-live="polite"><Icon size={32} aria-hidden="true"/><h3>{step.title}</h3><p>{step.description}</p><p className="so-method-output"><strong>Expected output</strong><br/>{step.deliverable}</p><div className="so-method-links"><a href="#lab" className="so-text-link">Try it in the incident lab <ArrowRight size={16} aria-hidden="true"/></a><a href="#work-samples" className="so-text-link">View sample handoffs <ArrowRight size={16} aria-hidden="true"/></a></div></article></div></div></section>
 <section id="faq" className="so-faq" aria-labelledby="faq-title"><div className="so-wrap"><p className="so-label">Useful answers</p><h2 id="faq-title">Recruiter questions.</h2><div className="so-faq-grid">{questions.map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div></div></section>
 </>;
}
