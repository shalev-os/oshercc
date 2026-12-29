import { useState } from "react";
import { CheckCircle2, ChevronRight, ChevronLeft, RotateCcw, BookOpen } from "lucide-react";
import "./troubleshooting-lab.css";

const voiceEvidence = [
  { label: "Ticket", detail: "Outbound calls fail for one office. Inbound calls and other offices work normally." },
  { label: "SIP trace", detail: "INVITE -> 403 Forbidden. The response identifies the originating gateway as unrecognized." },
  { label: "Configuration", detail: "The office migrated to a new WAN address. The gateway allowlist still contains its old address." },
] as const;
const voiceOptions = [
  { label: "Restart every voice server", valid: false, feedback: "The incident is isolated to one office. A broad restart increases impact without addressing the evidence." },
  { label: "Validate the changed gateway address and update the approved allowlist", valid: true, feedback: "Correct. The scope, SIP response and configuration support this targeted, reversible change. Verify the new address with the office, then test a call and keep a rollback path." },
  { label: "Increase bandwidth at every site", valid: false, feedback: "The trace shows an authorization rejection, not a bandwidth or packet-loss symptom." },
] as const;

const scenarios = [
  { title: "01 · Outbound call failure", evidence: voiceEvidence, options: voiceOptions },
  {
    title: "02 · Webhook delivery failure",
    evidence: [
      { label: "Ticket", detail: "An integration stopped receiving order notifications after an application credential rotation. Manual dashboard actions still work." },
      { label: "Delivery log", detail: "Webhook attempts receive HTTP 401 Unauthorized. Requests reach the target; there is no connection timeout." },
      { label: "Configuration", detail: "The integration is still configured with an expired credential. The approved rotation process has a replacement." },
    ],
    options: [
      { label: "Increase all retry rates", valid: false, feedback: "Repeated requests using an invalid credential increase traffic but do not resolve authorization." },
      { label: "Confirm the approved replacement credential and test one event", valid: true, feedback: "Correct. Validate the credential rotation with the integration owner, test a synthetic event, and check successful delivery without logging credentials." },
      { label: "Disable authentication for the integration", valid: false, feedback: "Removing authentication would expose the service and is not a proportionate response to expired credentials." },
    ],
  },
  {
    title: "03 · Slow application report",
    evidence: [
      { label: "Ticket", detail: "A report takes much longer after a new reporting filter was released. Other functions are responsive." },
      { label: "Monitoring", detail: "The report uses a single expensive database query. CPU and network metrics do not indicate a system-wide problem." },
      { label: "Query plan", detail: "The suspected query scans a large table. The new filter prevents the existing index from being used." },
    ],
    options: [
      { label: "Scale the entire server immediately", valid: false, feedback: "The issue is isolated and the query plan offers a specific cause. Scaling may be costly without fixing the underlying regression." },
      { label: "Reproduce the query safely and propose an indexed filter", valid: true, feedback: "Correct. Confirm the plan with representative data in a test environment, compare the query before and after, and coordinate a reversible release." },
      { label: "Delete older production records", valid: false, feedback: "Destructive changes are unnecessary, and production data must not be removed to conceal a query regression." },
    ],
  },
  {
    title: "04 · DNS resolution incident",
    evidence: [
      {label:"Ticket",detail:"One branch cannot open an internal service by hostname. Other offices use it normally."},
      {label:"Resolver test",detail:"The affected branch resolves the hostname to an outdated private address. Other branches receive the expected address."},
      {label:"Change record",detail:"An approved DNS update completed, but the branch resolver retained the previous record beyond its intended cache lifetime."},
    ],
    options:[
      {label:"Change the public DNS for everyone",valid:false,feedback:"The issue is limited to the branch resolver. A global record change is not supported by the evidence."},
      {label:"Validate the approved record and refresh only the affected resolver cache",valid:true,feedback:"Correct. Confirm the expected address and scope, coordinate the cache refresh, then verify lookup and service connectivity from the branch."},
      {label:"Disable DNS validation",valid:false,feedback:"Weakening validation is not a remedy for stale cache data."},
    ],
  },
  {
    title:"05 · Expiring certificate",
    evidence:[
      {label:"Ticket",detail:"A service reports certificate errors following an ordinary renewal window."},
      {label:"Health check",detail:"A read-only TLS handshake shows the old certificate is still being served. The renewed certificate has been staged."},
      {label:"Change record",detail:"The approved deployment notes indicate that the service must reload configuration after renewal."},
    ],
    options:[
      {label:"Tell browsers to ignore certificate warnings",valid:false,feedback:"Ignoring certificate warnings weakens security and does not correct the deployment."},
      {label:"Validate the staged certificate and coordinate a targeted service reload",valid:true,feedback:"Correct. Confirm the chain and expiry without exposing private keys, use the approved reload procedure, and verify the new handshake."},
      {label:"Delete the service certificate directory",valid:false,feedback:"Deleting certificates introduces unnecessary downtime and destroys the rollback path."},
    ],
  },
  {
    title:"06 · Storage alert",
    evidence:[
      {label:"Ticket",detail:"A monitoring alert reports that a log volume is approaching its storage limit. Production traffic still works."},
      {label:"Disk usage",detail:"Read-only inspection finds an unusually large set of rotated application logs."},
      {label:"Retention policy",detail:"The approved policy allows archived logs to be moved according to retention requirements; active files must remain intact."},
    ],
    options:[
      {label:"Delete every file in the log directory",valid:false,feedback:"Unreviewed deletion may destroy audit evidence and active service files."},
      {label:"Confirm retention requirements and review approved archival actions",valid:true,feedback:"Correct. Identify eligible archives, get the relevant owner’s approval, preserve needed records, and monitor free space afterward."},
      {label:"Disable monitoring notifications",valid:false,feedback:"Silencing alerts hides the capacity risk rather than resolving it."},
    ],
  },
] as const;
const shortStepLabels:Record<string,string> = {
  "Configuration":"Config",
  "Delivery log":"Delivery",
  "Monitoring":"Monitor",
  "Query plan":"Query",
  "Resolver test":"DNS",
  "Health check":"TLS",
  "Change record":"Change",
  "Disk usage":"Disk",
  "Retention policy":"Policy",
};
export default function TroubleshootingLab() {
  const [scenarioIndex,setScenarioIndex] = useState(0);
  const [stage, setStage] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [visited,setVisited]=useState<number[]>([0]);
  const [completed,setCompleted]=useState<number[]>([]);
  const [attempts,setAttempts]=useState(0);
  const [showHint,setShowHint]=useState(false);
  function move(index:number){setStage(index);setChoice(null);setVisited(previous=>previous.includes(index)?previous:[...previous,index]);}
  function reset(){setStage(0);setChoice(null);setVisited([0]);setAttempts(0);setShowHint(false);}
  function answer(index:number){setChoice(index);setAttempts(previous=>previous+1);if(options[index].valid)setCompleted(previous=>previous.includes(scenarioIndex)?previous:[...previous,scenarioIndex]);}
  const { title, evidence, options } = scenarios[scenarioIndex];
  const current = evidence[stage];
  return <section id="lab" className="so-lab" aria-labelledby="lab-title">
    <div className="so-wrap so-lab-layout">
      <header>
        <p className="so-label">Interactive case study</p>
        <h2 id="lab-title">Follow the incident.</h2>
        <p>Work through simulated voice, integration, database, DNS, certificate and storage support incidents. Inspect the evidence and choose a proportionate resolution.</p>
        <p className="so-lab-note">Illustrative exercise only. No customer information or live infrastructure access.</p>
        </header>
      <details className="so-disclosure so-lab-disclosure"><summary>Start the interactive case study</summary><div className="so-lab-progress"><BookOpen size={20} aria-hidden="true"/><p>Scenarios completed: <strong>{completed.length}/{scenarios.length}</strong></p><progress value={completed.length} max={scenarios.length} aria-label="Scenarios completed"/></div>
        <button type="button" className="so-secondary" onClick={()=>{setCompleted([]);setScenarioIndex(0);reset();}}>Clear all lab progress</button>{completed.length===scenarios.length&&<p className="so-lab-note">All scenarios completed. Select an incident to practice again.</p>}
      <div className="so-lab-card">
        <div className="so-lab-card-title"><span>Scenario {title}</span><button type="button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Reset</button></div>
        <label>Choose an incident <select aria-label="Choose an incident" value={scenarioIndex} onChange={event => { setScenarioIndex(Number(event.target.value)); reset(); }} style={{display:"block",width:"100%",padding:"8px",minHeight:44,background:"var(--paper)",border:"1px solid var(--line)",borderRadius:4}}>{scenarios.map((scenario,index) => <option key={scenario.title} value={index}>{scenario.title}{completed.includes(index)?" · Completed":""}</option>)}</select></label>
        <ol className="so-lab-stages" aria-label="Investigation steps">{evidence.map((item, index) => {
          const reviewed=visited.includes(index);
          return <li key={item.label}><button type="button" aria-current={index === stage ? "step" : undefined}
            aria-label={`${index+1}. ${item.label}${reviewed ? ", reviewed" : ""}`}
            title={item.label} onClick={() => move(index)}>
            <span className="so-step-full" aria-hidden="true">{index+1}. {item.label}</span>
            <span className="so-step-compact" aria-hidden="true">{index+1}. {shortStepLabels[item.label]??item.label}</span>
            <span className="so-step-tiny" aria-hidden="true">{index+1}. {item.label==="SIP trace"?"SIP":item.label==="Monitoring"?"Mon.":shortStepLabels[item.label]??item.label}</span>
            <span className="so-lab-seen" data-reviewed={reviewed} aria-hidden="true">✓</span>
          </button></li>;
        })}</ol>
        <p className="so-lab-stage-count">Evidence {stage+1} of {evidence.length} · {visited.length} reviewed</p><div className="so-lab-evidence" aria-live="polite"><h3>{current.label}</h3><p>{current.detail}</p></div>
        <div className="so-lab-navigation" role="group" aria-label="Evidence navigation">
          {stage>0&&<button type="button" className="so-secondary" aria-label="Previous evidence" onClick={()=>move(stage-1)}><ChevronLeft size={18} aria-hidden="true"/> <span>Previous<span className="so-lab-nav-detail"> evidence</span></span></button>}
          {stage < evidence.length - 1 && <button type="button" className="so-button" aria-label="Next evidence" onClick={() => move(stage + 1)}><span>Next<span className="so-lab-nav-detail"> evidence</span></span> <ChevronRight size={18} aria-hidden="true" /></button>}
        </div>
        {stage === evidence.length - 1 && <fieldset>
          <legend>What is the best next action?</legend>
          {visited.length<evidence.length&&<p className="so-lab-note">Review every evidence step before choosing an action.</p>}
          <button type="button" className="so-secondary" aria-expanded={showHint} onClick={()=>setShowHint(!showHint)}>{showHint?"Hide hint":"Show hint"}</button>
          {showHint&&<p>Match the remedy to the observed scope and evidence. Prefer a targeted, reversible action to a broad or destructive one.</p>}
          {options.map((option,index) => <label key={option.label}><input type="radio" name="lab-action" checked={choice === index} onChange={() => answer(index)} disabled={visited.length<evidence.length} /> {option.label}</label>)}
          {attempts>0&&<p className="so-lab-stage-count">Attempts in this run: {attempts}</p>}
          {choice !== null && <p className="so-lab-feedback" role="status">{options[choice].valid && <CheckCircle2 size={19} aria-hidden="true" />} {options[choice].feedback}</p>}
          {choice!==null&&options[choice].valid&&completed.length<scenarios.length&&<button type="button" className="so-button" onClick={()=>{let next=(scenarioIndex+1)%scenarios.length;while(completed.includes(next)&&next!==scenarioIndex)next=(next+1)%scenarios.length;setScenarioIndex(next);reset();}}>Next scenario <ChevronRight size={18} aria-hidden="true"/></button>}
        </fieldset>}
      </div></details>
    </div>
  </section>;
}
