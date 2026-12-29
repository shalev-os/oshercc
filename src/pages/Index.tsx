import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, ChevronDown, Github, Linkedin, X, Search, Copy } from "lucide-react";
import SiteMenuIcon from "@/components/SiteMenuIcon";
import portrait from "@/assets/profile-photo.jpeg";
import SelectedWork from "@/components/SelectedWork";
import TroubleshootingLab from "@/components/TroubleshootingLab";
import RecruiterExplorer from "@/components/RecruiterExplorer";
import PortfolioMethod from "@/components/PortfolioMethod";
import WorkSamples from "@/components/WorkSamples";
import SkillDirectory from "@/components/SkillDirectory";
import PortfolioPreferences from "@/components/PortfolioPreferences";
import Experience from "@/components/Experience";
import Education from "@/components/Education";
import CommandPalette from "@/components/CommandPalette";
import Resume from "@/components/Resume";
import "./portfolio.css";
import "./portfolio-dark.css";
import { siteTheme } from "../../deployment-console/theme-preference.js";

const nav = [["experience", "Experience"], ["projects", "Work"], ["role-fit","Role fit"], ["education", "Credentials"], ["contact", "Contact"]];
const capabilities = [
  ["01", "Investigate", "Follow the evidence through logs, tickets and API responses.", "Kibana · SQL · APIs"],
  ["02", "Support", "Work across the layers that keep voice and cloud services running.", "VoIP · Asterisk · AWS"],
  ["03", "Build", "Turn recurring problems into clearer workflows and repeatable releases.", "Windows Server · Linux · CI/CD"],
];

function ContactPanel() {
  const [prepared, setPrepared] = useState(false);
  const [messageLength, setMessageLength] = useState(0);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [phoneStatus,setPhoneStatus]=useState("");
  const [topic, setTopic]=useState("Recruitment enquiry");
  const [preview, setPreview]=useState<{subject:string,body:string}|null>(null);
  const [previewStatus,setPreviewStatus]=useState("");
  const [showContactTemplate,setShowContactTemplate]=useState(false);
  const topics=["Recruitment enquiry","Technical project","Portfolio feedback","Other enquiry"];
  function prepare(form:HTMLFormElement) {
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    const invalid = !name ? "name" : !message ? "message" : !email ? "email" : null;
    if (invalid) {
      const field = form.elements.namedItem(invalid) as HTMLInputElement;
      field.setCustomValidity("Please enter a value, not just spaces.");
      field.reportValidity();
      field.focus();
      return null;
    }
    if (!form.reportValidity()) return null;
    // Prevent malformed mail headers and tolerate UTF-16 pasted from other apps.
    const safeName=name.replace(/[\r\n\u0000-\u001f\u007f]+/g," ").trim();
    if(!safeName){const field=form.elements.namedItem("name") as HTMLInputElement;field.setCustomValidity("Please enter a valid name.");field.reportValidity();return null;}
    return {subject:topic+" from "+safeName,body:message+"\n\nFrom: "+safeName+" <"+email+">"};
  }
  async function copyPreview() {
    if(!preview)return;
    try { await navigator.clipboard.writeText("Subject: "+preview.subject+"\n\n"+preview.body);setPreviewStatus("Draft copied."); }
    catch {setPreviewStatus("Copy unavailable. Select and copy the preview text.");}
  }
  async function copyEmail() {
    try {
      await navigator.clipboard.writeText("shalev@osher.cc");
      setCopied(true); setCopyFailed(false);
    } catch { setCopied(false); setCopyFailed(true); }
  }
  async function copyPhone(){
    try{await navigator.clipboard.writeText("+972507223763");setPhoneStatus("Phone number copied.");}
    catch{setPhoneStatus("Copy unavailable. Select the displayed phone number.");}
  }
  function saveContact(){
    const card=["BEGIN:VCARD","VERSION:3.0","FN:Shalev Osher","N:Osher;Shalev;;;","EMAIL;TYPE=INTERNET:shalev@osher.cc","TEL;TYPE=CELL:+972507223763","URL:https://osher.cc/","END:VCARD"].join("\r\n")+"\r\n";
    const url=URL.createObjectURL(new Blob([card],{type:"text/vcard;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="shalev-osher.vcf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setPhoneStatus("Public contact card downloaded.");
  }
  function draft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result=prepare(event.currentTarget);
    if(!result)return;
    const encode=(value:string)=>encodeURIComponent(Array.from(value,character=>character.length===1&&/[\ud800-\udfff]/.test(character)?"\ufffd":character).join(""));
    const subject=encode(result.subject);
    const body=encode(result.body);
    setPreview(result);setPreviewStatus("");
    setPrepared(true);
    window.location.href = `mailto:shalev@osher.cc?subject=${subject}&body=${body}`;
  }
  return <section id="contact" className="so-contact">
    <div className="so-wrap so-contact-grid">
      <div><p className="so-label">Get in touch</p><h2>Let’s talk<br />systems.</h2><p>Have a role or project in technical support, infrastructure or DevOps? I’d like to hear what you’re working on.</p>
        <a className="so-email" href="mailto:shalev@osher.cc">shalev@osher.cc <ArrowUpRight size={21} /></a>
        <button type="button" className="so-copy" onClick={copyEmail}><Copy size={16} aria-hidden="true" /> {copied ? "Copied" : "Copy email"}</button>
        <span role="status" className="so-copy-note">{copied ? "Email copied to clipboard." : copyFailed ? "Copy unavailable; select the email address above." : ""}</span>
        <p className="so-phone"><a href="tel:+972507223763">+972-50-722-3763</a></p><div className="so-public-contact-actions"><button type="button" className="so-copy" onClick={copyPhone}><Copy size={16} aria-hidden="true"/> Copy phone</button><button type="button" className="so-copy" onClick={saveContact}>Save contact</button></div><span className="so-copy-note" role="status">{phoneStatus}</span>
      </div>
      <form className="so-form" onSubmit={draft} onInput={event => {
        setPrepared(false);setPreview(null);setPreviewStatus("");
        const field = event.target as HTMLInputElement;
        field.setCustomValidity?.("");
      }}>
        <label>Enquiry topic<select name="topic" value={topic} onChange={event=>{setTopic(event.target.value);setPreview(null);setPrepared(false);}}>{topics.map(item=><option key={item}>{item}</option>)}</select></label>
        <label>Your name<input name="name" autoComplete="name" required maxLength={100} /></label>
        <label>Your email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
        <button type="button" className="so-secondary" aria-expanded={showContactTemplate} onClick={()=>setShowContactTemplate(value=>!value)}>Message suggestions</button>
        {showContactTemplate&&<div className="so-contact-suggestions"><p>{topic==="Recruitment enquiry"?"Include the role, location or remote setup, working hours and best way to reach you.":topic==="Technical project"?"Describe the project, desired result, technologies and timing.":topic==="Portfolio feedback"?"Mention the page, what happened, and your browser or device.":"Share what you need and how I can reply."}</p></div>}
        <label>What’s on your mind?<textarea name="message" required maxLength={2000} rows={4} aria-describedby="message-count" onChange={event => setMessageLength(event.target.value.length)} /></label>
        <p id="message-count">{messageLength}/2000 characters</p>
        <div className="so-contact-actions"><button type="button" aria-label="Preview draft" className="so-secondary" onClick={event=>{const form=event.currentTarget.form!; const result=prepare(form);setPreview(result);setPreviewStatus("");}}><span className="so-action-label-full" aria-hidden="true">Preview draft</span><span className="so-action-label-compact" aria-hidden="true">Preview</span></button>
        <button className="so-button" type="submit" aria-label="Open email draft"><span className="so-action-label-full" aria-hidden="true">Open email draft</span><span className="so-action-label-compact" aria-hidden="true">Email draft</span><ArrowUpRight size={16} aria-hidden="true"/></button>
        <button type="button" aria-label="Clear form" className="so-secondary" onClick={event=>{event.currentTarget.form?.reset();event.currentTarget.form?.querySelectorAll("input,textarea").forEach(field=>(field as HTMLInputElement).setCustomValidity(""));setMessageLength(0);setShowContactTemplate(false);setTopic("Recruitment enquiry");setPreview(null);setPreviewStatus("");setPrepared(false);}}><span className="so-action-label-full" aria-hidden="true">Clear form</span><span className="so-action-label-compact" aria-hidden="true">Clear</span></button></div>
        {preview&&<div className="so-draft-preview"><h3>Draft preview · not sent</h3><p>Subject: {preview.subject}</p><pre>{preview.body}</pre><div className="so-contact-actions"><button type="button" className="so-secondary" onClick={copyPreview}>Copy draft</button><button type="button" className="so-secondary" onClick={async()=>{try{await navigator.clipboard.writeText(preview.subject);setPreviewStatus("Subject copied.");}catch{setPreviewStatus("Copy unavailable. Select the subject above.");}}}>Copy subject</button><button type="button" className="so-secondary" onClick={async()=>{try{await navigator.clipboard.writeText(preview.body);setPreviewStatus("Message copied.");}catch{setPreviewStatus("Copy unavailable. Select the message above.");}}}>Copy message</button><button type="button" className="so-secondary" onClick={()=>{const url=URL.createObjectURL(new Blob(["Subject: "+preview.subject+"\n\n"+preview.body],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="osher-contact-draft.txt";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setPreviewStatus("Draft downloaded locally.");}}>Download draft</button></div><p role="status">{previewStatus}</p></div>}
        <p className="so-contact-privacy">Your details stay on this page until you open your email app. No form submission or analytics.</p>
        <p role="status">{prepared ? "Finish sending in your email app. This site has not sent or saved your message." : "Opens your email app so you can review and send the draft."}</p>
      </form>
    </div>
  </section>;
}

export default function Index() {
  const [menu, setMenu] = useState(false);
  const [active,setActive]=useState("");
  const [scrolled,setScrolled]=useState(false);
  useEffect(()=>{
    function readScroll(){
      setScrolled(window.scrollY>500);
      const sections=nav.map(([id])=>document.getElementById(id)).filter(Boolean) as HTMLElement[];
      const current=sections.filter(section=>section.getBoundingClientRect().top<=140).at(-1);
      setActive(current?.id??"");
    }
    function clickOutside(event:PointerEvent){if(!(event.target instanceof Node))return; if(!document.querySelector(".so-header")?.contains(event.target)){setMenu(false);const appearance=document.querySelector<HTMLDetailsElement>(".so-appearance[open]");if(appearance)appearance.open=false;}}
    let frame=0;function scroll(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;readScroll();});}
    window.addEventListener("scroll",scroll,{passive:true});window.addEventListener("resize",scroll);document.addEventListener("pointerdown",clickOutside);readScroll();
    return()=>{window.removeEventListener("scroll",scroll);window.removeEventListener("resize",scroll);document.removeEventListener("pointerdown",clickOutside);if(frame)cancelAnimationFrame(frame);};
  },[]);
  useEffect(()=>{
    // Direct hash links can arrive before React has mounted the target section.
    const hash=window.location.hash.slice(1);
    if(!hash)return;
    let target:string;
    try{target=decodeURIComponent(hash);}catch{return;}
    const frame=requestAnimationFrame(()=>{const section=document.getElementById(target);section?.scrollIntoView?.({block:"start",behavior:"auto"});});
    return()=>cancelAnimationFrame(frame);
  },[]);
  const theme = siteTheme(window);
  const themeChoice = useSyncExternalStore(theme.subscribe, theme.get, () => "system" as const);
  return <div className="so-site" onKeyDown={event => { if (event.key !== "Escape") return;
    const appearance = document.querySelector<HTMLDetailsElement>(".so-appearance[open]");
    if (appearance && (appearance.contains(event.target as Node) || !menu)) {
      appearance.open = false;
      appearance.querySelector("summary")?.focus();
    } else if (menu) {
      if (appearance) appearance.open = false;
      setMenu(false);
      document.getElementById("so-menu-toggle")?.focus();
    } }}>
    <a className="so-skip" href="#main-content">Skip to content</a>
    <header className="so-header"><div className="so-wrap so-header-inner">
      <a className="so-brand" href="#hero" aria-label="Shalev Osher, home"><span>SO<span className="so-brand-dot">.</span></span><span>OSHER.CC</span></a>
      <nav id="so-navigation" className={menu ? "so-nav is-open" : "so-nav"} aria-label="Main navigation">
        {nav.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={active===id?"location":undefined} onClick={() => {setMenu(false);requestAnimationFrame(()=>{const target=document.getElementById(id);if(target){target.setAttribute("tabindex","-1");target.focus({preventScroll:true});}});}}>{label}</a>)}
        <details className="so-appearance">
          <summary>Appearance <ChevronDown size={14} aria-hidden="true" /></summary>
          <div className="so-appearance-panel">
            <label htmlFor="so-theme-picker">Color theme</label>
            <select id="so-theme-picker" className="so-theme-picker" value={themeChoice} onChange={event => theme.set(event.target.value)}>
              <option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option>
            </select>
            <PortfolioPreferences />
          </div>
        </details>
      </nav>
      <button id="so-menu-toggle" type="button" className="so-menu-toggle" aria-label={menu ? "Close navigation" : "Open navigation"} aria-expanded={menu} aria-controls="so-navigation" onClick={() => setMenu(previous=>!previous)}>{menu ? <X /> : <SiteMenuIcon />}</button>
      <button className="so-search-button" type="button" aria-label="Search" title="Search actions (Ctrl or Command + K)" onClick={() => { setMenu(false);const appearance=document.querySelector<HTMLDetailsElement>(".so-appearance[open]");if(appearance)appearance.open=false;window.dispatchEvent(new Event("open-command-palette")); }}><Search size={18} aria-hidden="true" /><span>Search</span></button>
      <a className="so-header-github" href="https://github.com/shalev-os" aria-label="Shalev on GitHub"><Github size={18} /> <ArrowUpRight size={13} /></a>
    </div></header>
    <main id="main-content" tabIndex={-1}>
      <section className="so-hero so-wrap" id="hero" aria-labelledby="so-title">
        <div className="so-hero-copy">
          <p className="so-label"><span className="so-dot" /> Shalev Osher · Technical support · IT · Infrastructure</p>
          <h1 id="so-title"><span>I make complex</span>{" "}<span>systems easier</span>{" "}<em>to support.</em></h1>
          <p className="so-intro">From a failed call to a production release, I trace what happened, make it understandable, and help get things working again.</p>
          <div className="so-actions so-hero-actions" aria-label="Portfolio actions"><a className="so-button" href="#contact">Get in touch <ArrowUpRight size={17} aria-hidden="true" /></a><Resume /><a className="so-secondary" href="#projects">Explore my work <ArrowDown size={17} aria-hidden="true" /></a></div>
          <p className="so-recruiter-facts">5 years at Voicenter · Tier 2 technical support · MCSA &amp; Linux Essentials</p>
        </div>
        <figure className="so-portrait">
          <div className="so-portrait-top"><span>OSHER / FIELD NOTES</span><span>01</span></div>
          <img src={portrait} width={864} height={864} alt="Shalev Osher" {...{fetchpriority:"high"}} />
          <figcaption><span><strong>Shalev Osher</strong><small>Technical support · Systems · Cloud</small></span><ArrowUpRight size={21} aria-hidden="true" /></figcaption>
        </figure>
        <div className="so-hero-rail"><span>01 / THE PORTFOLIO</span><span>QA → TIER 2 → INFRASTRUCTURE</span><a href="#projects">Scroll to explore <ArrowDown size={14} /></a></div>
      </section>
      <Experience />
      <SelectedWork />
      <section id="about" className="so-about"><div className="so-wrap so-about-grid">
        <div><p className="so-label">Behind the work</p><h2>Follow the evidence.<br /><em>Make it useful.</em></h2></div>
        <div><p>I started in QA, learning to reproduce issues and describe them clearly. In VoIP support, that habit became a way to investigate incidents across servers, networks and cloud services.</p><p>What I enjoy most is turning a difficult investigation into something the next person can use: a clearer ticket, a troubleshooting guide, or a tool that makes the next incident easier to handle.</p><a className="so-text-link" href="#experience">See my career path <ArrowRight size={16} /></a></div>
      </div>
      <div id="skills" className="so-wrap so-capabilities">{capabilities.map(([number, title, description, tools]) => <article key={number}><span>{number}</span><h3>{title}</h3><p>{description}</p><small>{tools}</small></article>)}</div></section>
      <RecruiterExplorer />
      <Education />
      <PortfolioMethod />
      <WorkSamples />
      <TroubleshootingLab />
      <SkillDirectory />
      <ContactPanel />
    </main>
    <footer className="so-footer"><div className="so-wrap"><a className="so-brand" href="#hero" aria-label="Shalev Osher, return to top">SO.</a><span>Shalev Osher · osher.cc</span><div><a href="#lab">Incident lab</a><a href="#method">Working process</a><a href="#work-samples">Work samples</a><a href="#skill-directory">Skill evidence</a><a href="#faq">FAQ</a><a href="https://github.com/shalev-os"><Github size={17} /> GitHub</a><a href="https://linkedin.com/in/shalev-osher/"><Linkedin size={17} /> LinkedIn</a></div>{scrolled&&<a className="so-back-top" href="#hero" aria-label="Back to top">↑ Top</a>}</div></footer>
    <CommandPalette />
  </div>;
}
