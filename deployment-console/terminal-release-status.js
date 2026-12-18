const terminalRepo = "shalev-os/osher-terminal";
const terminalWorkflow = ".github/workflows/package-terminal-design.yml";
const terminalKey = "osher-terminal";
const sha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const runId = value => Number.isSafeInteger(value) && value > 0;
const fresh = (ms, now) => Number.isSafeInteger(ms) && ms <= now + 30_000 && now - ms <= 300_000;
const pending = new Set(["queued", "waiting", "requested", "pending"]);
const packageStatuses = new Set([...pending, "in_progress", "completed"]);

function terminalPackageRuns(snapshot, now) {
  const hasSnapshot = !snapshot?.error && fresh(snapshot?.fetched, now) && Array.isArray(snapshot?.runs);
  const runs = hasSnapshot ? snapshot.runs : [];
  const accepted = runs.filter(r => r?.head_branch === "main" && runId(r.id) && sha(r.head_sha)
    && r.head_repository?.full_name === terminalRepo && packageStatuses.has(r.status)
    && String(r.path).split("@")[0] === terminalWorkflow && ["push", "workflow_dispatch"].includes(r.event)
    && Number.isFinite(Date.parse(r.created_at)) && Date.parse(r.created_at) <= now + 30_000)
    .sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id-a.id);
  return { hasSnapshot, accepted };
}

export function terminalPackagingIncidents(snapshot, now = Date.now()) {
  const { hasSnapshot, accepted } = terminalPackageRuns(snapshot, now);
  const failures = new Map([
    ["failure", "failed"], ["timed_out", "timed out"],
    ["startup_failure", "could not start"], ["action_required", "requires action"],
  ]);
  return { available: hasSnapshot, entries: accepted.filter(run => run.status === "completed"
    && Date.parse(run.created_at) <= now && failures.has(run.conclusion)).map(run => ({
      run: run.id, site: "ssh.osher.cc", time: run.created_at, level: "error",
      message: "Terminal package " + failures.get(run.conclusion) + " in GitHub Actions",
    })) };
}

export function terminalServingEvidence(proof, now = Date.now()) {
  if (proof?.source === "verified-origin" && proof.verified === true && sha(proof.release)
    && proof.observed_at <= now && fresh(proof.observed_at, now)) {
    return { revision: proof.release, checkedAt: proof.observed_at, source: "Serving revision verified" };
  }
  const fallback = proof?.fallback;
  if (fallback?.source === "verified-installed-origin" && fallback.result === "matched" && sha(fallback.release)
    && Number.isSafeInteger(fallback.checked_at) && fallback.checked_at <= now && now - fallback.checked_at <= 26*3600_000) {
    return { revision: fallback.release, checkedAt: fallback.checked_at, source: "Installed revision matched approved release" };
  }
  return null;
}

export function terminalDeploymentStatus(snapshot, proof, now = Date.now()) {
  const { hasSnapshot, accepted } = terminalPackageRuns(snapshot, now);
  const latest = accepted[0];
  const packed = latest?.status === "completed" && latest.conclusion === "success";
  let packaging = hasSnapshot ? "No main-branch package reported" : "Packaging status unavailable";
  if (latest?.status === "in_progress") packaging = "Packaging in GitHub";
  else if (pending.has(latest?.status)) packaging = "Packaging queued";
  else if (packed) packaging = "Package ready in GitHub";
  else if (latest?.status === "completed") packaging = latest.conclusion === "cancelled" ? "Packaging cancelled" : "Packaging did not succeed";
  const verified = proof?.source === "verified-origin" && proof.verified === true
    && sha(proof.release) && fresh(proof.observed_at, now);
  const matching = verified && (!packed || latest.head_sha === proof.release);
  const origin = proof?.fallback;
  const fallbackChecked = origin?.source === "verified-installed-origin"
    && Number.isSafeInteger(origin.checked_at) && origin.checked_at <= now
    && now-origin.checked_at <= 26*3600_000;
  const installedMatches = fallbackChecked && origin.result === "matched" && sha(origin.release)
    && (!packed || latest.head_sha === origin.release);
  const publication = matching ? "Publication verified" : installedMatches ? "Origin verified" : "Publication unverified";
  const evidence = !verified ? installedMatches
    ? "Installed origin revision " + origin.release.slice(0,7) + " matched the approved release at "
      + new Date(origin.checked_at).toISOString() + ". Authenticated browser availability is checked separately."
    : fallbackChecked && origin.result === "drift" ? "Installed assets differ from the approved release."
    : fallbackChecked && origin.result === "matched" && packed ? "The latest package is not verified live."
    : "No current verified serving revision for the terminal."
    : "Verified serving revision " + proof.release.slice(0,7) + "."
      + (matching ? "" : " The latest package is not verified live.");
  return {packaging, publication, evidence, matching:matching || installedMatches, id:latest?.id};
}

const websites = ["osher.cc", "deploy.osher.cc", "mazonhaosher.co.il"];

export function terminalAvailability(observation, now = Date.now()) {
  return observation?.source === "authenticated-terminal-roundtrip"
    && Number.isSafeInteger(observation.observed_at)
    && observation.observed_at <= now
    && now - observation.observed_at <= 120_000
    && ["online", "offline"].includes(observation.state)
    ? observation.state : "unverified";
}

export function terminalFallbackTimer(observation, now = Date.now()) {
  return observation?.active === true && Number.isSafeInteger(observation.observed_at)
    && now - 90_000 <= observation.observed_at && observation.observed_at <= now
    && Number.isSafeInteger(observation.next_at) && now < observation.next_at
    && observation.next_at <= now + 48*3600_000 ? observation.next_at : null;
}

export function privateFallbackSummary(sites, terminalNext) {
  const source = Array.isArray(sites) ? sites : [];
  const timers = websites.map(domain => {
    const entries = source.filter(row => row?.domain === domain);
    return entries.length === 1 && typeof entries[0].timer === "boolean" ? entries[0].timer : null;
  });
  const hasSample = timers.some(value => value !== null) || terminalNext !== null;
  const active = timers.filter(value => value === true).length + Number(terminalNext !== null);
  return (hasSample ? active : "–") + "/4";
}

export function privateOnlineSummary(sites, terminal) {
  const input = Array.isArray(sites) ? sites : [];
  const observed = websites.map(domain => {
    const rows = input.filter(row => row?.domain === domain);
    return rows.length === 1 && typeof rows[0].online === "boolean" ? rows[0].online : null;
  });
  const terminalOnline = ["online","origin-online"].includes(terminal);
  const confirmed = observed.filter(value=>value === true).length + Number(terminalOnline);
  const hasEvidence = observed.some(value=>value !== null) || terminalOnline || terminal === "offline";
  return {
    count:(hasEvidence ? String(confirmed) : "–") + "/4",
    state:confirmed === 4 ? "online" : (hasEvidence ? "attention" : "unknown"),
    terminal: terminal === "origin-online" ? "Terminal origin online" :
      "Terminal " + (["online","offline"].includes(terminal) ? terminal : "availability unverified"),
  };
}

export function terminalOriginAvailable(services, now) {
  return services?.source === "terminal-origin-listener" && services.active === true
    && Number.isSafeInteger(services.observed_at) && services.observed_at <= now
    && now - services.observed_at <= 90_000;
}

export function terminalLiveStatus(matching, available, services, now) {
  return !!matching && (available === "online" || (available !== "offline" && terminalOriginAvailable(services,now)));
}

export function mountPrivateTerminalRelease(container, card, verification, onAvailability, onTimer, onEvidence) {
  const row = document.createElement("details"), summary = document.createElement("summary");
  const name = document.createElement("strong"), publication = document.createElement("span");
  const detail = document.createElement("div"), evidence = document.createElement("p"), actions = document.createElement("a");
  row.className = "deployment-status-row";
  row.id = "terminal-deployment-progress";
  name.textContent = "ssh.osher.cc";
  publication.className = "deployment-status-label";
  detail.className = "deployment-status-detail";
  actions.target = "_blank";
  actions.rel = "noopener noreferrer";
  summary.append(name,publication);
  detail.append(evidence,actions);
  row.append(summary,detail);
  container.append(row);
  return (snapshot, now) => {
    const repo = snapshot?.repos && Object.hasOwn(snapshot.repos,terminalRepo) ? snapshot.repos[terminalRepo] : null;
    const proof = snapshot?.interfaces && Object.hasOwn(snapshot.interfaces,terminalKey) ? snapshot.interfaces[terminalKey] : null;
    const available = terminalAvailability(proof?.availability,now);
    const online = available === "unverified" && terminalOriginAvailable(proof?.host_health,now) ? "origin-online" : available;
    onAvailability?.(online);
    const next = terminalFallbackTimer(proof?.timer,now);
    onTimer?.(next);
    card.querySelector("[data-terminal-timer]").textContent = next
      ? "Fallback timer · " + new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Jerusalem"}).format(next) + " (Israel)"
      : "Fallback timer unverified";
    card.querySelector("[data-terminal-availability]").textContent = privateOnlineSummary([],online).terminal;
    const view = terminalDeploymentStatus(repo,proof,now);
    const live = terminalLiveStatus(view.matching, available, proof?.host_health, now);
    const state = live ? "Live" : view.publication;
    publication.textContent = state;
    publication.dataset.tone = view.matching ? "healthy" : "muted";
    evidence.textContent = view.packaging + ". " + view.evidence + " A GitHub package is not a server deployment."
      + (live && available !== "online" ? " Live reflects the server listener and services, not an authenticated browser check." : "");
    actions.textContent = view.id ? "Packaging run" : "Packaging workflow";
    actions.href = "https://github.com/" + terminalRepo + "/actions/" + (view.id
      ? "runs/" + view.id : "workflows/package-terminal-design.yml");
    card.querySelector("[data-terminal-package]").textContent = view.packaging;
    card.querySelector("[data-terminal-publication]").textContent = state;
    verification.querySelector("[data-terminal-proof]").textContent = view.publication + ". " + view.evidence;
    verification.hidden = false;
    onEvidence?.({ live, incidents: terminalPackagingIncidents(repo, now), serving: terminalServingEvidence(proof, now),
      listener: terminalOriginAvailable(proof?.host_health, now), availability: available, packaging: view.packaging, publication: view.publication,
      evidence: view.evidence, timer: card.querySelector("[data-terminal-timer]").textContent, actionsUrl: actions.href });
  };
}
