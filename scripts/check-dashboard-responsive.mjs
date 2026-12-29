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
    {width:375,height:812,mobile:true,theme},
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
  // Measure private-only action styling with sample markup, never production data.
  const addPrivateActionFixture=()=>evaluate(`(()=>{
    const el=document.createElement("section");
    el.id="compact-action-fixture";
    el.innerHTML='<article class="card private-interface"><div class="private-interface-info"><h3>Example interface</h3><p>Sample evidence only</p></div><div class="private-interface-actions"><a href="#compact-action-fixture">GitHub project</a><a href="#compact-action-fixture" class="private-interface-open">Open terminal</a></div></article><section class="card continuity-card"><button type="button">Export assessment (JSON)</button></section><section class="insights-panel"><nav class="insights-jumps"><a href="#compact-action-fixture">Evidence quality</a><a href="#compact-action-fixture">Time distribution</a><a href="#compact-action-fixture">HTTP evidence</a></nav><div class="insights-actions"><button type="button">Save scope</button><button type="button">Restore saved</button><button type="button">Reset scope</button><button type="button">Copy summary</button><button type="button">Export JSON</button><button type="button">Export CSV</button></div></section>';
    document.querySelector("main").append(el);
  })()`);
  const compactMeasure=()=>evaluate(`(()=>{
    const visible=e=>!e.closest("[hidden]")&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility==="visible";
    const contentWidth=e=>{const s=getComputedStyle(e);return e.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)};
    const size=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {
      name:e.textContent.trim().slice(0,50),width:r.width,height:r.height,top:r.top,bottom:r.bottom,left:r.left,right:r.right,grow:parseFloat(s.flexGrow),
      clip:e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1,
    }};
    const groups=[...document.querySelectorAll(".site-actions,.private-interface-actions,.insights-actions,.insights-jumps,.scenario-options,.event-row-actions,.event-context-actions,.operation-row-actions,.event-view-actions,.pin-actions,.report-view-actions,.report-row-actions,.session-change-actions")].filter(e=>visible(e)&&getComputedStyle(e).display==="flex").map(e=>{
      const s=getComputedStyle(e),r=e.getBoundingClientRect(),width=contentWidth(e),gap=parseFloat(s.columnGap)||0;
      const actions=[...e.querySelectorAll("button,a.workflow,a.private-interface-open,a[href]")].filter(visible).map(size);
      return {className:e.className,width,gap,wrap:s.flexWrap,actions,clipped:actions.filter(a=>a.clip||a.left<r.left-1||a.right>r.right+1||a.width>width+1).map(a=>a.name),nextRowDespiteRoom:actions.slice(0,-1).some((a,i)=>{
        // If the first two actions fit together, they must share a line. For
        // later rows allow preceding items to have already consumed the space.
        if(i!==0)return false; const b=actions[1];return a.width+b.width+gap<=width+1&&(b.top>=a.bottom||a.top>=b.bottom);
      })};
    }).filter(g=>g.actions.length);
    const singles=[...document.querySelectorAll(".soc-overview .security-card button,.continuity-card button")].filter(visible).map(e=>({...size(e),parentWidth:contentWidth(e.parentElement)}));
    return {groups,singles};
  })()`);
  function assertCompact(report,mobile,label){
    assert(report.groups.some(g=>g.className==="site-actions"),"No visible site action groups");
    assert(report.groups.some(g=>g.className==="insights-actions"),"No sample private insight actions");
    for(const group of report.groups){
      assert.equal(group.wrap,"wrap","Action group must wrap rather than stretch: "+label+" "+group.className);
      assert.deepEqual(group.clipped,[],"Clipped actions: "+label+" "+group.className);
      assert.equal(group.nextRowDespiteRoom,false,"First two actions should share a line when they fit: "+label+" "+group.className);
      for(const action of group.actions){
        assert.equal(action.grow,0,"Action consumes unused row space: "+label+" "+action.name);
        if(mobile)assert(action.height>=43.99&&action.width>=43.99,"Undersized action: "+label+" "+action.name);
      }
    }
    for(const button of report.singles){
      assert(button.width<button.parentWidth-4&&!button.clip,"Standalone action stretched or clipped: "+label+" "+button.name);
      if(mobile)assert(button.height>=43.99&&button.width>=43.99,"Undersized standalone action: "+label+" "+button.name);
    }
  }
  const measureEventActions=()=>evaluate(`(()=>{
    const row=document.querySelector("#events .event-row-actions");
    if(!row)return null;
    const buttons=[...row.querySelectorAll("button")].map(e=>{
      const r=e.getBoundingClientRect();
      return { name:e.getAttribute("aria-label")||e.innerText.trim(), visibleLabel:e.innerText.trim(),
        width:r.width,height:r.height,top:r.top,left:r.left,right:r.right,
        clip:e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+1 };
    });
    return {width:row.clientWidth,buttons,rows:new Set(buttons.map(b=>Math.round(b.top))).size,focused:document.activeElement?.className};
  })()`);
  const assertEventActions=(report,mobile,label)=>{
    assert(report,"Expanded event action row missing: "+label);
    assert.equal(report.buttons.length,4,"Expected each event action: "+label);
    assert.equal(report.rows,1,"Event action buttons wrap onto separate lines: "+label+" "+JSON.stringify(report));
    assert(report.buttons.every(b=>!b.clip),"Event action label clipped: "+label);
    assert.deepEqual(report.buttons.map(b=>b.name.replace(/^Unpin/,"Pin")),["Investigate around this event","Pin event","Download event JSON","Copy summary"]);
    if(mobile){
      assert(report.buttons.every(b=>b.width>=43.99&&b.height>=43.99),"Undersized touch target: "+label);
    }
  };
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
    const simple=await evaluate(`(()=>{const advanced=document.querySelector('#advanced-tools');const visible=e=>e&&e.getClientRects().length&&!e.closest('details:not([open])')&&!e.closest('[hidden]');return {closed:!advanced.open,core:['#overview','#attention-heading','#sites-heading','#activity-heading','#event-query'].every(s=>visible(document.querySelector(s))),advancedDescendant:!!document.querySelector('#operations-heading').closest('#advanced-tools'),filterFolded:!!document.querySelector('#event-site').closest('details:not([open])'),sitesCompact:[...document.querySelectorAll('.mobile-site-details')].every(e=>e.getAttribute('aria-expanded')==='false')}})()`);
    assert(simple.closed&&simple.core&&simple.advancedDescendant&&simple.filterFolded&&simple.sitesCompact,"Default dashboard is not compact and core health visible");
    await evaluate(`document.querySelector('.mobile-menu-toggle').click();document.querySelector('.mobile-navigation a[href="#operations-heading"]').click()`);await settle();
    assert.equal(await evaluate(`document.querySelector('#advanced-tools').open&&document.querySelector('#advanced-analysis').open`),true,"Navigation did not reveal folded analytics destination");
    await evaluate(`document.querySelector('#advanced-tools').open=false;document.querySelector('#advanced-analysis').open=false;`);
    await addPrivateActionFixture();await settle();
    for(const scenario of ["healthy","deploying","rollback","integrity","reliability"]){
      await evaluate(`document.querySelector('[data-scenario="${scenario}"]').click()`);
      await expandSections();await settle();
      // Open the compact mobile site controls without opening a deploy workflow.
      await evaluate(`document.querySelectorAll('.mobile-site-details[aria-expanded="false"]').forEach(e=>{if(e.getClientRects().length)e.click();})`);
      await evaluate(`(()=>{const e=document.querySelector("#events .event-inspect");if(e&&e.getAttribute("aria-expanded")!=="true")e.click();})()`);
      await settle();
      const eventLabel=width+" "+theme+" "+scenario;
      const originalEventActions=await measureEventActions();
      assertEventActions(originalEventActions,mobile,eventLabel);
      await evaluate('(()=>{const pin=document.querySelector("#events .event-pin");pin.focus();pin.click()})()');
      await settle();
      const toggledEventActions=await measureEventActions();
      assertEventActions(toggledEventActions,mobile,eventLabel+" toggled");
      assert.notEqual(toggledEventActions.buttons[1].name,originalEventActions.buttons[1].name,"Pin action did not toggle");
      assert.equal(toggledEventActions.focused,"event-pin","Pin rerender lost keyboard focus");
      await evaluate('document.querySelector("#events .event-pin").click()');
      await settle();
      const restoredEventActions=await measureEventActions();
      assert.equal(restoredEventActions.buttons[1].name,originalEventActions.buttons[1].name,"Pin action did not restore");
      console.log("EVENT-ACTIONS "+eventLabel+" "+JSON.stringify({original:originalEventActions,toggled:toggledEventActions}));
      const tableAccess=await evaluate(`(()=>[...document.querySelectorAll(".operations-table")].filter(element=>element.clientWidth>0&&element.scrollWidth>element.clientWidth+1).map(element=>({label:element.getAttribute("aria-label"),tabIndex:element.tabIndex})))()`);
      assert(tableAccess.every(row=>row.tabIndex===0&&row.label?.startsWith("Scrollable table:")),"Horizontal table lacks focusable accessible scroll region: "+eventLabel);
      const report=await measure();
      const compact=await compactMeasure();
      console.log("COMPACT "+width+" "+theme+" "+scenario+" "+JSON.stringify({groups:compact.groups.length,actions:compact.groups.reduce((n,g)=>n+g.actions.length,0),singles:compact.singles.length}));
      assertCompact(compact,mobile,width+" "+theme+" "+scenario);
      console.log("MEASURE "+width+" "+theme+" "+scenario+" "+JSON.stringify(report));
      assert(report.count>35,"Too few demo controls mounted");
      assert.equal(report.viewport,width,"Responsive viewport changed unexpectedly");
      assert(report.documentWidth<=width+1,"Document overflow: "+JSON.stringify(report));
      if(mobile){
        assert.deepEqual(report.tooSmall,[],"Undersized mobile targets in "+width+" "+theme+" "+scenario);
        assert(report.details.length===3,"All three mobile site detail controls should be visible");
      }else{
        assert(report.desktopInspect.some(c=>c.height<44),"Desktop event title was unintentionally enlarged");
        assert.equal(report.details.length,3,"Compact site details controls should be available on desktop");
      }
    }
    // Use dialog controls and verify close restores the trigger.
    await evaluate('(()=>{const trigger=document.querySelector(".mobile-menu-toggle");trigger.focus();trigger.click();})()');await settle();
    assert.equal(await evaluate('document.querySelector("#mobile-navigation").open'),true);
    if(mobile)assert.deepEqual((await measure()).tooSmall,[],"Undersized mobile dialog controls");
    await evaluate('document.querySelector("[data-close-mobile-nav]").click()');await settle();
    assert.equal(await evaluate('document.querySelector("#mobile-navigation").open'),false);
    assert.equal(await evaluate('document.activeElement.classList.contains("mobile-menu-toggle")'),true);
    // Actual browser modal, keyboard focus, in-page match, and folded destination.
    await evaluate('document.querySelector("#workspace-nav-open").click()');await settle();
    const navDialog=await evaluate(`(()=>{const d=document.querySelector('#workspace-nav-dialog'),r=d.getBoundingClientRect();return {open:d.open,width:r.width,right:r.right,left:r.left,scroll:d.scrollWidth,client:d.clientWidth,focus:document.activeElement.id,small:[...d.querySelectorAll('button,select,input[type=search]')].filter(e=>e.getClientRects().length).filter(e=>e.getBoundingClientRect().height<43.5).map(e=>e.textContent)}})()`);
    assert(navDialog.open&&navDialog.focus==='workspace-nav-search',"Workspace did not open with search focus");
    assert(navDialog.left>=0&&navDialog.right<=width+1&&navDialog.scroll<=navDialog.client+1,"Workspace modal overflow");
    if(mobile)assert.deepEqual(navDialog.small,[],"Workspace undersized controls");
    await evaluate(`(()=>{const q=document.querySelector('#workspace-nav-search');q.value='origin latency';q.dispatchEvent(new Event('input'));document.querySelector('#operations-latency').closest('details').open=false;document.querySelector('[data-workspace-target="operations-latency"]').click();})()`);await settle();
    assert.equal(await evaluate(`document.querySelector('#workspace-nav-dialog').open`),false);
    assert.equal(await evaluate(`document.querySelector('#operations-latency').closest('details').open`),true);
    assert.equal(await evaluate(`document.activeElement.id`),'operations-latency');

  }
  console.log("Dashboard touch review passed in 10 viewport/theme combinations and 5 scenarios each.");
}finally{
  const exited=browser.exitCode!==null ? Promise.resolve() : new Promise(r=>browser.once("exit",r));
  browser.kill();await exited;await new Promise(r=>server.close(r));
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
