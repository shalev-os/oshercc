import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,within,waitFor} from "@testing-library/react";
import SkillDirectory from "@/components/SkillDirectory";
import RecruiterExplorer from "@/components/RecruiterExplorer";
import SelectedWork from "@/components/SelectedWork";
import PortfolioPreferences from "@/components/PortfolioPreferences";
import Education from "@/components/Education";
import WorkSamples from "@/components/WorkSamples";
import Index from "@/pages/Index";
import {LanguageProvider} from "@/contexts/LanguageContext";

afterEach(()=>{cleanup();window.history.replaceState(null,"","/");vi.restoreAllMocks();vi.unstubAllGlobals()});

describe("evidence-indexed skill directory",()=>{
 it("lists concise evidence with provenance rather than fabricated ratings",()=>{
   render(<SkillDirectory/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   expect(screen.getByText("15 of 15 documented skills")).toBeInTheDocument();
   expect(screen.getByRole("link",{name:"View evidence: Linux"})).toHaveAttribute("href","#evidence-linux");
   expect(screen.getByRole("link",{name:"View evidence: GitHub Actions / release validation"})).toHaveAttribute("href","#project-portfolio");
   expect(screen.getByText(/no subjective skill scores/)).toBeInTheDocument();
 });
 it("combines category, provenance and keyword filters; reset restores results",()=>{
   render(<SkillDirectory/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.change(screen.getByRole("combobox",{name:"Skill area"}),{target:{value:"Infrastructure"}});
   fireEvent.change(screen.getByRole("combobox",{name:"Evidence type"}),{target:{value:"Credential"}});
   expect(screen.getByText("2 of 15 documented skills")).toBeInTheDocument();
   fireEvent.change(screen.getByRole("searchbox",{name:"Find a technical skill"}),{target:{value:"Windows Server"}});
   expect(screen.getByText("1 of 15 documented skills")).toBeInTheDocument();
   fireEvent.change(screen.getByRole("searchbox",{name:"Find a technical skill"}),{target:{value:"inexistent"}});
   expect(screen.getByText(/No skill evidence matches/)).toBeInTheDocument();
   fireEvent.click(screen.getByRole("button",{name:"Reset skill filters"}));
   expect(screen.getByText("15 of 15 documented skills")).toBeInTheDocument();
 });
 it("sorts by name and evidence type",()=>{
   render(<SkillDirectory/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.change(screen.getByRole("combobox",{name:"Skill order"}),{target:{value:"title"}});
   expect(document.querySelector(".so-skill-list h3")).toHaveTextContent("API integrations");
   fireEvent.change(screen.getByRole("combobox",{name:"Skill order"}),{target:{value:"source"}});
   expect(document.querySelector(".so-skill-list .so-skill-source")).toHaveTextContent("Career history");
 });
 it("opens known skill links and falls back on invalid identifiers",()=>{
   window.history.replaceState(null,"","/?skill=windows#skill-directory");
   const view=render(<SkillDirectory/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   expect(screen.getByText("1 of 15 documented skills")).toBeInTheDocument();
   expect(screen.getByRole("heading",{name:"Windows Server"})).toBeInTheDocument();
   view.unmount();window.history.replaceState(null,"","/?skill=linux");const second=render(<SkillDirectory/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});expect(screen.getByText("1 of 15 documented skills")).toBeInTheDocument();second.unmount();window.history.replaceState(null,"","/?skill=unknown");render(<SkillDirectory/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   expect(screen.getByText("15 of 15 documented skills")).toBeInTheDocument();
 });
 it("copies only visible public skill evidence and offers selectable text on clipboard denial",async()=>{
   const writeText=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error("unavailable"));
   Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
   render(<SkillDirectory/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.change(screen.getByRole("searchbox",{name:"Find a technical skill"}),{target:{value:"Linux Essentials"}});
   fireEvent.click(screen.getByRole("button",{name:"Copy visible skills"}));
   expect(await screen.findByText("Skills summary copied.")).toBeInTheDocument();
   expect(writeText).toHaveBeenCalledWith(expect.stringContaining("https://osher.cc/#evidence-linux"));
   fireEvent.click(screen.getByRole("button",{name:"Copy skill link"}));
   expect(await screen.findByText(/Copy unavailable/)).toBeInTheDocument();
   expect(screen.getByRole("textbox",{name:"Copyable skills or link"})).toHaveValue("https://osher.cc/?skill=linux#skill-directory");
 });
 it("downloads CSV of the visible evidence, not arbitrary query text",async()=>{
   const blobs:Blob[]=[];
   const oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL;
   Object.defineProperty(URL,"createObjectURL",{configurable:true,value:vi.fn((blob:Blob)=>{blobs.push(blob);return "blob:fixture";})});
   Object.defineProperty(URL,"revokeObjectURL",{configurable:true,value:vi.fn()});
   vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
   render(<SkillDirectory/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});fireEvent.change(screen.getByRole("searchbox",{name:"Find a technical skill"}),{target:{value:"Windows Server"}});
   fireEvent.click(screen.getByRole("button",{name:"CSV"}));
   const text=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsText(blobs[0]);});
   expect(text).toContain('"Windows Server","Infrastructure","Credential"');
   expect(text).not.toContain('"VoIP / Asterisk"');
   await new Promise(resolve=>setTimeout(resolve,1100));
   Object.defineProperty(URL,"createObjectURL",{configurable:true,value:oldCreate});
   Object.defineProperty(URL,"revokeObjectURL",{configurable:true,value:oldRevoke});
 });
});
describe("deep links and portable artifacts",()=>{
 it("reveals a specific evidence item even when prior filters would hide it",async()=>{
   render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.change(screen.getByRole("searchbox",{name:"Search evidence"}),{target:{value:"Linux"}});
   expect(screen.queryByRole("heading",{name:"Windows Server"})).not.toBeInTheDocument();
   window.history.replaceState(null,"","/#evidence-windows");
   fireEvent(window,new HashChangeEvent("hashchange"));
   expect(await screen.findByRole("heading",{name:"Windows Server"})).toBeInTheDocument();
   expect(screen.getByRole("searchbox",{name:"Search evidence"})).toHaveValue("");
 });
 it("reveals a project's anchor after an incompatible category filter",async()=>{
   render(<SelectedWork/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.click(screen.getByRole("button",{name:"AI"}));
   expect(screen.queryByRole("heading",{name:"osher.cc"})).not.toBeInTheDocument();
   window.history.replaceState(null,"","/#project-portfolio");
   fireEvent(window,new HashChangeEvent("hashchange"));
   expect(await screen.findByRole("heading",{name:"osher.cc"})).toBeInTheDocument();
 });
 it("responds to allowlisted direct sample navigation and clears incompatible local filters",()=>{
   render(<WorkSamples/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});fireEvent.change(screen.getByRole("combobox",{name:"Work sample area"}),{target:{value:"Cyber defense"}});
   fireEvent(window,new CustomEvent("portfolio:show-sample",{detail:"sql-investigation"}));
   expect(screen.getByRole("heading",{name:"SQL and log investigation note"})).toBeInTheDocument();
   fireEvent(window,new CustomEvent("portfolio:show-sample",{detail:"unknown"}));
   expect(screen.getByRole("heading",{name:"SQL and log investigation note"})).toBeInTheDocument();
 });
 it("downloads script-free printable HTML for current selected evidence",async()=>{
   const blobs:Blob[]=[];
   Object.defineProperty(URL,"createObjectURL",{configurable:true,value:vi.fn((blob:Blob)=>{blobs.push(blob);return "blob:fixture";})});
   Object.defineProperty(URL,"revokeObjectURL",{configurable:true,value:vi.fn()});
   vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
   render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
   fireEvent.click(screen.getByRole("button",{name:"Save Windows Server"}));
   fireEvent.click(screen.getByRole("button",{name:"Download printable HTML brief"}));
   const text=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsText(blobs[0]);});
   expect(text).toContain("<!doctype html>");
   expect(text).toContain("Windows Server");
   expect(text).not.toContain("Cloud telephony:");
   expect(text).not.toContain("<script");
 });
});
describe("remaining interaction and accessibility repairs",()=>{
 it("reflects reading preferences changed by another tab",()=>{
   localStorage.removeItem("osher.portfolio.reading.v1");
   render(<PortfolioPreferences/>);
   localStorage.setItem("osher.portfolio.reading.v1",JSON.stringify({large:true,contrast:true,motion:true}));
   fireEvent(window,new StorageEvent("storage",{key:"osher.portfolio.reading.v1"}));
   expect(screen.getByRole("checkbox",{name:"Larger body text"})).toBeChecked();
   expect(document.documentElement.dataset.portfolioContrast).toBe("high");
   fireEvent.click(screen.getByRole("button",{name:"Reset reading controls"}));
   expect(document.documentElement.dataset.portfolioContrast).toBe("standard");
 });
 it("keeps the credential document accessible if the thumbnail fails",()=>{
   render(<Education/>);
   const button=screen.getByRole("button",{name:"View certificate: Linux Essentials"});
   fireEvent.error(button.querySelector("img")!);
   expect(within(button).getByText(/Preview unavailable/)).toBeInTheDocument();
   fireEvent.click(button);
   expect(screen.getByRole("dialog")).toBeInTheDocument();
 });
 it("copies email draft subject or body independently without opening an email app",async()=>{
   const writeText=vi.fn().mockResolvedValue(undefined);Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
   render(<LanguageProvider><Index/></LanguageProvider>);
   const contact=within(document.getElementById("contact")!);
   fireEvent.change(contact.getByRole("textbox",{name:"Your name"}),{target:{value:"QA"}});
   fireEvent.change(contact.getByRole("textbox",{name:"Your email"}),{target:{value:"qa@example.invalid"}});
   fireEvent.change(contact.getByRole("textbox",{name:"What’s on your mind?"}),{target:{value:"Synthetic enquiry"}});
   fireEvent.click(contact.getByRole("button",{name:"Preview draft"}));
   fireEvent.click(contact.getByRole("button",{name:"Copy subject"}));expect(await contact.findByText("Subject copied.")).toBeInTheDocument();
   fireEvent.click(contact.getByRole("button",{name:"Copy message"}));expect(await contact.findByText("Message copied.")).toBeInTheDocument();
   expect(writeText).toHaveBeenNthCalledWith(1,"Recruitment enquiry from QA");
   expect(writeText).toHaveBeenNthCalledWith(2,expect.stringContaining("Synthetic enquiry"));
 });
 it("focuses the selected content section when a navigation link closes the menu",async()=>{
   render(<LanguageProvider><Index/></LanguageProvider>);
   const nav=within(document.getElementById("so-navigation")!);
   fireEvent.click(nav.getByRole("link",{name:"Experience"}));
   await waitFor(()=>expect(document.getElementById("experience")).toHaveFocus());
 });
});
