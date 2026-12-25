import { useState } from "react";
import { CheckCircle2, ChevronRight, RotateCcw } from "lucide-react";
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
  }
] as const;
export default function TroubleshootingLab() {
  const [scenarioIndex,setScenarioIndex] = useState(0);
  const [stage, setStage] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const { title, evidence, options } = scenarios[scenarioIndex];
  const current = evidence[stage];
  return <section id="lab" className="so-lab" aria-labelledby="lab-title">
    <div className="so-wrap so-lab-layout">
      <header>
        <p className="so-label">Interactive case study</p>
        <h2 id="lab-title">Follow the incident.</h2>
        <p>Work through simulated voice, integration and database support incidents. Inspect the evidence and choose a proportionate resolution.</p>
        <p className="so-lab-note">Illustrative exercise only. No customer information or live infrastructure access.</p>
      </header>
      <div className="so-lab-card">
        <div className="so-lab-card-title"><span>Scenario {title}</span><button type="button" onClick={() => { setStage(0); setChoice(null); }}><RotateCcw size={16} aria-hidden="true" /> Reset</button></div>
        <label>Choose an incident <select aria-label="Choose an incident" value={scenarioIndex} onChange={event => { setScenarioIndex(Number(event.target.value)); setStage(0); setChoice(null); }} style={{display:"block",width:"100%",padding:"8px",minHeight:44,background:"var(--paper)",border:"1px solid var(--line)",borderRadius:4}}>{scenarios.map((scenario,index) => <option key={scenario.title} value={index}>{scenario.title}</option>)}</select></label>
        <ol className="so-lab-stages" aria-label="Investigation steps">{evidence.map((item, index) => <li key={item.label}><button type="button" aria-current={index === stage ? "step" : undefined} onClick={() => { setStage(index); setChoice(null); }}>{index + 1}. {item.label}</button></li>)}</ol>
        <div className="so-lab-evidence" aria-live="polite"><h3>{current.label}</h3><p>{current.detail}</p></div>
        {stage < evidence.length - 1 ? <button type="button" className="so-button" onClick={() => setStage(stage + 1)}>Next evidence <ChevronRight size={18} aria-hidden="true" /></button> : <fieldset>
          <legend>What is the best next action?</legend>
          {options.map((option,index) => <label key={option.label}><input type="radio" name="lab-action" checked={choice === index} onChange={() => setChoice(index)} /> {option.label}</label>)}
          {choice !== null && <p className="so-lab-feedback" role="status">{options[choice].valid && <CheckCircle2 size={19} aria-hidden="true" />} {options[choice].feedback}</p>}
        </fieldset>}
      </div>
    </div>
  </section>;
}
