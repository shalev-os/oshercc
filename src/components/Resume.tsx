import { useState } from "react";
import { ArrowUpRight, Download } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const resume = {
  en: {
    base: "/cv/shalev-osher",
    direction: "ltr",
    description: "Preview the résumé or download a PDF or editable Word copy.",
    pdf: "Download PDF",
    word: "Download Word",
    preview: "English résumé preview. Download the PDF for the full document.",
  },
  he: {
    base: "/cv/shalev-osher-he",
    direction: "rtl",
    description: "אפשר לצפות בקורות החיים או להוריד קובץ PDF או Word לעריכה.",
    pdf: "הורדת PDF",
    word: "הורדת Word",
    preview: "תצוגה מקדימה של קורות החיים בעברית. להורדת המסמך המלא, בחרו PDF.",
  },
} as const;

export default function Resume() {
  const [language, setLanguage] = useState<keyof typeof resume>("en");
  const [failed,setFailed]=useState(false);
  const { base, direction, description, pdf, word, preview } = resume[language];
  return <Dialog><DialogTrigger asChild><button className="so-secondary" type="button">View résumé <ArrowUpRight size={16} aria-hidden="true" /></button></DialogTrigger>
    <DialogContent className="so-resume" overlayClassName="so-portfolio-modal-overlay">
      <DialogTitle>Shalev Osher — résumé</DialogTitle>
      <DialogDescription lang={language} dir={direction}>{description}</DialogDescription>
      <div className="so-resume-languages" role="group" aria-label="Résumé language">
        <button type="button" lang="en" aria-pressed={language === "en"} onClick={() => {setLanguage("en");setFailed(false);}}>English</button>
        <button type="button" lang="he" dir="rtl" aria-pressed={language === "he"} onClick={() => {setLanguage("he");setFailed(false);}}>עברית</button>
      </div>
      <div className="so-actions" lang={language} dir={direction}><a className="so-button" href={`${base}.pdf`} download><Download size={16} aria-hidden="true" /> {pdf}</a><a className="so-button" href={`${base}.docx${language === "he" ? "?v=rtl2" : ""}`} download><Download size={16} aria-hidden="true" /> {word}</a></div>
      <div className="so-resume-document" lang={language} dir={direction}>{failed?<p role="status">{language==="he"?"התצוגה המקדימה אינה זמינה. ניתן לפתוח את קובץ ה-PDF.":"Preview unavailable. Open the PDF to view the full résumé."}</p>:<img src={`${base}-preview.webp`} width={language==="he"?1034:983} height={language==="he"?1462:1390} lang={language} alt={preview} onError={()=>setFailed(true)} decoding="async"/>}<a className="so-text-link" href={`${base}.pdf`} target="_blank" rel="noopener noreferrer">{language==="he"?"פתיחת PDF בכרטיסייה חדשה":"Open PDF in a new tab"} <ArrowUpRight size={16} aria-hidden="true"/></a></div>
    </DialogContent>
  </Dialog>;
}
