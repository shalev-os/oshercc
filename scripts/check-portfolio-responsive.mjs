import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, resolve, join, sep } from "node:path";

const root=resolve("dist");
const outputs=resolve(process.env.PORTFOLIO_SCREENSHOTS||"portfolio-screenshots");
const chrome=process.env.CHROME_BIN||["google-chrome","google-chrome-stable","chromium","chromium-browser"].find(name=>spawnSync(name,["--version"],{stdio:"ignore"}).status===0);
assert(chrome,"A Chrome/Chromium executable is required for the responsive browser test.");
await mkdir(outputs,{recursive:true});
const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",".svg":"image/svg+xml",".jpeg":"image/jpeg",".jpg":"image/jpeg",".webp":"image/webp",".png":"image/png",".pdf":"application/pdf"};
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,"http://localhost").pathname;
    const file=resolve(root, "."+(path==="/" ? "/index.html" : path));
    if(!file.startsWith(root+sep))return res.writeHead(403).end();
    const bytes=await readFile(file);res.writeHead(200,{"Content-Type":mime[extname(file)]||"application/octet-stream"});res.end(bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise((resolve,reject)=>server.once("error",reject).listen(0,"127.0.0.1",resolve));
const origin="http://127.0.0.1:"+server.address().port;
const profile=await mkdtemp(join(tmpdir(),"osher-responsive-"));
const browser=spawn(chrome,["--headless=new","--no-sandbox","--disable-gpu","--no-first-run","--disable-dev-shm-usage","--remote-debugging-pipe","--user-data-dir="+profile,"about:blank"],{stdio:["ignore","ignore","pipe","pipe","pipe"]});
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
  const viewports=[{width:320,height:780,mobile:true,theme:"dark"},{width:390,height:844,mobile:true,theme:"dark"},{width:393,height:852,mobile:true,theme:"dark"},{width:1440,height:900,mobile:false,theme:"dark"},{width:1440,height:900,mobile:false,theme:"light"}];
  const results=[];
  for(const {width,height,mobile,theme} of viewports){
    await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile,screenWidth:width,screenHeight:height});
    await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:theme}]});
    await cdp("Page.navigate",{url:origin+"/"});
    let ready=false;
    for(let i=0;i<100;i++){ready=await evaluate('Boolean(document.querySelector("#so-title") && document.querySelector(".career-resume-downloads") && document.documentElement.dataset.theme === "'+theme+'")').catch(()=>false);if(ready)break;await sleep(100);}
    assert(ready,"Portfolio did not render "+width+" "+theme);
    await evaluate("document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))");
    const model=await evaluate(`(()=>{
      const h=document.getElementById('so-title'), hero=document.getElementById('hero'), actions=document.querySelector('.so-hero-actions'), downloads=document.querySelector('.career-resume-downloads');
      const r=hero.getBoundingClientRect(), style=getComputedStyle(h);
      return {viewport:innerWidth,body:document.documentElement.scrollWidth,heroWidth:hero.clientWidth,heroScroll:hero.scrollWidth,headingWidth:h.clientWidth,headingScroll:h.scrollWidth,fontSize:parseFloat(style.fontSize),tracking:parseFloat(style.letterSpacing),lineHeight:parseFloat(style.lineHeight),weight:style.fontWeight,controls:[...actions.children].map(e=>{const b=e.getBoundingClientRect();return {label:e.textContent.trim(),x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,heroRight:r.right,heroLeft:r.left}}),heroPDF:hero.querySelectorAll('a[href$=".pdf"]').length,downloadTitle:downloads.querySelector('h3').textContent,downloadLinks:[...downloads.querySelectorAll('a')].map(a=>({text:a.textContent.trim(),href:a.getAttribute('href'),download:a.hasAttribute('download')})),theme:document.documentElement.dataset.theme};
    })()`);
    const name=width+"-"+theme;
    results.push({width,height,theme,model});
    console.log("MEASURE "+name+": "+JSON.stringify(model));
    await writeFile(join(outputs,name+"-hero.png"),Buffer.from((await cdp("Page.captureScreenshot",{format:"png"})).data,"base64"));
    await writeFile(join(outputs,"layout-results.json"),JSON.stringify(results,null,2)+"\n");
    assert.equal(model.viewport,width);
    assert.equal(model.theme,theme);
    assert(model.heroScroll<=model.heroWidth+1,"Hero horizontal overflow");
    assert(model.headingScroll<=model.headingWidth+1,"Heading horizontal overflow");
    assert(model.tracking/model.fontSize>=-0.04,"Heading tracking too tight");
    assert(model.lineHeight/model.fontSize>=1.1,"Heading line height too compact");
    assert.equal(model.controls.length,3);
    for(const control of model.controls){assert(control.height>=47);assert(control.x>=control.heroLeft-1&&control.right<=control.heroRight+1,"Hero action exceeds card");}
    if(mobile){assert(Math.abs(model.controls[1].width-model.controls[2].width)<1,"Uneven secondary actions");assert(Math.abs(model.controls[1].height-model.controls[2].height)<1);assert(Math.abs(model.controls[1].y-model.controls[2].y)<1,"Secondary actions do not share a row");}
    else{assert(model.controls.every(c=>Math.abs(c.y-model.controls[0].y)<1),"Desktop controls did not align");}
    assert.equal(model.heroPDF,0);
    assert.equal(model.downloadTitle,"Résumé downloads");
    assert.deepEqual(model.downloadLinks,[{text:"English PDF",href:"/cv/shalev-osher.pdf",download:true},{text:"Hebrew PDF",href:"/cv/shalev-osher-he.pdf",download:true}]);
    if(width===390){await evaluate("document.querySelector('.career-resume-downloads').scrollIntoView({block:'center',behavior:'instant'})");await evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");await writeFile(join(outputs,name+"-resume.png"),Buffer.from((await cdp("Page.captureScreenshot",{format:"png"})).data,"base64"));}
    console.log("PASS "+name);
  }
  await writeFile(join(outputs,"layout-results.json"),JSON.stringify(results,null,2)+"\n");
}finally{
  browser.kill("SIGTERM");
  server.close();
  await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:250}).catch(()=>{});
}
