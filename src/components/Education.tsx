import { useState } from "react";
import { ArrowUpRight, Download, Maximize2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import "./career.css";

const certificates = [
  { name: "Certified Hands-On Cyber Security Specialist", issuer: "Kernelios", code: "CHCSS 310", year: "April 2022", verifyUrl: null, width: 1000, height: 1414, image: "/certificates/optimized/kernelios-chcss.webp", mobileImage: "/certificates/mobile/kernelios-chcss.webp", pdf: "/certificates/kernelios-chcss.pdf" },
  { name: "Cyber Defense Practitioner Completion Certificate", issuer: "Ministry of Economy and Industry", code: "Certificate #1442431", year: "April 2022", verifyUrl: null, width: 909, height: 1286, image: "/certificates/optimized/kernelios-gov.webp", mobileImage: "/certificates/mobile/kernelios-gov.webp", pdf: "/certificates/kernelios-gov.pdf" },
  { name: "Cyber Defense Practitioner Grade Transcript", issuer: "Ministry of Economy and Industry", code: "Kernelios Ltd.", year: "June 2022", verifyUrl: null, width: 909, height: 1286, image: "/certificates/optimized/kernelios-grades.webp", mobileImage: "/certificates/mobile/kernelios-grades.webp", pdf: "/certificates/kernelios-grades.pdf" },
  { name: "MCSA: Windows Server 2016", issuer: "Microsoft", code: "Cert #1F7071-E04B87", year: "November 2020", verifyUrl: "https://learn.microsoft.com/en-us/users/shalevosher-6659/transcript/714gcwjmylnq9k7", width: 1000, height: 590, image: "/certificates/optimized/mcsa.webp", mobileImage: "/certificates/mobile/mcsa.webp", pdf: "/certificates/mcsa.pdf" },
  { name: "Linux Essentials", issuer: "Linux Professional Institute (LPI)", code: "LPI000494064", year: "July 2021", verifyUrl: "https://cs.lpi.org/caf/Xamman/certification/verify/LPI000494064/rafgerhedt", width: 1000, height: 772, image: "/certificates/optimized/linux-essentials.webp", mobileImage: "/certificates/mobile/linux-essentials.webp", pdf: "/certificates/linux-essentials.pdf" },
];

const months=["January","February","March","April","May","June","July","August","September","October","November","December"];
function credentialDate(value:string){const [month,year]=value.split(" ");return Number(year)*12+months.indexOf(month);}

export default function Education() {
  const [query,setQuery]=useState("");
  const [verifiedOnly,setVerifiedOnly]=useState(false);
  const [issuer,setIssuer]=useState("All");
  const [order,setOrder]=useState("default");
  const visible=certificates.filter(cert=>(!verifiedOnly||cert.verifyUrl!==null)&&(issuer==="All"||cert.issuer===issuer)&&query.toLowerCase().trim().split(/\s+/).every(word=>[cert.name,cert.issuer,cert.year].join(" ").toLowerCase().includes(word)));
  if(order==="recent")visible.sort((a,b)=>credentialDate(b.year)-credentialDate(a.year));
  if(order==="earliest")visible.sort((a,b)=>credentialDate(a.year)-credentialDate(b.year));
  return (
    <section id="education" className="career-section career-education" aria-labelledby="education-heading">
      <div className="career-inner">
        <header className="career-heading">
          <p className="career-eyebrow">Training & credentials</p>
          <h2 id="education-heading">Always learning.</h2>
          <p>Windows Server, Linux and hands-on cyber defense.</p>
        </header>
        <div className="career-training">
          <div>
            <p className="career-eyebrow">Kernelios</p>
            <h3>Cyber Defense Practitioner</h3>
          </div>
          <p>306 hours <span aria-hidden="true">·</span> July 2021 – April 2022</p>
        </div>
        <div className="career-experience-controls career-credential-controls">
          <label>Search credentials<input type="search" placeholder="Linux, Microsoft, cyber..." value={query} onChange={event=>setQuery(event.target.value)} /></label>
          <label>Credential issuer<select value={issuer} onChange={event=>setIssuer(event.target.value)}>{["All",...new Set(certificates.map(cert=>cert.issuer))].map(name=><option key={name}>{name}</option>)}</select></label>
          <label>Credential order<select value={order} onChange={event=>setOrder(event.target.value)}><option value="default">Default</option><option value="recent">Most recent first</option><option value="earliest">Earliest first</option></select></label>
          <label className="career-checkbox"><input type="checkbox" checked={verifiedOnly} onChange={event=>setVerifiedOnly(event.target.checked)} /> External verification available</label>
          <p aria-live="polite">{visible.length} of {certificates.length} credentials</p>
          {(query||issuer!=="All"||verifiedOnly||order!=="default")&&<button type="button" onClick={()=>{setQuery("");setIssuer("All");setVerifiedOnly(false);setOrder("default");}}>Reset credential filters</button>}
        </div>
        {!visible.length&&<p className="so-empty">No matching credentials. Try another search or reset filters.</p>}
        <ul className="career-certificates" aria-label="Certificates and transcripts">
          {visible.map((cert) => (
            <li key={cert.name} className="career-certificate">
              <Dialog>
                <DialogTrigger asChild>
                  <button className="career-certificate-preview" type="button" aria-label={`View certificate: ${cert.name}`}>
                    <CertificateThumbnail image={cert.image} mobileImage={cert.mobileImage} width={cert.width} height={cert.height}/>
                    <span className="career-preview-icon"><Maximize2 size={16} aria-hidden="true" /></span>
                  </button>
                </DialogTrigger>
                <DialogContent className="career-certificate-dialog" overlayClassName="so-portfolio-modal-overlay">
                  <DialogTitle>{cert.name}</DialogTitle>
                  <DialogDescription>{cert.issuer} · {cert.year}</DialogDescription>
                  <CertificateImage src={cert.image} name={cert.name} pdf={cert.pdf} width={cert.width} height={cert.height} />
                  <a href={cert.pdf} target="_blank" rel="noopener noreferrer">Open PDF <ArrowUpRight size={16} aria-hidden="true" /></a>
                </DialogContent>
              </Dialog>
              <div className="career-certificate-body">
                <p className="career-eyebrow">{cert.year}</p>
                <h3>{cert.name}</h3>
                <p>{cert.issuer}</p><small className="career-verification-note">{cert.verifyUrl?"Issuer verification link available":"PDF evidence available"}</small>
                <div className="career-certificate-links">
                  <a href={cert.pdf} target="_blank" rel="noopener noreferrer" aria-label={`Open PDF: ${cert.name}`}><Download size={15} aria-hidden="true" /> PDF</a>
                  {cert.verifyUrl && <a href={cert.verifyUrl} target="_blank" rel="noopener noreferrer" aria-label={`Verify: ${cert.name}`}>Verify <ArrowUpRight size={15} aria-hidden="true" /></a>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function CertificateImage({src,name,pdf,width,height}:{src:string;name:string;pdf:string;width:number;height:number}){
  const [failed,setFailed]=useState(false);
  return failed?<p role="status">Preview unavailable. <a href={pdf} target="_blank" rel="noopener noreferrer">Open certificate PDF</a> instead.</p>:<img src={src} alt={name} width={width} height={height} onError={()=>setFailed(true)} decoding="async"/>;
}

function CertificateThumbnail({image,mobileImage,width,height}:{image:string;mobileImage:string;width:number;height:number}){
 const [failed,setFailed]=useState(false);
 return failed?<span className="career-preview-fallback">Preview unavailable · open document</span>:<picture><source media="(max-width: 640px)" srcSet={mobileImage}/><img src={image} alt="" width={width} height={height} loading="lazy" decoding="async" onError={()=>setFailed(true)}/></picture>;
}
