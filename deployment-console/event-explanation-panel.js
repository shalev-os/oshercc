import { explanationFacts, localEvidence, localExplanation, validExplanation } from "./event-explanations.js";

const fields = [
  ["summary", "What happened"], ["impact", "Impact"], ["checks", "First check"], ["uncertainty", "Evidence & freshness"],
];
const states = new Map();
let serviceStatus;

export function primeEventAiAvailability() {
  serviceStatus ??= fetch("/api/event-explain", { redirect: "error", cache: "no-store",
    signal: AbortSignal.timeout(4000), headers: {Accept: "application/json"} })
    .then(response => response.ok && response.json())
    .then(value => ({ enabled: value?.enabled === true, reviewEnabled: value?.enabled === true && value?.reviewEnabled === true }))
    .catch(() => ({ enabled: false, reviewEnabled: false }));
  return serviceStatus;
}

function renderSections(element, result) {
  const list = document.createElement("dl");
  for (const [key, label] of fields) {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = result[key];
    list.append(term, description);
  }
  element.replaceChildren(list);
}

export function eventExplanationPanel(event, events, { live, stale, updated, key }) {
  const facts = explanationFacts(event, events, stale);
  const builtIn = localExplanation(facts, localEvidence(event, events, {live, stale, updated}));
  const panel = document.createElement("section");
  panel.className = "event-explanation";
  panel.setAttribute("aria-label", "Event explanation");
  const heading = document.createElement("h3");
  heading.textContent = "Event explanation";
  const source = document.createElement("p");
  const sections = document.createElement("div");
  panel.append(heading, source, sections);
  const explain = document.createElement("button");
  explain.type = "button";
  explain.className = "event-explain-ai";
  explain.textContent = "Generate AI explanation";
  explain.hidden = true;
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  if (live) panel.append(explain, status);

  let state = states.get(key);
  if (!state) {
    if (states.size >= 100) {
      const discard = [...states].find(([, value]) => !value.pending);
      if (discard) states.delete(discard[0]);
    }
    state = { pending: false };
    states.set(key, state);
  }
  function update() {
    source.textContent = state.result
      ? "AI-generated interpretation. Verify important conclusions against the evidence."
      : live ? "Built-in explanation based on event data. No data sent to AI."
      : "Built-in explanation of sample data. The public demo never calls AI.";
    renderSections(sections, state.result || builtIn);
    status.textContent = state.status || "";
    explain.disabled = state.pending || Boolean(state.result);
  }
  update();
  if (live) {
    serviceStatus?.then(({ enabled }) => {
      explain.hidden = !enabled;
      if (!enabled) status.textContent = "AI pilot is not active on this dashboard.";
    });
    explain.addEventListener("click", async () => {
      if (state.pending || state.result) return;
      state.pending = true;
      state.status = "Generating an explanation…";
      update();
      try {
        const reply = await fetch("/api/event-explain", { method: "POST", redirect: "error",
          headers: { "Content-Type": "application/json", "X-Osher-Explain": "1" },
          body: JSON.stringify(facts), signal: AbortSignal.timeout(22000) });
        const data = await reply.json();
        if (reply.status === 429) {
          state.status = "Today's pilot allowance is used. The built-in explanation remains available.";
        } else if (reply.ok && validExplanation(data.explanation)) {
          state.result = data.explanation;
          state.status = "AI explanation ready.";
        } else throw new Error("AI explanation unavailable");
      } catch {
        state.status = "AI unavailable. The built-in explanation is shown above.";
      } finally {
        state.pending = false;
        update();
        // A background refresh can replace the row while the request is in flight.
        state.listener?.();
      }
    });
    // Retain only the current rendered panel callback per selected event.
    state.listener = update;
  }
  return panel;
}
