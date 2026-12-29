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
  const viewports=["dark","light"].flatMap(theme=>[{width:320,height:780,mobile:true,theme},{width:390,height:844,mobile:true,theme},{width:393,height:852,mobile:true,theme},{width:1440,height:900,mobile:false,theme}]);
  const results=[];
  const labResults=[],paletteResults=[];
  const settle=()=>evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const key=async (key,windowsVirtualKeyCode)=>{await cdp("Input.dispatchKeyEvent",{type:"keyDown",key,code:key,windowsVirtualKeyCode});await cdp("Input.dispatchKeyEvent",{type:"keyUp",key,code:key,windowsVirtualKeyCode});};
  const stepNames=[["Ticket","SIP trace","Configuration"],["Ticket","Delivery log","Configuration"],["Ticket","Monitoring","Query plan"],["Ticket","Resolver test","Change record"],["Ticket","Health check","Change record"],["Ticket","Disk usage","Retention policy"]];
  function paletteCheckExpression(){return `(()=>{
    const d=document.querySelector('.so-command-dialog'),root=document.querySelector('.so-site'),selected=d.querySelector('[cmdk-item][data-selected=true]'), input=d.querySelector('[cmdk-input]'), list=d.querySelector('[cmdk-list]');
    const r=d.getBoundingClientRect(), css=getComputedStyle(d), st=getComputedStyle(selected), siteStyle=getComputedStyle(root);
    const probe=document.createElement('span');probe.style.backgroundColor='color-mix(in srgb,var(--blue) 16%,var(--paper))';d.append(probe);const expected=getComputedStyle(probe).backgroundColor;probe.remove();
    const can=document.createElement('canvas');can.width=can.height=1;const ctx=can.getContext('2d');
    const rgb=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3);};
    const lum=color=>rgb(color).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
    return {selected:selected.textContent.trim(),background:css.backgroundColor,expectedBackground:siteStyle.backgroundColor,foreground:css.color,expectedForeground:siteStyle.color,selectedBackground:st.backgroundColor,expectedSelected:expected,selectedText:st.color,selectedBorder:st.borderTopColor,expectedBorder:siteStyle.getPropertyValue('--blue').trim(),contrast:ratio(st.color,st.backgroundColor),inputSize:parseFloat(getComputedStyle(input).fontSize),closeBackground:getComputedStyle(d.querySelector(":scope > button")).backgroundColor,bounds:{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height},viewport:{width:innerWidth,height:innerHeight},listScroll:list.scrollWidth,listWidth:list.clientWidth};
  })()`;}
  function checkPalette(p){
    assert.equal(p.background,p.expectedBackground,"Search dialog does not use the site background");
    assert.equal(p.foreground,p.expectedForeground,"Search dialog does not use site foreground");
    assert.equal(p.selectedBackground,p.expectedSelected,"Search selection does not use portfolio blue tint");
    assert.equal(p.selectedText,p.expectedForeground,"Search selection text does not use site foreground");
    assert(p.contrast>=4.5,"Search selection text fails contrast");
    assert(p.inputSize>=16,"Mobile input text too small");
    assert.equal(p.closeBackground,"rgba(0, 0, 0, 0)","Search close button uses a foreign theme accent");
    assert(p.bounds.x>=-1&&p.bounds.right<=p.viewport.width+1&&p.bounds.y>=-1&&p.bounds.bottom<=p.viewport.height+1,"Search dialog exceeds the viewport");
    assert(p.listScroll<=p.listWidth+1,"Search list has horizontal clipping");
    if(p.viewport.width<=680)assert(p.bounds.x>=10&&p.bounds.right<=p.viewport.width-10,"Mobile Search needs side margins");
  }
  const auditResults=[],controlAudits=[];
  // Additional read-only controls audit: inspect current state without activating
  // any external links, form submissions or production actions. Focus is moved
  // using keyboard modality and native focus; all state is local to the test.
  async function auditControls(name,state,scope){
    await key("Tab",9);
    const inspected=await evaluate(`(()=> {
      const root=document.querySelector(${JSON.stringify(scope)});
      if(!root)return {controls:[],missingScope:true};
      const selector='button,summary,a[href],[role=button],[role=option],input[type=checkbox],input[type=radio],select';
      const controls=[...root.querySelectorAll(selector)].filter(e=>{
        const r=e.getBoundingClientRect();const cs=getComputedStyle(e);
        const closed=e.closest('details:not([open])');
        if(closed&&e!==closed.querySelector(':scope > summary')&&!closed.querySelector(':scope > summary')?.contains(e))return false;
        return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none'&&
          !e.closest('[inert],[aria-hidden=true]')&&!e.matches('.so-skip');
      });
      const results=[];
      for(const e of controls){
        const hitTarget=e.matches('input[type=radio],input[type=checkbox]')&&e.closest('label')?e.closest('label'):e;
        hitTarget.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
        const r=hitTarget.getBoundingClientRect(),b=e.getBoundingClientRect();
        const original=getComputedStyle(e);const before={outline:original.outline,boxShadow:original.boxShadow,border:original.borderColor};
        const disabled=e.disabled||e.getAttribute('aria-disabled')==='true';let focus=null;
        if(!disabled&&e.tabIndex>=0){
          e.focus({preventScroll:true});
          const cs=getComputedStyle(e);
          focus={active:document.activeElement===e,focusVisible:e.matches(':focus-visible'),
            outlineWidth:parseFloat(cs.outlineWidth),outlineStyle:cs.outlineStyle,
            indicatorChanged:before.outline!==cs.outline||before.boxShadow!==cs.boxShadow||before.border!==cs.borderColor};
        }
        const centerInViewport=r.x+r.width/2>=0&&r.x+r.width/2<innerWidth&&r.y+r.height/2>=0&&r.y+r.height/2<innerHeight;
        const h=centerInViewport?document.elementFromPoint(r.x+r.width/2,r.y+r.height/2):null;
        const hitsCenter=h===hitTarget||hitTarget.contains(h);
        const label=(e.getAttribute('aria-label')||e.innerText||e.getAttribute('title')||e.name||e.tagName).trim().replace(/\s+/g,' ').slice(0,90);
        results.push({label,tag:e.tagName,disabled,role:e.getAttribute('role'),width:+r.width.toFixed(2),height:+r.height.toFixed(2),left:+r.left.toFixed(2),right:+r.right.toFixed(2),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,focus,centerInViewport,hitsCenter});
      }
      return {controls:results,viewportWidth:innerWidth};
    })()`);
    if(state==="page-header"||state==="expanded navigation and appearance"){
      for(const c of inspected.controls.filter(c=>["Work","Appearance"].includes(c.label))){
        assert(c.width>=43.5&&c.height>=43.5,"Header target below 44px: "+name+" "+c.label+" "+c.width+"×"+c.height);
        assert(c.left>=-1&&c.right<=inspected.viewportWidth+1,"Header target outside viewport");
        assert(c.hitsCenter&&c.centerInViewport,"Header target obscured: "+name+" "+c.label);
      }
    }
    controlAudits.push({name,state,...inspected});
    await writeFile(join(outputs,"button-audit-results.json"),JSON.stringify(controlAudits,null,2)+"\n");
    console.log("BUTTON AUDIT "+name+" "+state+": "+JSON.stringify(inspected));
  }
  async function scrollTo(selector){await evaluate("document.querySelector("+JSON.stringify(selector)+").scrollIntoView({block:'start',behavior:'instant'})");await settle();}
  async function click(selector){
    await evaluate("document.querySelector("+JSON.stringify(selector)+").scrollIntoView({block:'center',behavior:'instant'})");await settle();
    const point=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:e.contains(document.elementFromPoint(x,y))}})()`);
    assert(point.hit,"Control hit target obstructed: "+selector);
    await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:point.x,y:point.y});
    await cdp("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,x:point.x,y:point.y});
    await cdp("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,x:point.x,y:point.y});
    await settle();
  }
  async function select(selector,value){await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));})()`);await settle();}
  async function enter(selector,value){await evaluate("document.querySelector("+JSON.stringify(selector)+").focus()");await cdp("Input.insertText",{text:value});await settle();}
  async function shot(filename){await writeFile(join(outputs,filename+".png"),Buffer.from((await cdp("Page.captureScreenshot",{format:"png"})).data,"base64"));}
  const compactResults=[];
  async function compactGroup(name,group,selector,expectedCount,minSharing=false){
    const result=await evaluate(`(()=> {
      const root=document.querySelector(${JSON.stringify(group)}),cs=getComputedStyle(root);
      const nodes=[...root.querySelectorAll(${JSON.stringify(selector)})];
      const r=root.getBoundingClientRect(),gap=parseFloat(cs.columnGap)||0;
      const sizes=nodes.map(e=>{
        const b=e.getBoundingClientRect(),style=getComputedStyle(e),scroll=e.scrollWidth,client=e.clientWidth,grow=style.flexGrow;
        const clone=e.cloneNode(true);
        clone.removeAttribute('id');clone.setAttribute('aria-hidden','true');
        Object.assign(clone.style,{position:'absolute',width:'max-content',maxWidth:'none',minWidth:'0',visibility:'hidden',flex:'none'});
        e.parentElement.append(clone);const intrinsic=clone.getBoundingClientRect().width;clone.remove();
        return {label:(e.getAttribute('aria-label')||e.innerText).trim(),x:b.x,y:b.y,right:b.right,bottom:b.bottom,w:b.width,h:b.height,intrinsic,scroll,client,grow};
      });
      const rows=[];
      for(const b of sizes){let row=rows.find(row=>Math.abs(row.y-b.y)<2);if(!row){row={y:b.y,count:0};rows.push(row)}row.count++}
      return {display:cs.display,wrap:cs.flexWrap,groupWidth:r.width,left:r.left,right:r.right,scroll:root.scrollWidth,client:root.clientWidth,gap,rows,sizes};
    })()`);
    assert.equal(result.sizes.length,expectedCount,group+" control count");
    assert(["flex","inline-flex"].includes(result.display)&&result.wrap==="wrap",group+" must wrap intrinsic actions");
    assert(result.scroll<=result.client+2,group+" group scroll overflow");
    for(const b of result.sizes){
      assert(b.w>=43.5&&b.h>=43.5,group+" undersized "+b.label);
      assert(b.x>=result.left-1&&b.right<=result.right+1,group+" out of bounds "+b.label);
      assert(b.scroll<=b.client+2,group+" clipped label "+b.label);
      assert(b.w<=Math.max(44,b.intrinsic)+1.5,group+" stretched "+b.label+" "+b.w+" vs "+b.intrinsic);
    }
    if(minSharing&&expectedCount>1)assert(result.rows.some(r=>r.count>1),group+" did not share row");
    compactResults.push({name,group,...result});
    await writeFile(join(outputs,"compact-groups.json"),JSON.stringify(compactResults,null,2)+"\n");
    console.log("COMPACT GROUP "+name+" "+group+": "+JSON.stringify(result));
  }
  async function inspectModal(selector){
    return evaluate(`(()=>{
      const d=document.querySelector(${JSON.stringify(selector)}), site=document.querySelector(".so-site"), close=d.querySelector(':scope > button'), title=d.querySelector('h2');
      const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
      const style=getComputedStyle(d), cs=getComputedStyle(close), box=rect(d), cb=rect(close), tb=rect(title);
      return {bounds:box,scrollWidth:d.scrollWidth,clientWidth:d.clientWidth,scrollHeight:d.scrollHeight,clientHeight:d.clientHeight,background:style.backgroundColor,foreground:style.color,siteBackground:getComputedStyle(site).backgroundColor,siteForeground:getComputedStyle(site).color,closeBackground:cs.backgroundColor,closeForeground:cs.color,close:cb,title:tb,titleOverlapsClose:tb.x<cb.right&&tb.right>cb.x&&tb.y<cb.bottom&&tb.bottom>cb.y,viewport:{width:innerWidth,height:innerHeight}};
    })()`);
  }
  async function auditPortfolio({width,height,mobile,theme},name){
    const entry={width,height,theme,sections:[],interactions:[],modals:[]};
    // Measure each visible public section, and every rendered interactive target.
    const sections=["#hero","#role-fit","#projects","#lab","#about","#method","#faq","#work-samples","#skill-directory","#experience","#education","#contact",".so-footer"];
    for(const selector of sections){
      await scrollTo(selector);
      if(mobile||width===1440)await shot(name+"-audit-"+selector.replace(/^[#.]/,""));
      const section=await evaluate(`(()=>{
        const node=document.querySelector(${JSON.stringify(selector)}),r=node.getBoundingClientRect();
        const targets=[...node.querySelectorAll('a[href],button,input,select,textarea,summary')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.disabled&&!(e.matches('input[type=checkbox],input[type=radio]')&&e.closest('label'))).map(e=>{
          const b=e.getBoundingClientRect();return {tag:e.tagName,text:(e.getAttribute('aria-label')||e.textContent||e.getAttribute('placeholder')||e.name||'').trim().slice(0,90),height:+b.height.toFixed(2),width:+b.width.toFixed(2),left:+b.x.toFixed(2),right:+b.right.toFixed(2)};
        });
        return {selector:node.id||node.className,viewport:innerWidth,pageScroll:document.documentElement.scrollWidth,width:node.clientWidth,scroll:node.scrollWidth,lowTargets:targets.filter(e=>e.height<43.5||e.width<43.5),outside:targets.filter(e=>e.left<-1||e.right>innerWidth+1)};
      })()`);
      entry.sections.push(section);
      assert(section.pageScroll<=width+1 && section.scroll<=section.width+1 && !section.outside.length, name+" overflow in "+selector+": "+JSON.stringify(section));
      assert(!section.lowTargets.length,name+" undersized targets in "+selector+": "+JSON.stringify(section.lowTargets));
    }
    assert(await evaluate("document.getElementById('experience').compareDocumentPosition(document.getElementById('role-fit')) & Node.DOCUMENT_POSITION_FOLLOWING"),"Career should precede advanced evidence");
    await click(".so-brief-disclosure > summary");await click(".so-career-disclosure > summary");
    await compactGroup(name,".so-hero-actions",":scope > a,:scope > button",3,true);
    await compactGroup(name,".so-role-options",":scope > button",4,true);
    await compactGroup(name,".so-brief-actions",":scope > button",5,true);
    await compactGroup(name,".so-method-grid ol","li>button",4,mobile);
    await compactGroup(name,".career-experience-actions",":scope > button",2,true);
    await compactGroup(name,".career-resume-downloads>div",":scope > a",4,true);
    await compactGroup(name,".so-contact-actions",":scope > button",3,true);
    await auditControls(name,"page-header",".so-header");
    await auditControls(name,"page-main",".so-site main");
    await auditControls(name,"page-footer",".so-footer");
    // Recruiter role/filter/save path, using the page’s actual controls (no network).
    await scrollTo("#role-fit");
    await click('[aria-label="Target role"] button:nth-child(2)');
    await click(".so-evidence-disclosure > summary");
    await click('.so-evidence-tools input[type="checkbox"]');
    assert(await evaluate("document.querySelector('.so-result-count').textContent.includes('6 of 12')"),"Role relevance filter failed");
    await enter('.so-evidence-tools input[type="search"]',"Windows");
    assert.equal(await evaluate("document.querySelectorAll('.so-evidence-grid article').length"),1,"Evidence search failed");
    await click(".so-evidence-top button");
    assert(await evaluate("document.querySelector('.so-recruiter-brief').textContent.includes('Selected evidence')"));
    await shot(name+"-audit-evidence");
    await compactGroup(name,".so-brief-actions",":scope > button",7,true);
    await auditControls(name,"recruiter brief",".so-recruiter-brief");
    await evaluate("[...document.querySelectorAll('.so-evidence-tools button')].find(b=>b.textContent.includes('Reset filters')).click()");
    await settle();
    await evaluate("[...document.querySelectorAll('.so-brief-actions button')].find(b=>b.textContent.includes('Clear saved')).click()");
    await settle();
    entry.interactions.push("Recruiter role, search, save and reset");
    await scrollTo("#projects");await click(".so-project-disclosure > summary");
    await evaluate("[...document.querySelectorAll('.so-project-filters button')].find(b=>b.textContent==='AI').click()");await settle();
    assert.equal(await evaluate("document.querySelectorAll('#projects article').length"),1);
    await evaluate("[...document.querySelectorAll('.so-project-filters button')].find(b=>b.textContent.includes('Clear project filters')).click()");await settle();
    assert.equal(await evaluate("document.querySelectorAll('#projects article').length"),5);
    entry.interactions.push("Project category and clear");
    await scrollTo("#method");await click(".so-method-grid li:nth-child(3) button");
    assert(await evaluate("document.querySelector('.so-method-output').textContent.includes('reviewable change')"));
    await scrollTo("#faq");await click(".so-faq-grid details:first-child summary");
    assert(await evaluate("document.querySelector('.so-faq-grid details:first-child').open"));
    await click(".so-faq-grid details:first-child summary");
    entry.interactions.push("Method and FAQ");
    await scrollTo("#work-samples");await click(".so-sample-disclosure > summary");
    await select("#work-samples select","Application support");
    assert.equal(await evaluate("document.querySelectorAll('.so-sample-tabs button').length"),2);
    await click(".so-sample-tabs button:nth-child(2)");
    assert(await evaluate("document.querySelector('#sample-title').textContent.includes('SQL')"));
    await click("#work-samples .so-export-disclosure > summary");
    await compactGroup(name,".so-sample-actions",":scope > button",4,true);
    await auditControls(name,"synthetic sample workspace","#work-samples");
    await click("#work-samples .so-sample-controls button");
    assert.equal(await evaluate("document.querySelectorAll('.so-sample-tabs button').length"),8);
    entry.interactions.push("Synthetic work sample selection, area filter and reset");
    await scrollTo("#skill-directory");await click(".so-skill-disclosure > summary");
    await select("#skill-directory .so-skill-controls label:nth-child(3) select","Credential");
    assert.equal(await evaluate("document.querySelectorAll('.so-skill-list li').length"),3);
    await enter("#skill-directory input[type=search]","Windows");
    assert.equal(await evaluate("document.querySelectorAll('.so-skill-list li').length"),1);
    await click("#skill-directory .so-export-disclosure > summary");
    await compactGroup(name,".so-skill-actions",":scope > button",3,true);
    await click("#skill-directory .so-skill-controls button");
    assert.equal(await evaluate("document.querySelectorAll('.so-skill-list li').length"),15);
    entry.interactions.push("Skill index evidence and keyword filtering/reset");
    await scrollTo("#experience");await select("#experience select","Voicenter");
    assert.equal(await evaluate("document.querySelectorAll('#experience .career-role').length"),3);
    await evaluate("[...document.querySelectorAll('#experience button')].find(b=>b.textContent.includes('Expand visible')).click()");await settle();
    assert.equal(await evaluate("document.querySelectorAll('#experience .career-role[open]').length"),3);
    await evaluate("[...document.querySelectorAll('#experience button')].find(b=>b.textContent.includes('Collapse all')).click()");await settle();
    assert.equal(await evaluate("document.querySelectorAll('#experience .career-role[open]').length"),0);
    await select("#experience select","All");
    entry.interactions.push("Career filter and expansion");
    await scrollTo("#contact");
    await enter('#contact input[name="name"]',"QA Tester");await enter('#contact input[name="email"]',"qa@example.invalid");await enter('#contact textarea',"Synthetic portfolio QA enquiry");
    await click('#contact button[aria-label="Preview draft"]');
    assert(await evaluate("document.querySelector('.so-draft-preview').textContent.includes('Synthetic portfolio QA enquiry')"));
    await shot(name+"-audit-contact-preview");
    await auditControls(name,"contact preview",".so-draft-preview");
    await click('#contact button[aria-label="Clear form"]');
    assert.equal(await evaluate("document.querySelector('#contact input[name=name]').value"),"");
    entry.interactions.push("Contact draft preview/reset (no send)");
    // Menu and appearance: System must follow emulated theme, explicit switch must return.
    if(mobile){await click("#so-menu-toggle");assert(await evaluate("document.querySelector('#so-navigation').classList.contains('is-open')"));await shot(name+"-audit-menu");}
    await click(".so-appearance summary");await shot(name+"-audit-appearance");
    if(mobile)await compactGroup(name,".so-nav.is-open",":scope > a",5,true);
    await auditControls(name,"expanded navigation and appearance","#so-navigation");
    const other=theme==="dark"?"light":"dark";
    await select("#so-theme-picker",other);assert.equal(await evaluate("document.documentElement.dataset.theme"),other);
    await select("#so-theme-picker","system");assert.equal(await evaluate("document.documentElement.dataset.theme"),theme);
    await click(".so-appearance summary");
    if(mobile){await click("#so-menu-toggle");assert(!await evaluate("document.querySelector('#so-navigation').classList.contains('is-open')"));}
    entry.interactions.push("Mobile navigation and explicit/System theme");
    // Resume and credentials, both portal dialogs — inspect rather than assume global theme.
    await scrollTo("#hero");await click(".so-hero-actions button");await sleep(250);await settle();
    const assertModal=(m,label)=>{
      assert(m.close.width>=44&&m.close.height>=44,label+" undersized close target");
      assert(!m.titleOverlapsClose,label+" title intersects close");
      assert(m.bounds.x>=10&&m.bounds.right<=width-10,label+" viewport gutters missing");
      assert(m.scrollWidth<=m.clientWidth+1,label+" horizontal overflow");
      assert.equal(m.closeForeground,m.siteForeground,label+" close does not use site foreground");
    };
    const resume=await inspectModal(".so-resume");entry.modals.push({name:"resume",...resume});assertModal(resume,"Résumé");await shot(name+"-audit-resume-en");
    assert.equal(await evaluate("document.querySelector('.so-resume a[href$=\".pdf\"]').getAttribute('href')"),"/cv/shalev-osher.pdf");
    await click(".so-resume-languages button[lang=he]");await shot(name+"-audit-resume-he");
    assert.equal(await evaluate("document.querySelector('.so-resume a[href$=\".pdf\"]').getAttribute('href')"),"/cv/shalev-osher-he.pdf");
    assert(await evaluate("document.querySelector('.so-resume a[href*=\".docx\"]').hasAttribute('download')"));
    await auditControls(name,"resume dialog",".so-resume");
    await click(".so-resume-languages button[lang=en]");
    await key("Escape",27);
    for(let attempt=0;attempt<40&&await evaluate("Boolean(document.querySelector('.so-resume'))");attempt++)await sleep(50);
    assert(!await evaluate("Boolean(document.querySelector('.so-resume'))"),"Résumé did not close via Escape");
    await scrollTo("#education");await click(".career-certificate-preview");await sleep(250);await settle();
    const cert=await inspectModal(".career-certificate-dialog");entry.modals.push({name:"credential",...cert});assertModal(cert,"Certificate");await shot(name+"-audit-certificate");
    assert(await evaluate("document.querySelector('.career-certificate-dialog img').getAttribute('alt').length>0"));
    await auditControls(name,"certificate dialog",".career-certificate-dialog");
    await key("Escape",27);
    for(let attempt=0;attempt<40&&await evaluate("Boolean(document.querySelector('.career-certificate-dialog'))");attempt++)await sleep(50);
    assert(!await evaluate("Boolean(document.querySelector('.career-certificate-dialog'))"),"Certificate did not close via Escape");
    entry.interactions.push("Bilingual résumé and credential dialogs/Escape");
    if(width===320){
      // Reading preferences must affect portal dialogs and remain usable at the narrowest viewport.
      if(mobile)await click("#so-menu-toggle");
      await click(".so-appearance summary");
      for(let n=1;n<=3;n++)await click(".so-preferences fieldset label:nth-of-type("+n+")");
      await click(".so-appearance summary");
      if(mobile)await click("#so-menu-toggle");
      assert(await evaluate("document.documentElement.dataset.portfolioContrast==='high'&&document.documentElement.dataset.portfolioText==='large'&&document.documentElement.dataset.portfolioMotion==='reduced'"));
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#contact .so-label')).color"),"rgb(255, 255, 255)","Contact label lost stronger contrast");
      assert.equal(await evaluate("document.documentElement.scrollWidth"),width,"Reading preferences caused horizontal overflow");
      await click(".so-hero-actions button");
      await settle();
      const preferred=await evaluate("(()=>{const e=document.querySelector('.so-resume'),cs=getComputedStyle(e);return {background:cs.backgroundColor,animation:cs.animationName,width:e.clientWidth,scroll:e.scrollWidth}})()");
      assert.equal(preferred.background,theme==="dark"?"rgb(8, 11, 16)":"rgb(255, 255, 255)","Résumé portal did not adopt stronger contrast");
      assert.equal(preferred.animation,"none","Reduced motion did not disable portal animation");
      assert(preferred.scroll<=preferred.width+1,"Large-reading résumé portal overflows");
      await key("Escape",27);
      for(let attempt=0;attempt<40&&await evaluate("Boolean(document.querySelector('.so-resume'))");attempt++)await sleep(50);
      assert(!await evaluate("Boolean(document.querySelector('.so-resume'))"));
      if(mobile)await click("#so-menu-toggle");
      await click(".so-appearance summary");
      await click(".so-preferences fieldset button");
      await click(".so-appearance summary");
      if(mobile)await click("#so-menu-toggle");
      assert(await evaluate("document.documentElement.dataset.portfolioContrast==='standard'&&document.documentElement.dataset.portfolioText==='standard'&&document.documentElement.dataset.portfolioMotion==='system'"));
      entry.interactions.push("Narrow high-contrast, larger-text and reduced-motion portal checks");
    }

    auditResults.push(entry);await writeFile(join(outputs,"full-audit-results.json"),JSON.stringify(auditResults,null,2)+"\n");
    console.log("FULL AUDIT "+name+": "+JSON.stringify(entry));
  }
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
    if(mobile){assert(model.controls.some((a,i)=>model.controls.some((b,j)=>i!==j&&Math.abs(a.y-b.y)<2)),"No hero actions share a row");}
    else{assert(model.controls.every(c=>Math.abs(c.y-model.controls[0].y)<1),"Desktop controls did not align");}
    assert.equal(model.heroPDF,0);
    assert.equal(model.downloadTitle,"Résumé downloads");
    assert.deepEqual(model.downloadLinks,[{text:"English PDF",href:"/cv/shalev-osher.pdf",download:true},{text:"Hebrew PDF",href:"/cv/shalev-osher-he.pdf",download:true},{text:"English Word",href:"/cv/shalev-osher.docx",download:true},{text:"Hebrew Word",href:"/cv/shalev-osher-he.docx?v=rtl2",download:true}]);
    if(width===390){await evaluate("document.querySelector('.career-resume-downloads').scrollIntoView({block:'center',behavior:'instant'})");await evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");await writeFile(join(outputs,name+"-resume.png"),Buffer.from((await cdp("Page.captureScreenshot",{format:"png"})).data,"base64"));}
    console.log("PASS "+name);
    assert.equal(await evaluate("document.querySelectorAll('.so-disclosure[open]').length"),0,"Secondary controls must be closed on first visit");
    await click(".so-lab-disclosure > summary");
    for(let scenario=0;scenario<stepNames.length;scenario++){
      await evaluate(`(()=>{const s=document.querySelector('#lab select');s.value=${scenario};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await settle();
      await evaluate("document.querySelector('.so-lab-stages').scrollIntoView({block:'center',behavior:'instant'})");
      await settle();
      const measureLab=()=>evaluate(`(()=>{
        const lab=document.querySelector('#lab .so-lab-card'),top=document.querySelector('.so-back-top'),next=[...lab.querySelectorAll('button')].find(b=>b.textContent.includes('Next evidence'));
        const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
        return {viewport:innerWidth,cardWidth:lab.clientWidth,cardScroll:lab.scrollWidth,topPosition:top?getComputedStyle(top).position:null,topInFooter:Boolean(top?.closest('footer')),next:next?rect(next):null,steps:[...lab.querySelectorAll('.so-lab-stages button')].map(b=>{const label=[...b.querySelectorAll('.so-step-full,.so-step-compact,.so-step-tiny')].find(e=>getComputedStyle(e).display!=='none');const range=document.createRange();range.selectNodeContents(label);const reviewed=b.querySelector('.so-lab-seen');return {name:b.getAttribute('aria-label'),label:label.textContent.trim(),rect:rect(b),labelRect:rect(label),lineHeight:parseFloat(getComputedStyle(label).lineHeight),client:b.clientWidth,scroll:b.scrollWidth,reviewed:reviewed?rect(reviewed):null}})};
      })()`);
      const initial=await measureLab();
      if(mobile){await writeFile(join(outputs,name+"-lab-"+(scenario+1)+".png"),Buffer.from((await cdp("Page.captureScreenshot",{format:"png"})).data,"base64"));}
      function checkLab(model,reviewedAll){
        assert.equal(model.steps.length,3);
        assert(model.cardScroll<=model.cardWidth+1,"Lab card horizontally overflows");
        if(mobile){assert.equal(model.topPosition,"static","Mobile Top must never float over lab controls");assert(model.topInFooter);}
        for(let n=0;n<3;n++){
          const b=model.steps[n],first=model.steps[0];
          assert.equal(b.name,(n+1)+". "+stepNames[scenario][n]+(reviewedAll||n===0?", reviewed":""));
          assert(b.rect.height>=44,"Lab tap target below 44px");
          assert(Math.abs(b.rect.height-first.rect.height)<1&&Math.abs(b.rect.y-first.rect.y)<1,"Lab controls must be aligned on one row");
          assert(b.labelRect.height<=b.lineHeight+1,"Lab label wraps");
          assert(b.scroll<=b.client+1&&b.labelRect.x>=b.rect.x-1&&b.labelRect.right<=b.rect.right+1,"Lab label clipped");
          if(b.reviewed)assert(b.reviewed.right<=b.rect.right+1,"Reviewed mark clipped");
        }
      }
      labResults.push({width,theme,scenario,initial});
      console.log("LAB MEASURE "+name+" scenario "+(scenario+1)+": "+JSON.stringify(initial));
      checkLab(initial,false);
      await compactGroup(name,".so-lab-stages","li>button",3,true);
      await compactGroup(name,".so-lab-navigation",":scope > button",1,false);
      // Verify the Next evidence target is actually hit-testable, not covered by Top or the header.
      await evaluate(`(()=>{const b=[...document.querySelectorAll('#lab button')].find(b=>b.textContent.includes('Next evidence'));b.scrollIntoView({block:'center',behavior:'instant'});})()`);
      await settle();
      const nextHit=await evaluate(`(()=>{const b=[...document.querySelectorAll('#lab button')].find(b=>b.textContent.includes('Next evidence'));const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`);
      assert(nextHit,"Next evidence is obstructed");
      await click('#lab button[aria-label="Next evidence"]');
      assert(await evaluate("document.querySelector('#lab .so-lab-stage-count').textContent.includes('Evidence 2 of 3')"));
      await compactGroup(name,".so-lab-navigation",":scope > button",2,true);
      await click('#lab button[aria-label="Previous evidence"]');
      assert(await evaluate("document.querySelector('#lab .so-lab-stage-count').textContent.includes('Evidence 1 of 3')"));
      await click('.so-lab-stages li:nth-child(2) button');
      await click('.so-lab-stages li:nth-child(3) button');
      const reviewed=await measureLab();checkLab(reviewed,true);labResults.at(-1).reviewed=reviewed;
      assert(reviewed.steps.every((b,i)=>Math.abs(b.rect.width-initial.steps[i].rect.width)<1),"Reviewed mark shifted compact stage width");
      await auditControls(name,"lab reviewed scenario "+(scenario+1),".so-lab-card");
      await writeFile(join(outputs,"lab-results.json"),JSON.stringify(labResults,null,2)+"\n");
      console.log("LAB PASS "+name+" scenario "+(scenario+1));
    }
    // Open the actual Search control and ensure command keyboard navigation still changes selection.
    await evaluate("document.querySelector('.so-search-button').click()");
    await sleep(250);await settle();
    const first=await evaluate("document.querySelector('.so-command-dialog [cmdk-item][data-selected=true]').textContent.trim()");
    await key("ArrowDown",40);await settle();
    const moved=await evaluate("document.querySelector('.so-command-dialog [cmdk-item][data-selected=true]').textContent.trim()");
    assert.notEqual(moved,first,"Search keyboard navigation did not move selection");
    await cdp("Input.insertText",{text:"Troubleshooting method"});await settle();
    const palette=await evaluate(paletteCheckExpression());
    assert.equal(palette.selected,"Troubleshooting method");
    paletteResults.push({width,theme,palette});
    console.log("PALETTE MEASURE "+name+": "+JSON.stringify(palette));
    await writeFile(join(outputs,name+"-search.png"),Buffer.from((await cdp("Page.captureScreenshot",{format:"png"})).data,"base64"));
    checkPalette(palette);
    await auditControls(name,"search palette",".so-command-dialog");
    if(width===390){
      // Simulate a short iPhone viewport (e.g. keyboard present), with the dialog still open.
      await cdp("Emulation.setDeviceMetricsOverride",{width,height:430,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:height});await settle();
      const compact=await evaluate(paletteCheckExpression());checkPalette(compact);
      paletteResults.at(-1).shortViewport=compact;
      await writeFile(join(outputs,name+"-search-short.png"),Buffer.from((await cdp("Page.captureScreenshot",{format:"png"})).data,"base64"));
      await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile,screenWidth:width,screenHeight:height});
    }
    await writeFile(join(outputs,"palette-results.json"),JSON.stringify(paletteResults,null,2)+"\n");
    await key("Escape",27);
    for(let attempt=0;attempt<40&&await evaluate("Boolean(document.querySelector('.so-command-dialog'))");attempt++)await sleep(50);
    assert(!await evaluate("Boolean(document.querySelector('.so-command-dialog'))"),"Search Escape did not close the dialog");
    console.log("PALETTE PASS "+name);
    await auditPortfolio({width,height,mobile,theme},name);
  }
  await writeFile(join(outputs,"layout-results.json"),JSON.stringify(results,null,2)+"\n");
}finally{
  browser.kill("SIGTERM");
  server.close();
  await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:250}).catch(()=>{});
}
