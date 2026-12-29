import { useEffect, useState, useCallback, useRef } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import {
  User,
  ClipboardList,
  Wrench,
  Briefcase,
  GraduationCap,
  Mail,
  Github,
  Linkedin,
  Download,
  Home,
  Layers,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

const CommandPalette = () => {
  const [open, setOpen] = useState(false);
  const { t } = useLanguage();
  const opener=useRef<HTMLElement|null>(null);
  const pendingSection=useRef<string|null>(null);
  const rememberOpener=()=>{if(document.activeElement instanceof HTMLElement)opener.current=document.activeElement;};

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        if(e.isComposing||e.repeat||e.altKey||e.shiftKey)return;
        // Do not intercept editing controls or another modal.
        if(e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable=true],[role=dialog]')&&!e.target.closest('.so-command-dialog'))return;
        e.preventDefault();
        setOpen(previous=>{if(!previous)rememberOpener();return !previous;});
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Listen for custom event so other components (e.g. floating button) can open
  useEffect(() => {
    const open = () => {rememberOpener();setOpen(true);};
    window.addEventListener("open-command-palette", open);
    return () => window.removeEventListener("open-command-palette", open);
  }, []);

  const go = useCallback((id: string) => {
    pendingSection.current=id;
    setOpen(false);
  }, []);
  const restoreFocus = useCallback((event:Event)=>{
    event.preventDefault();
    const id=pendingSection.current;pendingSection.current=null;
    if(!id){if(opener.current?.isConnected)opener.current.focus();return;}
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (!el) return;
      if(window.location.hash!=="#"+id)window.history.pushState(null, "", "#" + id);
      el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
      el.scrollIntoView({ behavior: (document.documentElement.dataset.portfolioMotion === "reduced" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) ? "instant" : "smooth", block: "start" });
    });
  }, []);

  const external = useCallback((url: string) => {
    setOpen(false);
    window.open(url, "_blank", "noopener,noreferrer");
  }, []);

  const downloadCV = useCallback((language: "en" | "he" = "en",format:"pdf"|"docx"="pdf") => {
    setOpen(false);
    const a = document.createElement("a");
    const name=(language==="he"?"shalev-osher-he":"shalev-osher")+"."+format;
    a.href="/cv/"+name+(language==="he"&&format==="docx"?"?v=rtl2":"");
    a.download=name;
    document.body.append(a);
    a.click();
    a.remove();
  }, []);

  return (
    <CommandDialog open={open} onOpenChange={setOpen} onCloseAutoFocus={restoreFocus}>
      <CommandInput aria-label="Search actions or sections" placeholder="Search actions or sections..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        <CommandGroup heading="Navigation">
          <CommandItem onSelect={() => go("hero")}>
            <Home className="me-2 h-4 w-4" />
            <span>Home</span>
          </CommandItem>
          <CommandItem keywords={["roles","jobs","support","it","recruiter"]} onSelect={() => go("role-fit")}><Briefcase className="me-2 h-4 w-4" /><span>Recruiter role fit and evidence</span></CommandItem>
          <CommandItem onSelect={() => go("method")}><Wrench className="me-2 h-4 w-4" /><span>Troubleshooting method</span></CommandItem>
          <CommandItem keywords={["ticket","handoff","sample","sql","security","work examples"]} onSelect={()=>go("work-samples")}><ClipboardList className="me-2 h-4 w-4"/><span>Technical work samples</span></CommandItem>
          <CommandItem keywords={["sql","kibana","query","data"]} onSelect={()=>{window.dispatchEvent(new CustomEvent("portfolio:show-sample",{detail:"sql-investigation"}));go("work-samples");}}><ClipboardList className="me-2 h-4 w-4"/><span>SQL investigation sample</span></CommandItem>
          <CommandItem keywords={["voip","escalation","ticket"]} onSelect={()=>{window.dispatchEvent(new CustomEvent("portfolio:show-sample",{detail:"voice-escalation"}));go("work-samples");}}><ClipboardList className="me-2 h-4 w-4"/><span>Tier 2 escalation sample</span></CommandItem>
          <CommandItem keywords={["security","defensive","alert","soc"]} onSelect={()=>{window.dispatchEvent(new CustomEvent("portfolio:show-sample",{detail:"defensive-triage"}));go("work-samples");}}><ClipboardList className="me-2 h-4 w-4"/><span>Defensive triage sample</span></CommandItem>
          <CommandItem onSelect={() => go("faq")}><User className="me-2 h-4 w-4" /><span>Recruiter questions</span></CommandItem>
          <CommandItem keywords={["projects","github","dashboard","console","terminal","ai"]} onSelect={() => go("projects")}>
            <Layers className="me-2 h-4 w-4" />
            <span>Selected work</span>
          </CommandItem>
          <CommandItem onSelect={() => go("lab")}><Wrench className="me-2 h-4 w-4" /><span>Interactive troubleshooting lab</span></CommandItem>
          <CommandItem onSelect={() => go("about")}>
            <User className="me-2 h-4 w-4" />
            <span>{t("nav.about")}</span>
          </CommandItem>
          <CommandItem keywords={["matrix","directory","technical skills","evidence","Linux","SQL"]} onSelect={()=>go("skill-directory")}><Wrench className="me-2 h-4 w-4"/><span>Technical skill evidence directory</span></CommandItem>
          <CommandItem onSelect={() => go("skills")}>
            <Wrench className="me-2 h-4 w-4" />
            <span>{t("nav.skills")}</span>
          </CommandItem>
          <CommandItem onSelect={() => go("experience")}>
            <Briefcase className="me-2 h-4 w-4" />
            <span>{t("nav.experience")}</span>
          </CommandItem>
          <CommandItem keywords={["credentials","certificates","training","linux","mcsa"]} onSelect={() => go("education")}>
            <GraduationCap className="me-2 h-4 w-4" />
            <span>{t("nav.certifications")}</span>
          </CommandItem>
          <CommandItem onSelect={() => go("contact")}>
            <Mail className="me-2 h-4 w-4" />
            <span>{t("nav.contact")}</span>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Actions">
          <CommandItem keywords={["cv","resume","pdf","english"]} onSelect={() => downloadCV("en")}>
            <Download className="me-2 h-4 w-4" />
            <span>Download English résumé</span>
            <CommandShortcut>PDF</CommandShortcut>
          </CommandItem>
          <CommandItem keywords={["cv","resume","pdf","hebrew","\u05e2\u05d1\u05e8\u05d9\u05ea"]} onSelect={() => downloadCV("he")}><Download className="me-2 h-4 w-4" /><span>Download Hebrew résumé</span><CommandShortcut>PDF</CommandShortcut></CommandItem>
        <CommandItem keywords={["word","docx","english"]} onSelect={()=>downloadCV("en","docx")}><Download className="me-2 h-4 w-4"/><span>Download English Word résumé</span><CommandShortcut>DOCX</CommandShortcut></CommandItem><CommandItem keywords={["word","docx","hebrew"]} onSelect={()=>downloadCV("he","docx")}><Download className="me-2 h-4 w-4"/><span>Download Hebrew Word résumé</span><CommandShortcut>DOCX</CommandShortcut></CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="External Links">
          <CommandItem onSelect={() => external("https://github.com/shalev-os")}>
            <Github className="me-2 h-4 w-4" />
            <span>GitHub</span>
          </CommandItem>
          <CommandItem onSelect={() => external("https://linkedin.com/in/shalev-osher/")}>
            <Linkedin className="me-2 h-4 w-4" />
            <span>LinkedIn</span>
          </CommandItem>
          <CommandItem onSelect={() => { setOpen(false); window.location.href = "mailto:shalev@osher.cc"; }}>
            <Mail className="me-2 h-4 w-4" />
            <span>shalev@osher.cc</span>
          </CommandItem>
        </CommandGroup>


      </CommandList>
    </CommandDialog>
  );
};

export default CommandPalette;
