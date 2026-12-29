import { useEffect, useState } from "react";
import { Check, Share2 } from "lucide-react";
const key="osher.portfolio.reading.v1";
type Preferences={large:boolean,contrast:boolean,motion:boolean};
const defaults:Preferences={large:false,contrast:false,motion:false};
function initial():Preferences{
 try{const parsed=JSON.parse(localStorage.getItem(key)||"{}");return {large:parsed.large===true,contrast:parsed.contrast===true,motion:parsed.motion===true};}
 catch{return defaults;}
}
export default function PortfolioPreferences(){
 const [prefs,setPrefs]=useState<Preferences>(initial);
 const [share,setShare]=useState("");
 useEffect(()=>{const root=document.documentElement;root.dataset.portfolioText=prefs.large?"large":"standard";root.dataset.portfolioContrast=prefs.contrast?"high":"standard";root.dataset.portfolioMotion=prefs.motion?"reduced":"system";try{localStorage.setItem(key,JSON.stringify(prefs));}catch{/* Browsing still works when storage is disabled. */}return()=>{delete root.dataset.portfolioText;delete root.dataset.portfolioContrast;delete root.dataset.portfolioMotion;};},[prefs]);
 useEffect(()=>{
  function sync(event:StorageEvent){if(event.key!==key&&event.key!==null)return;const next=initial();setPrefs(previous=>previous.large===next.large&&previous.contrast===next.contrast&&previous.motion===next.motion?previous:next);}
  window.addEventListener("storage",sync);
  return()=>window.removeEventListener("storage",sync);
 },[]);
 const toggle=(name:keyof Preferences)=>setPrefs(previous=>({...previous,[name]:!previous[name]}));
 async function shareLink(){
   const url="https://osher.cc/";
   try{if(typeof navigator.share==="function"){await navigator.share({title:"Shalev Osher | Technical Support & Infrastructure",url});setShare("Share opened.");}else{await navigator.clipboard.writeText(url);setShare("Portfolio link copied.");}}
   catch(error){if(error instanceof Error&&error.name==="AbortError"){setShare("");return;}setShare("Sharing unavailable. Use https://osher.cc/.");}
 }
 return <div className="so-preferences">
   <fieldset><legend>Reading controls</legend><label><input type="checkbox" checked={prefs.large} onChange={()=>toggle("large")}/> Larger body text</label><label><input type="checkbox" checked={prefs.contrast} onChange={()=>toggle("contrast")}/> Stronger contrast</label><label><input type="checkbox" checked={prefs.motion} onChange={()=>toggle("motion")}/> Reduce motion</label><button type="button" onClick={()=>setPrefs(defaults)}>Reset reading controls</button></fieldset>
   <button type="button" onClick={shareLink}><Share2 size={16} aria-hidden="true"/> Share portfolio</button>
   {share&&<p role="status"><Check size={14} aria-hidden="true"/>{share}</p>}
 </div>;
}
