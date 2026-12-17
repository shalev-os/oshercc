const initialized = new WeakMap();
const duration = value => {
  if (!Number.isFinite(value) || value < 0) return null;
  const seconds = Math.floor(value / 1000), parts = [];
  const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds / 60) % 60;
  if (hours) parts.push(hours + "h");
  if (hours || minutes) parts.push(minutes + "m");
  if (!hours) parts.push(seconds % 60 + "s");
  return parts.join(" ");
};
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

function setup(panel) {
  const doc = panel.ownerDocument;
  const make = (tag, text, className) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  panel.classList.add("deploy-run");
  if (!panel.hasAttribute("aria-labelledby") && !panel.hasAttribute("aria-label")) {
    panel.setAttribute("aria-label", "Deployment run");
  }
  if (!panel.matches("section,aside,article,main,nav,header,footer") && !panel.hasAttribute("role")) {
    panel.setAttribute("role", "region");
  }
  const header = make("header");
  const domain = make("p", "", "deploy-run-domain");
  const step = make("p", "Latest reported step ", "deploy-run-step");
  const tool = make("span", "", "deploy-run-tool");
  step.append(tool);
  const title = make("h3");
  const status = make("p", "", "deploy-run-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  header.append(domain, step, title, status);
  const summary = make("p", "", "deploy-run-summary");
  const times = make("dl", "", "deploy-run-times");
  const elapsed = make("dd"), phaseAge = make("dd");
  times.append(make("dt", "Elapsed"), elapsed, make("dt", "Time in reported phase"), phaseAge);
  const progressRow = make("div", "", "deploy-run-progress");
  const progressText = make("p");
  const progress = make("progress");
  progress.max = 100;
  progress.setAttribute("aria-label", "Reported deployment progress");
  progressRow.append(progressText, progress);
  const estimate = make("p", "", "deploy-run-estimate");
  panel.replaceChildren(header, summary, times, progressRow, estimate);
  const result = { domain, tool, title, status, summary, elapsed, phaseAge, progressRow, progressText, progress, estimate };
  initialized.set(panel, result);
  return result;
}

export function renderDeployRun(panel, view) {
  if (!panel) return;
  if (!view) {
    panel.hidden = true;
    return;
  }
  const ui = initialized.get(panel) ?? setup(panel);
  const stale = view.stale === true;
  const active = view.active === true;
  panel.dataset.stale = String(stale);
  panel.dataset.active = String(active);
  setText(ui.domain, view.domain || "");
  ui.domain.hidden = !view.domain;
  setText(ui.tool, view.tool === "npm" || view.tool === "Vite" ? view.tool : "");
  ui.tool.hidden = !ui.tool.textContent;
  setText(ui.title, view.title || "Deployment run");
  setText(ui.summary, view.summary || "");
  ui.summary.hidden = !view.summary;
  const state = active ? (stale ? "Last reported: running" : "Running")
    : stale ? "Last reported: not running" : "Not running";
  setText(ui.status, stale ? state + " · Updates are stale" : state);

  const elapsed = duration(view.elapsedMs);
  setText(ui.elapsed, elapsed && view.elapsedKind === "exact" ? elapsed
    : elapsed && view.elapsedKind === "minimum" ? "At least " + elapsed : "Unknown");
  setText(ui.phaseAge, duration(view.stepAgeMs) ?? "Unknown");

  const percent = view.progressPercent;
  const showProgress = Number.isFinite(percent) && percent >= 0 && percent <= 100;
  ui.progressRow.hidden = !showProgress && !view.progressLabel;
  ui.progress.hidden = !showProgress;
  const percentage = showProgress ? percent + "%" : "";
  const progressLabel = [view.progressLabel || (showProgress ? "Progress" : ""), percentage].filter(Boolean).join(" · ");
  setText(ui.progressText, stale && progressLabel ? "Last reported: " + progressLabel : progressLabel);
  if (showProgress && ui.progress.value !== percent) ui.progress.value = percent;
  const ariaLabel = stale ? "Last reported deployment progress" : "Reported deployment progress";
  if (ui.progress.getAttribute("aria-label") !== ariaLabel) ui.progress.setAttribute("aria-label", ariaLabel);

  const range = view.remaining;
  const low = duration(range?.lowMs), high = duration(range?.highMs);
  const showEstimate = active && !stale && !!low && !!high && range.lowMs <= range.highMs
    && Number.isSafeInteger(range.samples) && range.samples > 0;
  ui.estimate.hidden = !active || stale;
  setText(ui.estimate, showEstimate
    ? "Historical remaining range: " + low + " to " + high + " · Based on " + range.samples
      + (range.samples === 1 ? " comparable run" : " comparable runs") + "; not a countdown."
    : active && !stale ? "Time remaining: no reliable estimate for this run." : "");
  panel.hidden = false;
}
