// Progressive disclosure: preserve existing nodes, models, handlers and IDs.
// Only the local presentation changes. Core health, warnings and recent events
// remain visible; navigation reveals any enclosing local detail panels.
export function revealDashboardTarget(doc,id){
  const target=doc.getElementById(id);if(!target)return null;
  for(let node=target;node;node=node.parentElement){if(node.tagName==='DETAILS')node.open=true;}
  return target;
}
export function mountSimpleLayout(doc,win){
  const main=doc.getElementById('dashboard-main'),byId=id=>doc.getElementById(id);
  if(!main||byId('advanced-tools'))return;
  const advanced=doc.createElement('details');advanced.id='advanced-tools';advanced.className='advanced-tools';
  const title=doc.createElement('summary'),heading=doc.createElement('span'),hint=doc.createElement('small');
  heading.textContent='Advanced tools';hint.textContent='More evidence, operations and reporting';title.append(heading,hint);advanced.append(title);
  const groups=[
    ['advanced-releases','Releases and interfaces',[byId('private-interfaces'),doc.querySelector('.release-readiness')]],
    ['advanced-evidence','Monitoring and host',[byId('security-heading')?.closest('section'),byId('host-heading')?.closest('section'),byId('host-activity'),byId('traffic-heading')?.closest('section')]],
    ['advanced-analysis','Analytics and reports',[byId('command-center'),byId('operations-insights'),byId('session-changes'),byId('operations-heading')?.closest('section'),byId('reliability-heading')?.closest('section'),byId('reports-heading')?.closest('section')]],
  ];
  const launcher=byId('workspace-nav-open')?.parentElement;if(launcher)advanced.append(launcher);
  for(const [id,label,nodes] of groups){
    const available=nodes.filter(Boolean);if(!available.some(node=>!node.hidden))continue;
    const detail=doc.createElement('details');detail.id=id;detail.className='advanced-group';
    const summary=doc.createElement('summary');summary.textContent=label;detail.append(summary,...available);advanced.append(detail);
  }
  main.append(advanced);
  // Keep search and retained counts visible; put optional filters/presets and
  // history management behind the existing disclosure, preserving every ID.
  const filterBox=doc.querySelector('.log-options'),primary=doc.querySelector('.log-primary');
  if(filterBox&&primary){
    const filterFields=doc.createElement('div');filterFields.className='log-controls secondary-log-fields';
    for(const id of ['event-site','event-range']){const label=byId(id)?.closest('label');if(label)filterFields.append(label);}
    const tools=doc.createElement('div');tools.className='log-display-controls secondary-log-tools';
    for(const id of ['include-routine-page-loads','pinned-events']){const element=byId(id);if(element)tools.append(element);}
    const presets=byId('live-controls');filterBox.querySelector('summary').after(...[presets,filterFields,tools].filter(Boolean));
  }
  function fromHash(){let id;try{id=decodeURIComponent(win.location.hash.slice(1));}catch{return;}if(id)revealDashboardTarget(doc,id);}
  // Native anchor navigation, the mobile menu, and back/forward must expose
  // their destination before scrolling. No unrelated panel is opened.
  doc.addEventListener('click',event=>{const link=event.target.closest?.('a[href^="#"]');if(link?.hash){let id;try{id=decodeURIComponent(link.hash.slice(1));}catch{return;}revealDashboardTarget(doc,id);}},true);
  win.addEventListener('hashchange',fromHash);win.addEventListener('popstate',fromHash);fromHash();
}
