const minute = 60_000;
const maxRun = 60 * minute;
const maxFresh = 5 * minute;
export function reconcileDeploymentObservations(previous, sites, sampleAt, now = Date.now()) {
  const sampled = Date.parse(sampleAt);
  const snapshot = previous && typeof previous.runs === "object" && previous.runs && !Array.isArray(previous.runs)
    ? previous : { sampled: 0, runs: {} };
  if (!Number.isFinite(sampled) || sampled > now + minute || now - sampled > maxFresh
    || (Number.isFinite(snapshot.sampled) && sampled < snapshot.sampled && snapshot.sampled <= now + minute)) {
    return snapshot;
  }
  const runs = Object.create(null);
  for (const site of sites) {
    if (site.deploying !== true && site.building !== true) continue;
    const check = Date.parse(site.lastCheck);
    const key = Number.isFinite(check) && check <= sampled ? check : null;
    const old = Object.hasOwn(snapshot.runs, site.domain) ? snapshot.runs[site.domain] : null;
    const sameRun = old && old.check === key && Number.isFinite(old.since)
      && old.since <= Math.min(sampled, now) && sampled - old.since <= maxRun;
    runs[site.domain] = { check: key, since: sameRun ? old.since : Math.min(sampled, now) };
  }
  return { sampled, runs };
}

const phaseText = {
  queued: ["Deployment requested", "The server accepted a check. It has not confirmed that a deployment started."],
  deploy: ["Deployment started", "The server started the deployment service. It has not reported the specific step yet."],
  build: ["Checking release", "The release preparation service has started. Waiting for the first verified step."],
  waitingLock: ["Waiting for another deployment", "The server has not yet acquired the deployment lock."],
  checkingCI: ["Checking GitHub Actions", "Looking for a successful main-branch build of the exact release."],
  downloading: ["Downloading build from GitHub", "The server is fetching the completed GitHub Actions artifact, not building it."],
  verifyingArtifact: ["Verifying downloaded build", "Checking the package digest and preparing safe static files."],
  artifactReady: ["GitHub build verified", "The downloaded build passed checksum and archive checks and is staged for publication."],
  publishing: ["Publishing the verified files", "The server is switching the live release to the verified files."],
  health: ["Checking site availability", "The server is checking the new release before marking it live."],
  npm: ["Installing dependencies", "npm reported a dependency notice during the install. Completion has not been reported yet."],
  installed: ["Dependencies installed", "npm reported that installation finished. The next step has not been reported yet."],
  vite: ["Building production assets", "Vite reported starting the production build."],
  transform: ["Transforming source modules", "Vite is processing the source modules for the production bundle."],
  transformed: ["Source modules transformed", "Vite reported that it finished transforming modules."],
  render: ["Rendering output chunks", "Vite is assembling the output bundles."],
  measure: ["Measuring compressed output", "Vite is calculating compressed asset sizes."],
  buildServiceFinished: ["Build service finished", "The server closed the build service. Publication is not yet confirmed."],
  built: ["Build finished", "The build completed. Publication and the availability check are not yet confirmed."],
  published: ["Published and verified", "The server reported a successful publication check for the release now serving."],
  failed: ["Deployment failed", "The server reported a failure. Check the event log before retrying."],
  rollback: ["Previous release restored", "The server reported that it restored the previous release after a failed health check."],
  rollbackFailed: ["Rollback failed", "The server reported a failed rollback. Check which release is serving before retrying."],
  deferred: ["Waiting for CI", "The server deferred this attempt until GitHub validates the release."],
  unknown: ["Deployment in progress", "The server reports activity but no specific step or start time."],
};
const sha = value => typeof value === "string" && /^[0-9a-f]{40}$/.test(value);

function eventPhase(event) {
  const d = event.details ?? {};
  if (event.component === "Deploy") {
    if (d.rollback === "failed") return "rollbackFailed";
    if (d.healthCheck === "failed" && d.rollback === "restored") return "rollback";
    if (d.phase === "failed") return "failed";
    if (d.outcome === "published" && d.healthCheck === "passed" && sha(d.commit)) return "published";
    if (d.phase === "started") return "deploy";
    if (["waitingLock", "publishing", "health"].includes(d.phase)) return d.phase;
  }
  if (event.component === "Build") {
    if (["checkingCI", "downloading", "verifyingArtifact", "artifactReady"].includes(d.phase)) return d.phase;
    if (d.outcome === "deferred") return "deferred";
    if (d.phase === "failed" || d.outcome === "terminated" || d.error) return "failed";
    if (d.outcome === "built") return "built";
    if (d.phase === "finished") return "buildServiceFinished";
    if (d.tool === "Vite" && d.phase === "measure") return "measure";
    if (d.tool === "Vite" && d.phase === "render") return "render";
    if (d.tool === "Vite" && d.phase === "transform") return event.level === "success" ? "transformed" : "transform";
    if (d.tool === "Vite" && d.phase === "build") return "vite";
    if (d.tool === "npm" && Number.isFinite(d.packages) && Number.isFinite(d.durationSeconds)) return "installed";
    if (d.tool === "npm" && event.level === "warning" && typeof d.package === "string" && d.package) return "npm";
    if (d.phase === "started") return "build";
  }
  return null;
}

const terminal = new Set(["published", "rollback", "rollbackFailed", "deferred", "failed"]);
const artifactPhases = new Set(["checkingCI", "downloading", "verifyingArtifact", "artifactReady"]);
const deployPhases = new Set(["waitingLock", "publishing", "health"]);
const buildPhases = new Set(["build", "npm", "installed", "vite", "transform", "transformed", "render", "measure", "built", "buildServiceFinished"]);
const toolByPhase = new Map([...Array.from(artifactPhases, phase => [phase, "GitHub Actions"]), ["npm", "npm"], ["installed", "npm"],
  ...["vite", "transform", "transformed", "render", "measure", "built"].map(phase => [phase, "Vite"])]);
const q = (sorted, percentile) => sorted[Math.round((sorted.length - 1) * percentile)];
export function deploymentEvidenceForSite(site, events, { sampleAt, eventsAt, unavailable = false, observedAt, queued = false, now = Date.now() } = {}) {
  const active = site?.deploying === true || site?.building === true;
  const sample = Date.parse(sampleAt);
  const log = Date.parse(eventsAt);
  const statusStale = unavailable || !Number.isFinite(sample) || sample > now + minute || now - sample > maxFresh;
  const logStale = !Number.isFinite(log) || log > now + minute || now - log > maxFresh;
  const observed = Number.isFinite(observedAt) && now >= observedAt;
  const history = [];
  let run = null;
  let observedTerminal = null;
  let lastBuildEvidence = null;
  const rows = (events || []).flatMap(e => {
    const t = Date.parse(e?.time);
    if (e?.site !== site?.domain || !Number.isFinite(t) || t > log || t > now + minute) return [];
    const phase = eventPhase(e);
    return phase ? [{ phase, t, boot: e.details?.bootId ?? null, commit: e.details?.commit ?? null }] : [];
  }).sort((a, b) => a.t - b.t);

  for (const row of rows) {
    if (row.phase === "deploy" || terminal.has(row.phase)) lastBuildEvidence = null;
    else if (buildPhases.has(row.phase) || artifactPhases.has(row.phase) || deployPhases.has(row.phase)) lastBuildEvidence = row;
    if (row.phase === "deploy") {
      if (run?.start !== row.t) run = { start: row.t, boot: row.boot, latest: row, milestones: new Set(["start"]) };
      continue;
    }
    if (!run || row.t <= run.start || row.t - run.start > maxRun || (row.boot && run.boot && row.boot !== run.boot)) continue;
    if (terminal.has(row.phase)) {
      if (row.phase === "published" && run.milestones.has("artifact")) {
        const duration = row.t - run.start;
        if (duration >= 5000) history.push(duration);
      }
      observedTerminal = { ...row, elapsedMs: row.t - run.start, milestones: run.milestones.size };
      // A build failure may be followed by a more specific deploy failure, but never a success for this attempt.
      run = null;
      continue;
    }
    if (artifactPhases.has(row.phase) || deployPhases.has(row.phase)) run.latest = row;
    if (row.phase === "artifactReady") { run.milestones.add("build"); run.milestones.add("artifact"); }
    if (buildPhases.has(row.phase)) {
      run.milestones.add("build");
      if (row.phase === "built") run.milestones.add("artifact");
      run.latest = row;
    }
  }

  const lastCheck = Date.parse(site.lastCheck);
  const recentStart = run && now - run.start <= maxRun && run.start <= now
    && (!Number.isFinite(lastCheck) || run.start >= lastCheck - 30_000);
  const currentRun = active && !statusStale && !logStale && recentStart ? run : null;
  const matchingTerminal = observedTerminal && (observedTerminal.phase === "published"
    ? observedTerminal.commit === site.release && !site.failed : site.failed || observedTerminal.phase === "deferred");
  const recentTerminal = !active && !queued && !logStale && !statusStale && matchingTerminal
    && now - observedTerminal.t <= 10 * minute ? observedTerminal : null;
  if (!active && !queued && !site.failed && !recentTerminal) return null;
  let fallback = active ? (site.building ? "build" : "unknown") : queued ? "queued" : "failed";
  if (statusStale) fallback = "unknown";
  // Older collectors may send Vite events but no trusted deployment start.
  // Use a recent exact-site observation inside the reported build window only.
  const compatible = active && !statusStale && !logStale && lastBuildEvidence
    && (site.building === true || deployPhases.has(lastBuildEvidence.phase))
    && Number.isFinite(lastCheck) && lastBuildEvidence.t >= lastCheck
    && now - lastBuildEvidence.t <= maxFresh && lastBuildEvidence.t <= now ? lastBuildEvidence : null;
  const phase = currentRun?.latest.phase ?? compatible?.phase ?? recentTerminal?.phase ?? fallback;
  const [title, summary] = phaseText[phase];
  const elapsedMs = statusStale ? null : !active ? recentTerminal?.elapsedMs ?? null : currentRun
    ? Math.max(0, now - currentRun.start) : observed ? Math.max(0, now - observedAt) : null;
  const phaseTime = currentRun && phase !== "deploy" ? currentRun.latest.t : compatible?.t;
  const stepAgeMs = Number.isFinite(phaseTime) ? Math.max(0, now - phaseTime) : null;
  const durations = history.slice(-12).sort((a, b) => a - b);
  let remaining = null;
  if (currentRun && durations.length >= 5 && elapsedMs < q(durations, .8)) {
    const highMs = q(durations, .8) - elapsedMs;
    const lowMs = Math.max(0, q(durations, .2) - elapsedMs);
    // Avoid advertising a precise finish in the last seconds or on an unusually slow run.
    if (highMs >= 15_000) remaining = { lowMs, highMs, samples: durations.length };
  }
  const count = currentRun?.milestones.size ??
    (recentTerminal?.phase === "published" && recentTerminal.milestones === 3 ? 4 : null);
  return {
    domain: site.domain, title, tool: toolByPhase.get(phase) ?? null, summary: statusStale ? "The last status sample is stale or unavailable. Wait for a fresh sample before relying on it."
      : active && !currentRun && logStale ? summary + " Event evidence is stale or unavailable." : summary,
    active, stale: statusStale, elapsedMs, elapsedKind: elapsedMs === null ? null : currentRun || recentTerminal ? "exact" : "minimum",
    stepAgeMs, progressPercent: count ? count * 25 : null, progressLabel: count ? `${count} of 4 verified milestones reached` : null, remaining,
  };
}
