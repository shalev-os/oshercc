// Fixed local navigation targets. No arbitrary commands, URLs, data, or server actions.
export const workspaceTargets=[
  ['overview','Overview','Overview'],['attention-heading','Needs attention','Overview'],
  ['command-center','Command center','Overview'],['session-changes','Session changes','Overview'],
  ['private-interfaces','Private interfaces','Overview'],['sites-heading','Sites','Overview'],
  ['event-query','Event search','Evidence'],['security-heading','Security operations','Evidence'],
  ['host-heading','Host health','Evidence'],['traffic-heading','Origin traffic','Evidence'],
  ['operations-triage','Incident triage','Operations'],['operations-release-verification','Release verification','Operations'],
  ['operations-releases','Release history','Operations'],['operations-rollbacks','Rollbacks','Operations'],
  ['operations-queue','CI deferrals','Operations'],['operations-builds','Build performance','Operations'],
  ['operations-traffic','HTTP response breakdown','Operations'],['operations-latency','Origin latency','Operations'],
  ['operations-host','Host resource trends','Operations'],['operations-comparison','Period comparison','Reliability'],
  ['operations-budget','5xx error budget','Reliability'],['operations-pages','Page performance','Reliability'],
  ['operations-codes','Exact HTTP status codes','Reliability'],['operations-slow','Slow requests','Reliability'],
  ['operations-cadence','Release cadence','Reliability'],['operations-failures','Build failure groups','Reliability'],
  ['operations-recurrence','Recurring incidents','Reliability'],['operations-freshness','Telemetry freshness','Reliability'],
  ['report-search','Report search','Evidence'],['improvement-heading','Improvement queue','Overview']
];
const ids=new Set(workspaceTargets.map(row=>row[0]));
const layoutIds=new Set(workspaceTargets.filter(row=>['Operations','Reliability'].includes(row[2])&&row[0]!=='operations-triage').map(row=>row[0]));
export function normalizeWorkspace(raw){
  if(!raw||raw.schema!==1||!Array.isArray(raw.pins)||!(raw.layout===null||Array.isArray(raw.layout)))return null;
  return {schema:1,pins:[...new Set(raw.pins.filter(id=>ids.has(id)))].slice(0,8),layout:raw.layout===null?null:[...new Set(raw.layout.filter(id=>layoutIds.has(id)))]};
}
export function findWorkspaceTargets(query,group,pinnedOnly,pins,available){
  const terms=String(query).toLowerCase().trim().split(/\s+/).filter(Boolean);
  return workspaceTargets.filter(([id,title,section])=>available(id)&&(!group||section===group)&&(!pinnedOnly||pins.includes(id))&&terms.every(term=>`${title} ${section}`.toLowerCase().includes(term)));
}
export function mountWorkspace(doc,win){
  const byId=id=>doc.getElementById(id),dialog=byId('workspace-nav-dialog'),trigger=byId('workspace-nav-open');
  const query=byId('workspace-nav-search'),group=byId('workspace-nav-group'),pinnedOnly=byId('workspace-nav-pinned');
  const list=byId('workspace-nav-results'),status=byId('workspace-nav-status'),recent=byId('workspace-nav-recent');
  const scope=byId('workspace-fold-scope'),layoutStatus=byId('workspace-layout-status');
  const reset=byId('workspace-layout-reset'),undo=byId('workspace-layout-undo');
  const storageKey=`osher-dashboard-workspace-v1:${win.location.hostname}`;
  let pins=[],last=[],pendingTarget=null,undoState=null,savedLayout=null,returnFocus=trigger;
  const available=id=>Boolean(byId(id)&&!byId(id).closest('[hidden]'));
  const detail=id=>byId(id)?.closest('details');
  const layoutEntries=[...layoutIds].filter(id=>detail(id));
  const opened=()=>layoutEntries.filter(id=>detail(id).open);
  const defaults=opened();
  const save=()=>{
    try{win.sessionStorage.setItem(storageKey,JSON.stringify({schema:1,pins,layout:savedLayout}));return true;}catch{return false;}
  };
  try{const saved=normalizeWorkspace(JSON.parse(win.sessionStorage.getItem(storageKey)));if(saved){pins=saved.pins;savedLayout=saved.layout;}}catch{/* session unavailable */}
  function navigate(id){if(!available(id))return;pendingTarget=id;dialog.close();}
  function render(){
    const rows=findWorkspaceTargets(query.value,group.value,pinnedOnly.checked,pins,available);
    list.replaceChildren(...rows.map(([id,title,section])=>{
      const li=doc.createElement('li');const jump=doc.createElement('button');jump.type='button';jump.textContent=title;jump.dataset.workspaceTarget=id;jump.addEventListener('click',()=>navigate(id));
      const badge=doc.createElement('span');badge.textContent=section;
      const pin=doc.createElement('button');pin.type='button';pin.textContent=pins.includes(id)?'Unpin':'Pin';pin.setAttribute('aria-label',`${pin.textContent} ${title}`);pin.setAttribute('aria-pressed',String(pins.includes(id)));pin.dataset.workspacePin=id;
      pin.addEventListener('click',()=>{if(pins.includes(id))pins=pins.filter(x=>x!==id);else if(pins.length<8)pins.push(id);else{status.textContent='Eight navigation pins are already selected.';return;}const persisted=save();render();if(!persisted)status.textContent+=' · Pins available until this page closes';(list.querySelector(`[data-workspace-pin="${id}"]`)||query).focus();});
      li.append(jump,badge,pin);return li;
    }));
    status.textContent=`${rows.length} matching destinations · ${pins.length}/8 pinned`;
    if(!rows.length){const li=doc.createElement('li');li.textContent='No destinations match. Clear or change the filters.';list.append(li);}
    recent.replaceChildren(...last.filter(available).map(id=>{const b=doc.createElement('button');b.type='button';b.textContent=workspaceTargets.find(row=>row[0]===id)[1];b.addEventListener('click',()=>navigate(id));return b;}));
    recent.hidden=!recent.childElementCount;
    updateLayout();
  }
  function updateLayout(){const selected=layoutEntries.filter(id=>!scope.value||workspaceTargets.find(row=>row[0]===id)[2]===scope.value);layoutStatus.textContent=`${selected.filter(id=>detail(id).open).length}/${selected.length} selected panels expanded`;undo.disabled=!undoState;byId('workspace-layout-restore').disabled=!savedLayout;}
  function applyLayout(openIds){undoState=opened();for(const id of layoutEntries)detail(id).open=openIds.includes(id);updateLayout();}
  function fold(open){undoState=opened();for(const id of layoutEntries){if(!scope.value||workspaceTargets.find(row=>row[0]===id)[2]===scope.value)detail(id).open=open;}updateLayout();}
  function show(origin=trigger){if(dialog.open||doc.querySelector('dialog[open]'))return;returnFocus=origin;dialog.showModal();render();query.focus();}
  function restoreFocus(){const target=returnFocus?.isConnected&&!returnFocus.closest?.('[hidden],details:not([open])')&&returnFocus!==doc.body?returnFocus:byId('advanced-tools')?.querySelector('summary')||trigger;target.focus();}
  trigger.addEventListener('click',()=>show(trigger));byId('workspace-nav-close').addEventListener('click',()=>dialog.close());
  win.addEventListener('keydown',event=>{if(event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.key.toLowerCase()==='j'&&!event.repeat&&!event.target?.closest?.('input,textarea,select,[contenteditable]')){event.preventDefault();show(doc.activeElement);}});
  query.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();list.querySelector('[data-workspace-target]')?.click();}});
  for(const control of [query,group,pinnedOnly])control.addEventListener(control===query?'input':'change',render);
  scope.addEventListener('change',updateLayout);byId('workspace-layout-open').addEventListener('click',()=>fold(true));byId('workspace-layout-close').addEventListener('click',()=>fold(false));
  undo.addEventListener('click',()=>{if(!undoState)return;const prior=undoState;undoState=null;for(const id of layoutEntries)detail(id).open=prior.includes(id);updateLayout();});
  reset.addEventListener('click',()=>applyLayout(defaults));
  byId('workspace-layout-save').addEventListener('click',()=>{savedLayout=opened();updateLayout();layoutStatus.textContent+=save()?' · Layout saved for this tab':' · Browser storage unavailable (page only)';});
  byId('workspace-layout-restore').addEventListener('click',()=>{if(savedLayout)applyLayout(savedLayout);});
  dialog.addEventListener('close',()=>{const id=pendingTarget;pendingTarget=null;if(!id){restoreFocus();return;}
    const target=byId(id);if(!target||!available(id)){restoreFocus();return;}let ancestor=target;while(ancestor){if(ancestor.tagName==='DETAILS')ancestor.open=true;ancestor=ancestor.parentElement;}
    last=[id,...last.filter(x=>x!==id)].slice(0,5);if(win.location.hash!==`#${id}`)win.history.pushState(null,'',`#${id}`);win.dispatchEvent(new win.Event('hashchange'));
    if(!target.matches('input,button,a,select,textarea')&&!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1');target.focus({preventScroll:true});target.scrollIntoView({block:'start'});
  });
  render();return{render};
}
