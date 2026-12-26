import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, resolve, join, sep } from "node:path";

const root=resolve("dist");
const chrome=process.env.CHROME_BIN||["google-chrome","google-chrome-stable","chromium","chromium-browser"].find(name=>spawnSync(name,["--version"],{stdio:"ignore"}).status===0);
assert(chrome,"A Chrome/Chromium executable is required for the dashboard touch-target review.");
const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",".svg":"image/svg+xml",".jpeg":"image/jpeg",".jpg":"image/jpeg",".webp":"image/webp",".png":"image/png",".pdf":"application/pdf"};
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,"http://localhost").pathname;
    const file=resolve(root, "."+(path.endsWith("/") ? path+"index.html" : path));
    if(!file.startsWith(root+sep))return res.writeHead(403).end();
    const bytes=await readFile(file);res.writeHead(200,{"Content-Type":mime[extname(file)]||"application/octet-stream","Content-Security-Policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; object-src 'none'"});res.end(bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise((resolve,reject)=>server.once("error",reject).listen(0,"127.0.0.1",resolve));
const origin="http://127.0.0.1:"+server.address().port;
const profile=await mkdtemp(join(tmpdir(),"osher-dashboard-touch-"));
const browser=spawn(chrome,["--headless=new","--no-sandbox","--disable-gpu","--no-first-run","--disable-dev-shm-usage","--remote-debugging-pipe","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1","--user-data-dir="+profile,"about:blank"],{stdio:["ignore","ignore","pipe","pipe","pipe"]});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let diagnostics="";
browser.stderr.on("data",chunk=>{diagnostics=(diagnostics+chunk.toString()).slice(-2500);});
try{
  let next=0, sessionId, buffer="";
  const pending=new Map();
  browser.stdio[4].on("data",chunk=>{
    buffer+=chunk.toString();
    let boundary;
    while((boundary=buffer.indexOf("\0"))!==-1){
      const frame=buffer.slice(0,boundary);buffer=buffer.slice(boundary+1);
      const m=JSON.parse(frame);
      if(!m.id)continue;
      const handler=pending.get(m.id);
      if(!handler)continue;
      pending.delete(m.id);clearTimeout(handler.timeout);
      m.error?handler.reject(new Error(m.error.message)):handler.resolve(m.result);
    }
  });
  browser.on("exit",(code,signal)=>{for(const handler of pending.values()){clearTimeout(handler.timeout);handler.reject(new Error("Chrome exited: "+code+"/"+signal+" "+diagnostics));}pending.clear();});
  function cdp(method,params={},attach=true){
    return new Promise((resolve,reject)=>{const id=++next;const timeout=setTimeout(()=>{pending.delete(id);reject(new Error("CDP timeout "+method+" "+diagnostics));},30000);pending.set(id,{resolve,reject,timeout});browser.stdio[3].write(JSON.stringify({id,method,params,...(attach&&sessionId?{sessionId}:{})})+"\0");});
  }
  // Pipe transport avoids opening a browser-debug network endpoint.
  await cdp("Browser.getVersion",{},false);
  const {targetId}=await cdp("Target.createTarget",{url:"about:blank"},false);
  ({sessionId}=await cdp("Target.attachToTarget",{targetId,flatten:true},false));
  async function evaluate(expression){const result=await cdp("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value;}
  await cdp("Page.enable");
  const viewports=["dark","light"].flatMap(theme=>[
    {width:320,height:780,mobile:true,theme},
    {width:390,height:844,mobile:true,theme},
    {width:393,height:852,mobile:true,theme},
    {width:1440,height:900,mobile:false,theme},
  ]);
  const settle=()=>evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const measure=()=>evaluate(`(()=>{
    const visible=e=>{
      if(!e.getClientRects().length || e.closest("[hidden]") || e.closest("dialog:not([open])"))return false;
      for(let p=e.parentElement;p;p=p.parentElement){
        if(p.matches("details:not([open])")&&p.querySelector(":scope > summary")!==e)return false;
      }
      const rect=e.getBoundingClientRect();return rect.width>0&&rect.height>0&&getComputedStyle(e).visibility==="visible";
    };
    const target=e=>{const r=e.getBoundingClientRect();return {name:(e.getAttribute("aria-label")||e.textContent.trim()).slice(0,85),tag:e.tagName,width:r.width,height:r.height};};
    const controls=[...document.querySelectorAll("main button,main select,main summary,.mobile-navigation button,.mobile-navigation select,.mobile-navigation nav a,.private-interface-actions a,.mobile-dock-more,.mobile-menu-toggle,.mobile-nav-swipe-handle")].filter(visible).map(target);
    return {theme:document.documentElement.dataset.theme,viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,
      count:controls.length,tooSmall:controls.filter(c=>c.height<43.99||(c.tag==="BUTTON"&&c.width<43.99)),
      desktopInspect:[...document.querySelectorAll(".event-inspect")].filter(visible).map(target),
      details:[...document.querySelectorAll(".mobile-site-details")].filter(visible).map(target)};
  })()`);
  const expandSections=()=>evaluate(`(()=>{
    const visibility=e=>!!e.getClientRects().length&&!e.closest("[hidden]");
    document.querySelectorAll("main details:not([open]) > summary").forEach(e=>{if(visibility(e))e.click();});
  })()`);
  for(const {width,height,mobile,theme} of viewports){
    await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile,screenWidth:width,screenHeight:height});
    await cdp("Emulation.setTouchEmulationEnabled",{enabled:mobile,maxTouchPoints:mobile?5:1});
    await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:theme}]});
    await cdp("Page.navigate",{url:origin+"/deployment-console/"});
    let ready=false;
    for(let i=0;i<100;i++){
      ready=await evaluate(`document.documentElement.dataset.theme===${JSON.stringify(theme)} && document.querySelectorAll("#events .event-inspect").length>0`).catch(()=>false);
      if(ready)break;await sleep(100);
    }
    if(!ready){console.error("DEMO READY STATE",await evaluate('JSON.stringify({href:location.href,theme:document.documentElement.dataset.theme,status:document.readyState,events:document.querySelectorAll("#events .event-inspect").length,body:document.body?.innerText?.slice(0,180)})').catch(String));}
    assert(ready,"Demo did not render "+width+" "+theme);
    assert.equal(await evaluate('document.querySelector("#environment-label").textContent'),"DEMO","Review must only use sample data");
    await settle();
    for(const scenario of ["healthy","deploying","rollback","integrity","reliability"]){
      await evaluate(`document.querySelector('[data-scenario="${scenario}"]').click()`);
      await expandSections();await settle();
      // Open the compact mobile site controls without opening a deploy workflow.
      await evaluate(`document.querySelectorAll('.mobile-site-details[aria-expanded="false"]').forEach(e=>{if(e.getClientRects().length)e.click();})`);
      await evaluate(`(()=>{const e=document.querySelector("#events .event-inspect");if(e&&e.getAttribute("aria-expanded")!=="true")e.click();})()`);
      await settle();
      const report=await measure();
      console.log("MEASURE "+width+" "+theme+" "+scenario+" "+JSON.stringify(report));
      assert(report.count>35,"Too few demo controls mounted");
      assert.equal(report.viewport,width,"Responsive viewport changed unexpectedly");
      assert(report.documentWidth<=width+1,"Document overflow: "+JSON.stringify(report));
      if(mobile){
        assert.deepEqual(report.tooSmall,[],"Undersized mobile targets in "+width+" "+theme+" "+scenario);
        assert(report.details.length===3,"All three mobile site detail controls should be visible");
      }else{
        assert(report.desktopInspect.some(c=>c.height<44),"Desktop event title was unintentionally enlarged");
        assert.deepEqual(report.details,[],"Mobile detail controls visible on desktop");
      }
    }
    // Use dialog controls and verify close restores the trigger.
    await evaluate('(()=>{const trigger=document.querySelector(".mobile-menu-toggle");trigger.focus();trigger.click();})()');await settle();
    assert.equal(await evaluate('document.querySelector("#mobile-navigation").open'),true);
    if(mobile)assert.deepEqual((await measure()).tooSmall,[],"Undersized mobile dialog controls");
    await evaluate('document.querySelector("[data-close-mobile-nav]").click()');await settle();
    assert.equal(await evaluate('document.querySelector("#mobile-navigation").open'),false);
    assert.equal(await evaluate('document.activeElement.classList.contains("mobile-menu-toggle")'),true);
  }
  console.log("Dashboard touch review passed in 8 viewport/theme combinations and 5 scenarios each.");
}finally{
  const exited=browser.exitCode!==null ? Promise.resolve() : new Promise(r=>browser.once("exit",r));
  browser.kill();await exited;await new Promise(r=>server.close(r));
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
