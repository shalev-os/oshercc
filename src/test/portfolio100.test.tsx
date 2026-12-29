import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RecruiterExplorer from "@/components/RecruiterExplorer";
import SelectedWork from "@/components/SelectedWork";
import TroubleshootingLab from "@/components/TroubleshootingLab";
import PortfolioMethod from "@/components/PortfolioMethod";
import Experience from "@/components/Experience";
import Index from "@/pages/Index";
import NotFound from "@/pages/NotFound";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { MemoryRouter } from "react-router-dom";

describe("recruiter evidence workspace",()=>{
  it("presents four roles and twelve factual evidence cards",()=>{
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    expect(within(screen.getByRole("group",{name:"Target role"})).getAllByRole("button")).toHaveLength(4);
    expect(screen.getAllByRole("article")).toHaveLength(12);
    expect(screen.getByText("12 of 12 evidence items")).toBeInTheDocument();
    expect(screen.getByText(/not an automated candidate rating/)).toBeInTheDocument();
  });
  it("switches role and filters relevant evidence",()=>{
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.click(screen.getByRole("button",{name:"IT / Infrastructure"}));
    expect(screen.getByRole("button",{name:"IT / Infrastructure"})).toHaveAttribute("aria-pressed","true");
    fireEvent.click(screen.getByRole("checkbox",{name:"Relevant to role only"}));
    expect(screen.getAllByRole("article")).toHaveLength(6);
    expect(screen.getByRole("heading",{name:"Windows Server"})).toBeInTheDocument();
    expect(screen.queryByRole("heading",{name:"Data investigation"})).not.toBeInTheDocument();
  });
  it("combines area and token search, then clears filters",()=>{
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.change(screen.getByRole("combobox",{name:"Area"}),{target:{value:"Support"}});
    fireEvent.change(screen.getByRole("searchbox",{name:"Search evidence"}),{target:{value:"SQL Kibana"}});
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("heading",{name:"Data investigation"})).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox",{name:"Search evidence"}),{target:{value:"absent"}});
    expect(screen.getByText(/No evidence matches/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Reset filters"}));
    expect(screen.getAllByRole("article")).toHaveLength(12);
  });
  it("saves evidence, filters saved cards, and clears the brief",()=>{
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.click(screen.getByRole("button",{name:"Save Tier 2 support"}));
    expect(screen.getByRole("button",{name:"Save Tier 2 support"})).toHaveAttribute("aria-pressed","true");
    fireEvent.click(screen.getByRole("checkbox",{name:"Saved only (1)"}));
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByText("Selected evidence")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Clear saved"}));
    expect(screen.getAllByRole("article")).toHaveLength(12);
    expect(screen.getByText("Suggested role evidence")).toBeInTheDocument();
  });
  it("copies the chosen brief without calling a remote service",async()=>{
    const writeText=vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.click(screen.getByRole("button",{name:"Save Quality assurance"}));
    fireEvent.click(screen.getByRole("button",{name:"Copy brief"}));
    expect(await screen.findByText("Brief copied.")).toBeInTheDocument();
    expect(writeText.mock.calls[0][0]).toContain("Quality assurance");
    expect(writeText.mock.calls[0][0]).not.toContain("Cloud telephony");
  });
  it("offers download fallback after clipboard failure",async()=>{
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:vi.fn().mockRejectedValue(new Error("blocked"))}});
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.click(screen.getByRole("button",{name:"Copy brief"}));
    expect(await screen.findByText(/Download the text brief instead/)).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Download text"})).toBeInTheDocument();
  });
  it("uses browser print on explicit selection",()=>{
    const print=vi.spyOn(window,"print").mockImplementation(()=>{});
    render(<RecruiterExplorer/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.click(screen.getByRole("button",{name:"Print portfolio"}));
    expect(print).toHaveBeenCalledOnce();print.mockRestore();
  });
});
describe("project and career discovery",()=>{
  it("filters the public project catalog to AI and retains only its community source",()=>{
    render(<SelectedWork/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});fireEvent.click(screen.getByRole("button",{name:"AI"}));
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("heading",{name:"Osher AI"})).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href","https://github.com/shalev-os/osher-ai-community");
    fireEvent.click(screen.getByRole("button",{name:"Clear project filters"}));
    expect(screen.getAllByRole("article")).toHaveLength(5);
  });
  it("finds terminal by technology and shows empty state",()=>{
    render(<SelectedWork/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});fireEvent.change(screen.getByRole("searchbox",{name:"Find a project"}),{target:{value:"tmux Bash"}});
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("heading",{name:"Osher Terminal"})).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox",{name:"Find a project"}),{target:{value:"nonexistent"}});
    expect(screen.getByText(/No projects match/)).toBeInTheDocument();
  });
  it("filters employer and controls all visible career details",()=>{
    render(<Experience/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});fireEvent.change(screen.getByRole("combobox",{name:"Filter employer"}),{target:{value:"Voicenter"}});
    expect(screen.getByText("3 roles")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Expand visible"}));
    expect(document.querySelectorAll(".career-role[open]")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button",{name:"Collapse all"}));
    expect(document.querySelectorAll(".career-role[open]")).toHaveLength(0);
  });
});
describe("guided learning and recovery",()=>{
  it("requires reviewing every evidence step and counts progress once",()=>{
    render(<TroubleshootingLab/>);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
    fireEvent.click(screen.getByRole("button",{name:/3\. Configuration/}));
    expect(screen.getAllByRole("radio")[0]).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Previous evidence"}));
    fireEvent.click(screen.getByRole("button",{name:"Next evidence"}));
    expect(screen.getAllByRole("radio")[0]).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Show hint"}));
    expect(screen.getByText(/targeted, reversible action/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio",{name:/Validate the changed gateway/}));
    expect(screen.getByRole("progressbar",{name:"Scenarios completed"})).toHaveAttribute("value","1");
    fireEvent.click(screen.getByRole("button",{name:"Next scenario"}));
    expect(screen.getByText(/An integration stopped/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Clear all lab progress"}));
    expect(screen.getByRole("progressbar")).toHaveAttribute("value","0");
  });
  it("shows expected output for each investigation stage",()=>{
    render(<PortfolioMethod/>);
    fireEvent.click(screen.getByRole("button",{name:/Coordinate the fix/}));
    expect(screen.getByText(/A tested, reviewable change/)).toBeInTheDocument();
    expect(screen.getByRole("button",{name:/Coordinate the fix/})).toHaveAttribute("aria-current","step");
  });
  it("opens a useful FAQ without exposing private data",()=>{
    render(<PortfolioMethod/>);
    fireEvent.click(screen.getByText("Does the site collect form submissions?"));
    expect(screen.getByText(/kept only in the active page/)).toBeVisible();
  });
  it("recovers an unknown route via direct section links and noindex",()=>{
    render(<MemoryRouter initialEntries={["/unknown"]}><NotFound/></MemoryRouter>);
    expect(screen.getByText("/unknown")).toBeInTheDocument();
    expect(screen.getByRole("link",{name:"Recruiter evidence"})).toHaveAttribute("href","/#role-fit");
    expect(document.head.querySelector("meta[name=robots][content='noindex, follow']")).not.toBeNull();
  });
});
describe("private contact draft workflow",()=>{
  it("previews subject and message without sending, then clears input",()=>{
    render(<LanguageProvider><Index/></LanguageProvider>);
    fireEvent.change(screen.getByRole("combobox",{name:"Enquiry topic"}),{target:{value:"Technical project"}});
    fireEvent.change(screen.getByRole("textbox",{name:"Your name"}),{target:{value:"Tester"}});
    fireEvent.change(screen.getByRole("textbox",{name:"Your email"}),{target:{value:"test@example.com"}});
    fireEvent.change(screen.getByRole("textbox",{name:"What’s on your mind?"}),{target:{value:"Demo project"}});
    fireEvent.click(screen.getByRole("button",{name:"Preview draft"}));
    expect(screen.getByText("Subject: Technical project from Tester")).toBeInTheDocument();
    expect(screen.getByText(/Draft preview · not sent/)).toBeInTheDocument();
    expect(screen.queryByText(/Finish sending/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Clear form"}));
    expect(screen.queryByText(/Draft preview · not sent/)).not.toBeInTheDocument();
    expect(screen.getByRole("textbox",{name:"Your name"})).toHaveValue("");
  });
});
import PortfolioPreferences from "@/components/PortfolioPreferences";

describe("optional reading controls",()=>{
  it("applies, stores and resets the three reading preferences",()=>{
    localStorage.removeItem("osher.portfolio.reading.v1");
    render(<PortfolioPreferences/>);
    fireEvent.click(screen.getByRole("checkbox",{name:"Larger body text"}));
    fireEvent.click(screen.getByRole("checkbox",{name:"Stronger contrast"}));
    fireEvent.click(screen.getByRole("checkbox",{name:"Reduce motion"}));
    expect(document.documentElement.dataset.portfolioText).toBe("large");
    expect(document.documentElement.dataset.portfolioContrast).toBe("high");
    expect(document.documentElement.dataset.portfolioMotion).toBe("reduced");
    expect(JSON.parse(localStorage.getItem("osher.portfolio.reading.v1")!).motion).toBe(true);
    fireEvent.click(screen.getByRole("button",{name:"Reset reading controls"}));
    expect(document.documentElement.dataset.portfolioText).toBe("standard");
    expect(document.documentElement.dataset.portfolioContrast).toBe("standard");
    expect(document.documentElement.dataset.portfolioMotion).toBe("system");
  });
  it("copies the canonical public link when native sharing is unavailable",async()=>{
    Object.defineProperty(navigator,"share",{configurable:true,value:undefined});
    const writeText=vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
    render(<PortfolioPreferences/>);
    fireEvent.click(screen.getByRole("button",{name:"Share portfolio"}));
    expect(await screen.findByText("Portfolio link copied.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("https://osher.cc/");
  });
});
