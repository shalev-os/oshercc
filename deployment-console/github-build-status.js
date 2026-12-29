import { mountPrivateTerminalRelease } from "./terminal-release-status.js";

const repos = {
  "shalev-os/oshercc": { sites: ["osher.cc", "deploy.osher.cc"], workflow: "deploy.yml" },
  "shalev-os/mazonhaosher": { sites: ["mazonhaosher.co.il"], workflow: "deploy.yml" },
};
const mazonRepo = "shalev-os/mazonhaosher";
const workflowFor = (repo, domain) => domain === "deploy.osher.cc" ? "deploy-dashboard.yml" : repos[repo].workflow;

export function deploymentWorkflow(domain) {
  for (const [repo, config] of Object.entries(repos)) {
    if (config.sites.includes(domain)) {
      return {
        href: "https://github.com/" + repo + "/actions/workflows/" + workflowFor(repo, domain),
        label: config.sites.length > 1 ? "Deploy via GitHub" : "Build in GitHub",
        note: config.sites.length > 1
          ? "In GitHub, choose Run workflow on main. This builds and deploys only this site."
          : "In GitHub, choose Run workflow on main to build this site. Check publication separately.",
      };
    }
  }
  return null;
}
const validId = id => Number.isSafeInteger(id) && id > 0;
const active = run => ["queued", "in_progress", "waiting", "pending", "requested"].includes(run?.status);
const validSha = sha => typeof sha === "string" && /^[a-f0-9]{40}$/.test(sha);
const workflowName = run => String(run.path ?? "").split("@")[0];
const freshnessLimit = 5 * 60_000;
const freshRecord = (record, now) => Boolean(record && !record.error && Number.isSafeInteger(record.fetched) && record.fetched <= now + 30_000 && now - record.fetched <= freshnessLimit);
const age = (start, end) => {
  const value = end - Date.parse(start);
  if (!Number.isFinite(value) || value < 0) return null;
  const seconds = Math.floor(value / 1000);
  return seconds < 60 ? seconds + "s" : Math.floor(seconds / 60) + "m " + (seconds % 60) + "s";
};
const steps = new Map([
  ["Set up job", "Starting GitHub runner"],
  ["Install dependencies", "Installing dependencies (npm)"],
  ["Build", "Building site"],
  ["Build and validate site", "Testing and building site (npm)"],
  ["Build the standalone deployment console", "Building dashboard"],
  ["Build site", "Building site"],
  ["Build deployment console", "Building dashboard"],
  ["Upload site artifact", "Uploading site artifact"],
  ["Upload console artifact", "Uploading dashboard artifact"],
  ["Deliver expiring GitHub artifact links", "Sending build to server"],
]);

export function selectGitHubRuns(repo, rows, domain) {
  if (!Object.hasOwn(repos, repo)) return {};
  const list = (Array.isArray(rows) ? rows : []).filter(run => run && run.head_branch === "main"
    && validId(run.id) && validSha(run.head_sha) && run.head_repository?.full_name === repo
    && Number.isFinite(Date.parse(run.created_at)));
  const order = (a, b) => (Date.parse(b.created_at) - Date.parse(a.created_at)) || b.id - a.id;
  const build = list.filter(run => workflowName(run) === ".github/workflows/" + workflowFor(repo, domain)
    && ["push", "workflow_dispatch", "schedule"].includes(run.event)).sort(order)[0];
  const deliveryRuns = list.filter(run => workflowName(run) === ".github/workflows/trigger-linux-deploy.yml"
    && run.event === "workflow_run" && Number.isFinite(Date.parse(run.created_at)));
  const delivery = build && deliveryRuns.filter(run => run.head_sha === build.head_sha
    && run.source_run_id === build.id && Date.parse(run.created_at) >= Date.parse(build.run_started_at)).sort(order)[0];
  // Legacy catalog events lack a source build identifier. Keep them as standalone
  // history only; a retry can package the same SHA under a different run ID.
  const unlinked = repo === mazonRepo
    ? deliveryRuns.filter(run => run.source_run_id == null).sort(order)[0] : undefined;
  return unlinked ? { build, delivery, unlinked } : { build, delivery };
}

export function githubRunStatus(record, sites = [], now = Date.now()) {
  if (!record) return { headline: "Checking GitHub Actions", detail: "" };
  if (!freshRecord(record, now)) {
    return { headline: "GitHub status unavailable", detail: "Server deployment status is shown separately." };
  }
  const { build, delivery, job } = record;
  if (!build) return { headline: "No main-branch build found", detail: "" };
  const start = build.run_started_at;
  const elapsed = active(build) ? age(start, now) : null;
  let headline;
  let detail = "";
  if (build.status === "queued" || ["requested", "waiting", "pending"].includes(build.status)) {
    headline = "Build queued in GitHub";
  } else if (active(build)) {
    headline = "Building in GitHub";
    const step = job?.steps?.find(s => s.status === "in_progress");
    if (step) detail = steps.get(step.name) ?? "GitHub reports a step in progress";
    if (elapsed) detail = [detail, "Elapsed: " + elapsed].filter(Boolean).join(" · ");
  } else if (build.conclusion !== "success") {
    headline = build.conclusion === "cancelled" ? "GitHub build cancelled" : "GitHub build did not succeed";
  } else if (sites.length && sites.every(s => s.online !== false && validSha(s.release) && s.release === build.head_sha)) {
    headline = "GitHub build succeeded · Serving on server";
  } else if (delivery && active(delivery)) {
    headline = "GitHub build succeeded · Delivering to server";
  } else if (delivery?.conclusion === "success") {
    headline = "GitHub build succeeded · Delivery workflow passed";
    detail = "Waiting for the server to confirm which release is serving.";
  } else if (delivery && delivery.status === "completed" && delivery.conclusion && !["neutral","skipped"].includes(delivery.conclusion)) {
    headline = "GitHub build succeeded · Delivery did not succeed";
    detail = "The server has not confirmed this release is live.";
  } else {
    headline = "GitHub build succeeded · Publication not confirmed";
  }
  return { headline, detail, id: build.id, deliveryId: delivery?.id };
}

export function compactDeploymentStatus(site, record, value, now = Date.now()) {
  const live = site?.online === true && validSha(site.release);
  if (site?.online === false) return { text: "Offline", tone: "problem" };
  if (site?.failed) return { text: live ? "Live · last deploy failed" : "Deploy failed", tone: "problem" };
  if (site?.deploying || site?.building) return { text: "Deploying", tone: "active" };
  const fresh = freshRecord(record, now);
  if (fresh && active(record.build)) {
    return { text: record.build.status === "in_progress" ? "Building" : "Build queued", tone: "active" };
  }
  if (fresh && active(record.delivery) && !(live && site.release === record.build?.head_sha)) return { text: "Deploying", tone: "active" };
  if (live) return { text: "Live", tone: "healthy" };
  if (value.id) return { text: "Checking live status", tone: "muted" };
  return { text: "Status unavailable", tone: "muted" };
}

export function mountGitHubBuildStatus(container, siteSnapshot, { get = (...args) => globalThis.fetch(...args), now = Date.now, terminalCard = null, onTerminalAvailability = null, onTerminalTimer = null, onTerminalEvidence = null, onAiEvidence = null, onBackupEvidence = null } = {}) {
  const records = new Map();
  let pollAt = 0;
  let busy = false;
  let terminalSnapshot;
  const elements = Object.entries(repos).flatMap(([repo, config]) => config.sites.map(domain => {
    const row = document.createElement("details"), summary = document.createElement("summary");
    const label = document.createElement("strong"), state = document.createElement("span");
    const info = document.createElement("div"), detail = document.createElement("p");
    const actions = document.createElement("a"), delivery = document.createElement("a"), unlinked = document.createElement("a");
    row.className = "deployment-status-row";
    state.className = "deployment-status-label";
    info.className = "deployment-status-detail";
    label.textContent = domain;
    delivery.textContent = "Delivery run";
    unlinked.textContent = "Unverified historical delivery";
    unlinked.hidden = true;
    for (const link of [actions, delivery, unlinked]) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    summary.append(label, state);
    info.append(detail, actions, delivery, unlinked);
    row.append(summary, info);
    container.append(row);
    return { repo, domain, state, detail, actions, delivery, unlinked };
  }));

  const renderTerminal = terminalCard
    ? mountPrivateTerminalRelease(container,terminalCard,onTerminalAvailability,onTerminalTimer,onTerminalEvidence) : null;
  function render() {
    renderTerminal?.(terminalSnapshot,now());
    onAiEvidence?.(terminalSnapshot?.interfaces?.["osher-ai"], now());
    onBackupEvidence?.(terminalSnapshot?.interfaces?.["osher-backup"], now());
    const siteState = siteSnapshot();
    for (const { repo, domain, state, detail, actions, delivery, unlinked } of elements) {
      const sites = Array.isArray(siteState) ? siteState.filter(s => s.domain === domain) : [];
      const trustedSites = sites.length === 1 ? sites : [];
      const record = records.get(repo);
      const pair = record && selectGitHubRuns(repo, record.runs, domain);
      const job = record?.jobs?.find(item => item.run_id === pair?.build?.id)
        ?? (record?.job?.run_id === pair?.build?.id ? record?.job : null);
      const verified = record && { ...record, ...pair, job };
      const value = githubRunStatus(verified, trustedSites, now());
      const site = trustedSites[0];
      const compact = compactDeploymentStatus(site, verified, value, now());
      if (state.textContent !== compact.text) state.textContent = compact.text;
      state.dataset.tone = compact.tone;
      const release = site?.online && validSha(site.release) ? "Live release " + site.release.slice(0, 7) + "." : "";
      const current = !pair?.build || (Number.isFinite(Date.parse(site?.published)) && Date.parse(site.published) > Date.parse(pair.build.run_started_at) && site.release !== pair.build.head_sha);
      const ci = release && current ? "GitHub details for this release are not in the latest snapshot yet."
        : [value.headline, value.detail].filter(Boolean).join(". ");
      const historical = freshRecord(record, now()) && pair?.unlinked?.id;
      const next = [release, ci, historical ? "A historical delivery has no verified source build." : ""].filter(Boolean).join(" ");
      if (detail.textContent !== next) detail.textContent = next;
      actions.textContent = value.id ? (release && current ? "Previous build" : "Build run") : "GitHub Actions";
      actions.href = "https://github.com/" + repo + "/actions" + (value.id ? "/runs/" + value.id : "");
      delivery.hidden = !value.deliveryId;
      if (value.deliveryId) delivery.href = "https://github.com/" + repo + "/actions/runs/" + value.deliveryId;
      else delivery.removeAttribute("href");
      unlinked.hidden = !historical;
      if (historical) unlinked.href = "https://github.com/" + repo + "/actions/runs/" + historical;
      else unlinked.removeAttribute("href");
    }
  }

  async function poll() {
    if (busy || document.hidden || now() < pollAt) return;
    busy = true;
    pollAt = now() + 15_000;
    try {
      const response = await get("/api/github-build-status", {
        credentials: "same-origin", cache: "no-store", redirect: "error",
        signal: AbortSignal.timeout(7000), headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error("No status snapshot");
      const data = await response.json();
      if (data.schema !== 1 || !data.repos || Array.isArray(data.repos)) throw new Error("Invalid snapshot");
      if (renderTerminal || onAiEvidence || onBackupEvidence) terminalSnapshot = data;
      for (const repo of Object.keys(repos)) {
        const snapshot = Object.hasOwn(data.repos, repo) ? data.repos[repo] : null;
        if (!Array.isArray(snapshot?.runs) || !Number.isSafeInteger(snapshot.fetched)
            || snapshot.fetched > now() + 30_000) {
          records.set(repo, { error: true, fetched: now() });
          continue;
        }
        const existing = records.get(repo);
        if (existing && !existing.error && snapshot.fetched < existing.fetched) continue;
        records.set(repo, { runs: snapshot.runs, job: snapshot.job, jobs: Array.isArray(snapshot.jobs) ? snapshot.jobs : [], fetched: snapshot.fetched });
      }
    } catch {
      for (const repo of Object.keys(repos)) {
        if (!records.has(repo)) records.set(repo, { error: true, fetched: now() });
      }
    } finally {
      busy = false;
      render();
    }
  }
  render();
  poll();
  setInterval(poll, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { render(); poll(); } });
  return render;
}
