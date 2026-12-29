import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {readFileSync} from "node:fs";
import WorkSamples,{workSamples} from "@/components/WorkSamples";
import RecruiterExplorer from "@/components/RecruiterExplorer";
import PortfolioErrorBoundary from "@/components/PortfolioErrorBoundary";
import Index from "@/pages/Index";
import {LanguageProvider} from "@/contexts/LanguageContext";

afterEach(()=>{cleanup();window.history.replaceState(null,"","/");vi.restoreAllMocks();vi.unstubAllGlobals()});

describe("synthetic work samples",()=>{
 it("offers eight individually documented fictional handoffs without real customer data",()=>{
   render(<WorkSamples/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   expect(screen.getByText("8 of 8 sample artifacts")).toBeInTheDocument();
   for(const sample of workSamples){
     fireEvent.click(screen.getByRole("button",{name:sample.title}));
     expect(screen.getByRole("heading",{name:sample.title})).toBeInTheDocument();
     expect(screen.getByText(sample.scope)).toBeInTheDocument();
     expect(screen.getByText(sample.unknown)).toBeInTheDocument();
     expect(screen.getByText(sample.validation)).toBeInTheDocument();
     expect(screen.getByRole("link",{name:"Explore related portfolio evidence"})).toHaveAttribute("href",sample.source);
     expect(screen.getByText(/Synthetic sample ·/)).toBeInTheDocument();
   }
 });
 it("filters by topic and area together with a clear empty state",()=>{
   render(<WorkSamples/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.change(screen.getByRole("combobox",{name:"Work sample area"}),{target:{value:"Application support"}});
   expect(screen.getByText("2 of 8 sample artifacts")).toBeInTheDocument();
   fireEvent.change(screen.getByRole("searchbox",{name:"Find a work sample"}),{target:{value:"SQL"}});
   expect(screen.getByText("1 of 8 sample artifacts")).toBeInTheDocument();
   expect(screen.getByRole("heading",{name:"SQL and log investigation note"})).toBeInTheDocument();
   fireEvent.change(screen.getByRole("searchbox",{name:"Find a work sample"}),{target:{value:"inexistent"}});
   expect(screen.getByText(/No matching sample artifacts/)).toBeInTheDocument();
   fireEvent.click(screen.getByRole("button",{name:"Reset sample filters"}));
   expect(screen.getByText("8 of 8 sample artifacts")).toBeInTheDocument();
 });
 it("honors a validated sample share link and rejects arbitrary ids",()=>{
   window.history.replaceState(null,"","/?sample=integration-handoff#work-samples");
   const view=render(<WorkSamples/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   expect(screen.getByRole("button",{name:"API integration handoff"})).toHaveAttribute("aria-pressed","true");
   view.unmount();window.history.replaceState(null,"","/?sample=other");
   render(<WorkSamples/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   expect(screen.getByRole("button",{name:"Tier 2 escalation ticket"})).toHaveAttribute("aria-pressed","true");
 });
 it("copies sample content and canonical share URL; denied clipboard permits selection",async()=>{
   const writeText=vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error("unavailable"));
   Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
   render(<WorkSamples/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.click(screen.getByRole("button",{name:"Copy sample"}));
   expect(await screen.findByText("Sample copied.")).toBeInTheDocument();
   expect(writeText).toHaveBeenNthCalledWith(1,expect.stringContaining("SYNTHETIC WORK SAMPLE"));
   fireEvent.click(screen.getByRole("button",{name:"Share link"}));
   expect(await screen.findByText("Sample link copied.")).toBeInTheDocument();
   expect(writeText).toHaveBeenNthCalledWith(2,"https://osher.cc/?sample=voice-escalation#work-samples");
   fireEvent.click(screen.getByRole("button",{name:"Copy sample"}));
   expect(await screen.findByText("Copy unavailable. Select the text below.")).toBeInTheDocument();
   expect(screen.getByRole("textbox",{name:"Copyable sample or link"})).toHaveAttribute("readonly");
 });
 it("does not attribute stale clipboard completion to a different selected artifact",async()=>{
   let resolve!:()=>void; const writeText=vi.fn(()=>new Promise<void>(done=>{resolve=done;}));
   Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
   render(<WorkSamples/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.click(screen.getByRole("button",{name:"Copy sample"}));
   fireEvent.click(screen.getByRole("button",{name:"Defensive security alert triage"}));
   resolve(); await Promise.resolve();
   expect(screen.queryByText("Sample copied.")).not.toBeInTheDocument();
 });
 it("generates a local JSON artifact and text file with explicit synthetic marker",async()=>{
   const blobs:Blob[]=[];
   vi.stubGlobal("URL",Object.assign(URL,{createObjectURL:vi.fn((blob:Blob)=>{blobs.push(blob);return "blob:fixture";}),revokeObjectURL:vi.fn()}));
   const click=vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
   render(<WorkSamples/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.click(screen.getByRole("button",{name:"Text"}));
   fireEvent.click(screen.getByRole("button",{name:"JSON"}));
   expect(click).toHaveBeenCalledTimes(2);
   expect(blobs[0].type).toContain("text/plain");
   const json=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsText(blobs[1]);});
   expect(JSON.parse(json)).toMatchObject({schemaVersion:1,synthetic:true,sourceUrl:"https://osher.cc/#lab",sample:{id:"voice-escalation"}});
 });
});
describe("portable recruiter selection",()=>{
 it("restores deduplicated known evidence ids in requested order and does not include arbitrary query content",()=>{
   window.history.replaceState(null,"","/?role=qa&evidence=sql,qa,sql,unknown#recruiter-brief");
   render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   expect(screen.getByRole("button",{name:"Save Data investigation"})).toHaveAttribute("aria-pressed","true");
   const preview=document.querySelector(".so-recruiter-brief details pre")!.textContent!;
   expect(preview.indexOf("Data investigation")).toBeLessThan(preview.indexOf("Quality assurance"));
   expect(preview).not.toContain("unknown");
   expect(screen.getByText(/2 evidence items. Save relevant/)).toBeInTheDocument();
 });
 it("adds and removes only visible evidence, preserving previously selected cards",()=>{
   render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.click(screen.getByRole("button",{name:"Save Tier 2 support"}));
   fireEvent.change(screen.getByRole("searchbox",{name:"Search evidence"}),{target:{value:"Linux foundations"}});
   fireEvent.click(screen.getByRole("button",{name:"Save visible"}));
   expect(screen.getByRole("button",{name:"Save visible"})).toBeDisabled();
   fireEvent.click(screen.getByRole("button",{name:"Remove visible"}));
   fireEvent.click(screen.getByRole("button",{name:"Reset filters"}));
   expect(screen.getByRole("button",{name:"Save Tier 2 support"})).toHaveAttribute("aria-pressed","true");
   expect(screen.getByRole("button",{name:"Save Linux foundations"})).toHaveAttribute("aria-pressed","false");
 });
 it("shares only static evidence and role identifiers and prints the actual selected brief",async()=>{
   const writeText=vi.fn().mockResolvedValue(undefined);Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
   render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.click(screen.getByRole("button",{name:"Save Windows Server"}));
   fireEvent.click(screen.getByRole("button",{name:"Share selection"}));
   expect(await screen.findByText("Selection link copied.")).toBeInTheDocument();
   expect(writeText).toHaveBeenCalledWith("https://osher.cc/?role=support&evidence=windows#recruiter-brief");
   expect(document.querySelector(".so-brief-for-print")).toHaveTextContent("Windows Server");
   expect(document.querySelector(".so-brief-for-print")).not.toHaveTextContent("Cloud telephony:");
 });
});
describe("resilient and private public portfolio",()=>{
 it("retains direct contact and resume routes when a component throws",()=>{
   vi.spyOn(console,"error").mockImplementation(()=>{});
   function Crash():never{throw Error("synthetic fixture");}
   render(<PortfolioErrorBoundary><Crash/></PortfolioErrorBoundary>);
   expect(screen.getByRole("heading",{name:"The interactive page could not load."})).toBeInTheDocument();
   expect(screen.getByRole("link",{name:"English résumé"})).toHaveAttribute("href","/cv/shalev-osher.pdf");
   expect(screen.getByRole("button",{name:"Reload portfolio"})).toBeInTheDocument();
 });
 it("serves truthful professional metadata and a static fallback without remote font imports",()=>{
   const html=readFileSync("index.html","utf8");
   const ld=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/g)].map(match=>JSON.parse(match[1]));
   expect(ld.find(item=>item["@type"]==="Person").jobTitle).toBe("Technical Support Specialist (Tier 2)");
   expect(ld.some(item=>item["@type"]==="ProfessionalService")).toBe(false);
   expect(html).not.toContain("DevOps Engineer & Full Stack Developer");
   expect(html).not.toContain("facebook.com");
   expect(html.match(/name="theme-color"/g)).toHaveLength(1);
   expect(html).toContain('If the interactive site does not load');
   expect(html).toContain('/cv/shalev-osher-he.docx');
   expect(readFileSync("src/index.css","utf8")).not.toContain("fonts.googleapis.com");
 });
 it("copies the existing public phone without exposing account or private details",async()=>{
   const writeText=vi.fn().mockResolvedValue(undefined);Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
   render(<LanguageProvider><Index/></LanguageProvider>);
   const contact=within(document.getElementById("contact")!);
   fireEvent.click(contact.getByRole("button",{name:"Copy phone"}));
   expect(await contact.findByText("Phone number copied.")).toBeInTheDocument();
   expect(writeText).toHaveBeenCalledWith("+972507223763");
 });
});
