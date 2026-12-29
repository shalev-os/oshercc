import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { ArrowLeft, ArrowRight, Home } from "lucide-react";
import { siteTheme } from "../../deployment-console/theme-preference.js";
import "./portfolio.css";
import "./portfolio-dark.css";
const NotFound=()=>{
  const location=useLocation();
  useEffect(()=>{
    siteTheme(window);
    const original=document.title;document.title="Page not found | Shalev Osher";
    const existing=document.head.querySelector<HTMLMetaElement>("meta[name=robots]");
    const oldContent=existing?.content;
    const directive=existing??document.createElement("meta");directive.name="robots";directive.content="noindex, follow";
    if(!existing)document.head.append(directive);
    return()=>{document.title=original;if(existing)directive.content=oldContent??"";else directive.remove();};
  },[]);
  return <div className="so-site"><main className="so-wrap" id="main-content" style={{paddingBlock:"clamp(54px,10vw,120px)"}}><p className="so-label">OSHER.CC · Error 404</p><h1 style={{fontSize:"clamp(48px,8vw,100px)",fontWeight:750,lineHeight:1.02,letterSpacing:"-.07em"}}>Let’s get you<br/>back on track.</h1><p className="so-intro">The requested page could not be found. Choose a portfolio section or return to the home page.</p><p style={{overflowWrap:"anywhere",marginBottom:20}}>Requested path: <code>{location.pathname}</code></p><div className="so-actions"><a className="so-button" href="/"><Home size={18} aria-hidden="true"/> Home</a><button type="button" className="so-secondary" onClick={()=>history.length>1?history.back():window.location.assign("/")}><ArrowLeft size={18} aria-hidden="true"/> Go back</button></div><ul style={{display:"grid",gap:12,marginTop:24,listStyle:"none"}}>{[["role-fit","Recruiter evidence"],["projects","Selected work"],["lab","Incident lab"],["contact","Contact"]].map(([id,title])=><li key={id}><a className="so-text-link" href={"/#"+id}>{title}<ArrowRight size={17} aria-hidden="true"/></a></li>)}</ul></main></div>
}
export default NotFound;
