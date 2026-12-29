import {cleanup,fireEvent,render,screen,within,waitFor} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import Education from "@/components/Education";
import Experience from "@/components/Experience";
import RecruiterExplorer from "@/components/RecruiterExplorer";
import Resume from "@/components/Resume";
import SelectedWork from "@/components/SelectedWork";
import TroubleshootingLab from "@/components/TroubleshootingLab";
import CommandPalette from "@/components/CommandPalette";
import {LanguageProvider} from "@/contexts/LanguageContext";
import Index from "@/pages/Index";
import NotFound from "@/pages/NotFound";
import {MemoryRouter} from "react-router-dom";

afterEach(()=>{cleanup();window.history.replaceState(null,"","/");vi.restoreAllMocks();vi.unstubAllGlobals()});

describe("career discovery",()=>{
  it("searches descriptions together with employer and resets empty results",()=>{
    render(<Experience/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.change(screen.getByRole("searchbox",{name:"Search career history"}),{target:{value:"aws kibana"}});
    expect(screen.getByText("1 roles")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox",{name:"Filter employer"}),{target:{value:"ILDC"}});
    expect(screen.getByText("No career entries match. Try another search or reset filters.")).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Expand visible"})).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Reset career filters"}));
    expect(screen.getByText("5 roles")).toBeInTheDocument();
  });
  it("preserves expansions when another employer is expanded, and supports chronological ordering",()=>{
    render(<Experience/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.change(screen.getByRole("combobox",{name:"Filter employer"}),{target:{value:"ILDC"}});
    fireEvent.click(screen.getByRole("button",{name:"Expand visible"}));
    expect(document.querySelector(".career-role")).toHaveAttribute("open");
    fireEvent.change(screen.getByRole("combobox",{name:"Filter employer"}),{target:{value:"All"}});
    expect(document.querySelectorAll(".career-role[open]")).toHaveLength(2);
    fireEvent.change(screen.getByRole("combobox",{name:"Career order"}),{target:{value:"oldest"}});
    expect(document.querySelector(".career-role summary")).toHaveTextContent("Military Service");
  });
  it("exposes the four existing résumé files without opening the preview",()=>{
    render(<Experience/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    expect(screen.getByRole("link",{name:"English Word"})).toHaveAttribute("href","/cv/shalev-osher.docx");
    expect(screen.getByRole("link",{name:"Hebrew Word"})).toHaveAttribute("href","/cv/shalev-osher-he.docx?v=rtl2");
  });
});
describe("credential discovery",()=>{
  it("combines issuer, search and external-verification filters",()=>{
    render(<Education/>);
    fireEvent.click(screen.getByRole("checkbox",{name:"External verification available"}));
    expect(screen.getByText("2 of 5 credentials")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox",{name:"Credential issuer"}),{target:{value:"Microsoft"}});
    expect(screen.getByText("1 of 5 credentials")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox",{name:"Search credentials"}),{target:{value:"Linux"}});
    expect(screen.getByText(/No matching credentials/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Reset credential filters"}));
    expect(screen.getByText("5 of 5 credentials")).toBeInTheDocument();
  });
  it("sorts credential dates independently of the browser date parser",()=>{
    render(<Education/>);
    fireEvent.change(screen.getByRole("combobox",{name:"Credential order"}),{target:{value:"recent"}});
    expect(document.querySelector(".career-certificate h3")).toHaveTextContent("Grade Transcript");
    fireEvent.change(screen.getByRole("combobox",{name:"Credential order"}),{target:{value:"earliest"}});
    expect(document.querySelector(".career-certificate h3")).toHaveTextContent("MCSA");
  });
  it("offers PDF when the selected credential preview fails",()=>{
    render(<Education/>);
    fireEvent.click(screen.getByRole("button",{name:"View certificate: Linux Essentials"}));
    fireEvent.error(screen.getByRole("img",{name:"Linux Essentials"}));
    expect(screen.getByRole("link",{name:"Open certificate PDF"})).toHaveAttribute("href","/certificates/linux-essentials.pdf");
  });
});
describe("recruiter deep links and exports",()=>{
  it("opens a validated role URL and rejects unknown roles",()=>{
    window.history.replaceState(null,"","/?role=it#role-fit");
    const view=render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    expect(screen.getByRole("button",{name:"IT / Infrastructure"})).toHaveAttribute("aria-pressed","true");
    view.unmount();
    window.history.replaceState(null,"","/?role=unknown");
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    expect(screen.getByRole("button",{name:"Technical Support / Tier 2"})).toHaveAttribute("aria-pressed","true");
  });
  it("copies canonical role URL and provides a plain-link fallback",async()=>{
    const writeText=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error("unavailable"));
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.click(screen.getByRole("button",{name:"Application Support"}));
    fireEvent.click(screen.getByRole("button",{name:"Copy role link"}));
    expect(await screen.findByText("Role link copied.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("https://osher.cc/?role=application#role-fit");
    fireEvent.click(screen.getByRole("button",{name:"QA / Technical Quality"}));
    fireEvent.click(screen.getByRole("button",{name:"Copy role link"}));
    expect(await screen.findByText("Share this link: https://osher.cc/?role=qa#role-fit")).toBeInTheDocument();
  });
  it("sorts by relevance or title and retains evidence source URL in the brief",()=>{
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.change(screen.getByRole("combobox",{name:"Evidence order"}),{target:{value:"title"}});
    expect(document.querySelector(".so-evidence-grid article h3")).toHaveTextContent("API integration");
    fireEvent.click(screen.getByRole("button",{name:"IT / Infrastructure"}));
    fireEvent.change(screen.getByRole("combobox",{name:"Evidence order"}),{target:{value:"relevant"}});
    expect(document.querySelector(".so-evidence-grid article h3")).toHaveTextContent("Cloud infrastructure");
    expect(document.querySelector(".so-recruiter-brief pre")).toHaveTextContent("Source: https://osher.cc/#projects");
  });
});
describe("preview safety and support lab",()=>{
  it("offers the actual PDF after a failed résumé preview, and resets on language change",()=>{
    render(<Resume/>);
    fireEvent.click(screen.getByRole("button",{name:"View résumé"}));
    fireEvent.error(screen.getByRole("img",{name:/English résumé preview/}));
    expect(screen.getByRole("link",{name:"Open PDF in a new tab"})).toHaveAttribute("href","/cv/shalev-osher.pdf");
    fireEvent.click(screen.getByRole("button",{name:"\u05e2\u05d1\u05e8\u05d9\u05ea"}));
    expect(screen.getByRole("img",{name:/\u05ea\u05e6\u05d5\u05d2\u05d4 \u05de\u05e7\u05d3\u05d9\u05de\u05d4/})).toBeInTheDocument();
    expect(screen.getByRole("link",{name:/\u05e4\u05ea\u05d9\u05d7\u05ea PDF/})).toHaveAttribute("href","/cv/shalev-osher-he.pdf");
  });
  it("adds DNS, TLS and storage incidents with review gates, completion and safe feedback",()=>{
    render(<TroubleshootingLab/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    expect(screen.getByRole("progressbar")).toHaveAttribute("max","6");
    for(const [index,action] of [[3,/Validate the approved record/],[4,/Validate the staged certificate/],[5,/Confirm retention requirements/]] as const){
      fireEvent.change(screen.getByRole("combobox",{name:"Choose an incident"}),{target:{value:String(index)}});
      fireEvent.click(screen.getByRole("button",{name:"Next evidence"}));
      fireEvent.click(screen.getByRole("button",{name:"Next evidence"}));
      fireEvent.click(screen.getByRole("radio",{name:action}));
      expect(screen.getByRole("status")).toHaveTextContent("Correct.");
    }
    expect(screen.getByRole("progressbar")).toHaveAttribute("value","3");
    expect(screen.getByRole("option",{name:/DNS resolution incident · Completed/})).toBeInTheDocument();
  });
  it("skips completed incidents when advancing and offers completion guidance",()=>{
    render(<TroubleshootingLab/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    const select=screen.getByRole("combobox",{name:"Choose an incident"});
    const answers=[/Validate the changed gateway/,/Confirm the approved replacement/,/Reproduce the query safely/,/Validate the approved record/,/Validate the staged certificate/,/Confirm retention requirements/];
    for(const index of [1,0]){
      fireEvent.change(select,{target:{value:String(index)}});
      fireEvent.click(screen.getByRole("button",{name:"Next evidence"}));
      fireEvent.click(screen.getByRole("button",{name:"Next evidence"}));
      fireEvent.click(screen.getByRole("radio",{name:answers[index]}));
    }
    fireEvent.click(screen.getByRole("button",{name:"Next scenario"}));
    expect(select).toHaveValue("2");
    for(const index of [2,3,4,5]){
      fireEvent.change(select,{target:{value:String(index)}});
      fireEvent.click(screen.getByRole("button",{name:"Next evidence"}));
      fireEvent.click(screen.getByRole("button",{name:"Next evidence"}));
      fireEvent.click(screen.getByRole("radio",{name:answers[index]}));
    }
    expect(screen.getByRole("progressbar")).toHaveAttribute("value","6");
    expect(screen.getByText(/All scenarios completed/)).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Next scenario"})).not.toBeInTheDocument();
  });
});
describe("contact and route safety",()=>{
  it("offers topic-specific contact suggestions and clears them with the form",()=>{
    render(<LanguageProvider><Index/></LanguageProvider>);
    const contact=within(document.getElementById("contact")!);
    fireEvent.click(contact.getByRole("button",{name:"Message suggestions"}));
    expect(contact.getByText(/Include the role, location/)).toBeInTheDocument();
    fireEvent.change(contact.getByRole("combobox",{name:"Enquiry topic"}),{target:{value:"Portfolio feedback"}});
    expect(contact.getByText(/Mention the page/)).toBeInTheDocument();
    fireEvent.click(contact.getByRole("button",{name:"Clear form"}));
    expect(contact.queryByText(/Include the role/)).not.toBeInTheDocument();
  });
  it("replaces the existing robots directive instead of leaving contradictory metadata",()=>{
    const meta=document.createElement("meta");meta.name="robots";meta.content="index, follow";document.head.append(meta);
    const view=render(<MemoryRouter initialEntries={["/unknown"]}><NotFound/></MemoryRouter>);
    expect(document.head.querySelectorAll("meta[name=robots]")).toHaveLength(1);
    expect(meta.content).toBe("noindex, follow");
    view.unmount();
    expect(meta.content).toBe("index, follow");meta.remove();
  });
});

describe("project proof and keyboard navigation",()=>{
  it("distinguishes public demo from private-runtime projects and keeps private URLs out",()=>{
    render(<SelectedWork/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.change(screen.getByRole("combobox",{name:"Project access"}),{target:{value:"Private runtime"}});
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.queryByRole("heading",{name:"Mazon HaOsher"})).not.toBeInTheDocument();
    const terminal=screen.getAllByRole("article")[0];
    fireEvent.click(within(terminal).getByText("Case study notes"));
    expect(within(terminal).getByText(/credentials are not publicly accessible/)).toBeVisible();
    expect(within(terminal).getAllByRole("link")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button",{name:"Clear project filters"}));
    expect(screen.getAllByRole("article")).toHaveLength(5);
  });
  it("does not intercept Ctrl+K while editing a separate input, and restores focus after search closes",async()=>{
    vi.stubGlobal("ResizeObserver",class {observe(){} unobserve(){} disconnect(){}});
    const scroll=vi.fn();Object.defineProperty(HTMLElement.prototype,"scrollIntoView",{configurable:true,value:scroll});
    render(<LanguageProvider><button onClick={()=>window.dispatchEvent(new Event("open-command-palette"))}>Search opener</button><input aria-label="Draft editor"/><CommandPalette/></LanguageProvider>);
    const editor=screen.getByRole("textbox",{name:"Draft editor"});
    editor.focus();
    fireEvent.keyDown(editor,{key:"k",ctrlKey:true});
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const opener=screen.getByRole("button",{name:"Search opener"});opener.focus();fireEvent.click(opener);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Close"}));
    await waitFor(()=>expect(opener).toHaveFocus());
  });
});
