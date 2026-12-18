const api = "https://api.github.com";
const repos = {
  "shalev-os/oshercc": { sites: ["osher.cc", "deploy.osher.cc"], workflow: "deploy.yml" },
  "shalev-os/mazonhaosher": { sites: ["mazonhaosher.co.il"], workflow: "deploy.yml" },
};
const validId = id => Number.isSafeInteger(id) && id > 0;
const active = run => ["queued", "in_progress", "waiting", "pending", "requested"].includes(run?.status);
const validSha = sha => typeof sha === "string" && /^[a-f0-9]{40}$/.test(sha);
const workflowName = run => String(run.path ?? "").split("@")[0];
const freshnessLimit = 5 * 60_000;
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
  ["Build site", "Building site"],
  ["Build deployment console", "Building dashboard"],
  ["Upload site artifact", "Uploading site artifact"],
  ["Upload console artifact", "Uploading dashboard artifact"],
  ["Deliver expiring GitHub artifact links", "Sending build to server"],
]);

export function selectGitHubRuns(repo, rows) {
  if (!Object.hasOwn(repos, repo)) return {};
  const list = (Array.isArray(rows) ? rows : []).filter(run => run && run.head_branch === "main"
    && validId(run.id) && validSha(run.head_sha) && run.head_repository?.full_name === repo);
  const order = (a, b) => (Date.parse(b.created_at) - Date.parse(a.created_at)) || b.id - a.id;
  const build = list.filter(run => workflowName(run) === ".github/workflows/" + repos[repo].workflow
    && ["push", "workflow_dispatch", "schedule"].includes(run.event)).sort(order)[0];
  const delivery = build && list.filter(run => run.head_sha === build.head_sha
    && workflowName(run) === ".github/workflows/trigger-linux-deploy.yml"
    && run.event === "workflow_run" && Date.parse(run.created_at) >= Date.parse(build.run_started_at)).sort(order)[0];
  return { build, delivery };
}

export function githubRunStatus(record, sites = [], now = Date.now()) {
  if (!record) return { headline: "Checking GitHub Actions", detail: "" };
  if (record.error || now - record.fetched > freshnessLimit) {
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
  } else if (sites.length && sites.every(s => validSha(s.release) && s.release === build.head_sha)) {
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

export function mountGitHubBuildStatus(container, siteSnapshot, { get = (...args) => globalThis.fetch(...args), now = Date.now } = {}) {
  const records = new Map();
  const lastJobs = new Map();
  const requests = [];
  let blockUntil = 0;
  let pollAt = 0;
  let busy = false;
  const elements = Object.entries(repos).map(([repo, config]) => {
    const row = document.createElement("p"), label = document.createElement("strong");
    const state = document.createElement("span"), detail = document.createElement("small");
    const actions = document.createElement("a"), delivery = document.createElement("a");
    label.textContent = config.sites.join(" / ") + ": ";
    delivery.textContent = "Delivery run";
    row.append(label, state, document.createTextNode(" "), actions, document.createTextNode(" "), delivery, document.createElement("br"), detail);
    container.append(row);
    return { repo, config, state, detail, actions, delivery };
  });

  function render() {
    const siteState = siteSnapshot();
    for (const { repo, config, state, detail, actions, delivery } of elements) {
      const sites = Array.isArray(siteState) ? siteState.filter(s => config.sites.includes(s.domain)) : [];
      const trustedSites = sites.length === config.sites.length ? sites : [];
      const value = githubRunStatus(records.get(repo), trustedSites, now());
      if (state.textContent !== value.headline) state.textContent = value.headline;
      if (detail.textContent !== value.detail) detail.textContent = value.detail;
      actions.textContent = value.id ? "Build run" : "GitHub Actions";
      actions.href = "https://github.com/" + repo + "/actions" + (value.id ? "/runs/" + value.id : "");
      delivery.hidden = !value.deliveryId;
      if (value.deliveryId) delivery.href = "https://github.com/" + repo + "/actions/runs/" + value.deliveryId;
    }
  }

  async function query(path) {
    const time = now();
    while (requests.length && time - requests[0] >= 3_600_000) requests.shift();
    if (time < blockUntil) throw new Error("GitHub backoff active");
    if (requests.length >= 42) {
      blockUntil = requests[0] + 3_600_000;
      throw new Error("GitHub polling budget reached");
    }
    requests.push(time);
    const response = await get(api + path, { credentials: "omit", referrerPolicy: "no-referrer",
      redirect: "error", signal: AbortSignal.timeout(7000), headers: { Accept: "application/vnd.github+json" } });
    if ([403, 429].includes(response.status)) blockUntil = time + 5 * 60_000;
    if (!response.ok) throw new Error("GitHub unavailable");
    return response.json();
  }

  async function poll() {
    if (busy || document.hidden || now() < pollAt || now() < blockUntil) return;
    busy = true;
    try {
      for (const { repo } of elements) {
        const old = records.get(repo);
        // Unchanged, idle repositories are polled infrequently so GitHub's public quota is not saturated.
        if (old && !active(old.build) && !active(old.delivery) && now() - old.fetched < (old.error ? 30_000 : 180_000)) continue;
        try {
          const response = await query("/repos/" + repo + "/actions/runs?branch=main&per_page=24");
          if (!Array.isArray(response.workflow_runs)) throw new Error("Invalid GitHub snapshot");
          const pair = selectGitHubRuns(repo, response.workflow_runs);
          const current = active(pair.build) ? pair.build : null;
          let job = current?.id && old?.build?.id === current.id ? old.job : null;
          if (current?.status === "in_progress" && now() - (lastJobs.get(repo) ?? 0) >= 20_000) {
            lastJobs.set(repo, now());
            try {
              const response = await query("/repos/" + repo + "/actions/runs/" + current.id + "/jobs?per_page=15");
              job = Array.isArray(response.jobs) ? response.jobs.find(j => j.status === "in_progress") : null;
            } catch { job = null; }
          }
          records.set(repo, { ...pair, job, fetched: now() });
        } catch {
          records.set(repo, { error: true, fetched: now() });
        }
      }
    } finally {
      busy = false;
      pollAt = now() + 15_000;
      render();
    }
  }
  render();
  poll();
  setInterval(poll, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { render(); poll(); } });
  return render;
}
