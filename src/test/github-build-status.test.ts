// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { compactDeploymentStatus, deploymentWorkflow, githubRunStatus, mountGitHubBuildStatus, selectGitHubRuns } from "../../deployment-console/github-build-status.js";

const repo = "shalev-os/oshercc";
const now = Date.parse("2026-12-17T21:45:45Z");
const head_sha = "a".repeat(40);
const build = { id: 3, path: ".github/workflows/deploy.yml", head_branch: "main", head_sha,
  head_repository: { full_name: repo }, event: "push", created_at: "2026-12-17T21:44:01Z",
  run_started_at: "2026-12-17T21:44:45Z", status: "completed", conclusion: "success" };
const delivery = { ...build, id: 4, path: ".github/workflows/trigger-linux-deploy.yml",
  event: "workflow_run", source_run_id: 3, created_at: "2026-12-17T21:45:15Z", conclusion: "failure" };
const snapshot = (extra = {}) => ({ build, delivery, fetched: now, ...extra });

describe("GitHub build status", () => {
  it("shows the exact current npm step without server deployment", () => {
    const view = githubRunStatus(snapshot({
      build: { ...build, status: "in_progress", conclusion: null },
      delivery: null, job: { steps: [{ name: "Install dependencies", status: "in_progress" }] }
    }), [], now);
    expect(view.headline).toBe("Building in GitHub");
    expect(view.detail).toContain("Installing dependencies (npm)");
    expect(view.detail).toContain("Elapsed: 1m 0s");
  });
  it("distinguishes successful CI and failed delivery", () => {
    expect(githubRunStatus(snapshot(), [], now).headline).toBe("GitHub build succeeded · Delivery did not succeed");
  });
  it("never infers publication from successful delivery", () => {
    expect(githubRunStatus(snapshot({ delivery: { ...delivery, conclusion: "success" } }), [], now).detail)
      .toContain("Waiting for the server");
    expect(githubRunStatus(snapshot(), [{ release: head_sha }], now).headline).toContain("Serving on server");
  });
  it("ignores prior attempts, foreign repositories and untrusted workflows", () => {
    const rows = [build, delivery, { ...delivery, id: 5, head_sha: "b".repeat(40) },
      { ...delivery, id: 6, head_repository: { full_name: "other/repo" } },
      { ...delivery, id: 7, created_at: "2026-12-17T21:44:10Z" }, { ...build, id: 8, event: "pull_request" }];
    expect(selectGitHubRuns(repo, rows)).toEqual({ build, delivery });
  });
  it("does not display stale or rejected GitHub data as current", () => {
    expect(githubRunStatus(snapshot({ fetched: now - 310000 }), [], now).headline).toBe("GitHub status unavailable");
  });
});

it("calls the browser Fetch API with its global receiver by default", async () => {
  const receiver = globalThis;
  const fetchWithReceiver = vi.fn(function (this: typeof globalThis) {
    if (this !== receiver) throw new TypeError("Illegal invocation");
    return Promise.resolve(new Response(JSON.stringify({ schema: 1, repos: { [repo]: { fetched: now, runs: [build, delivery] }, "shalev-os/mazonhaosher": { fetched: now, runs: [] } } })));
  });
  vi.stubGlobal("fetch", fetchWithReceiver);
  vi.useFakeTimers();
  try {
    const container = document.createElement("section");
    mountGitHubBuildStatus(container, () => [], { now: () => now });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchWithReceiver).toHaveBeenCalledTimes(1);
    expect(fetchWithReceiver).toHaveBeenCalledWith("/api/github-build-status", expect.objectContaining({ credentials: "same-origin" }));
    expect(container.textContent).toContain("Delivery did not succeed");
    expect(container.textContent).not.toContain("GitHub status unavailable");
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it("keeps the portfolio and dashboard publication status separate", async () => {
  vi.useFakeTimers();
  try {
    const section = document.createElement("section");
    const get = vi.fn(async () => new Response(JSON.stringify({
      schema: 1,
      repos: { [repo]: { fetched: now, runs: [build, delivery, { ...build, id: 7, path: ".github/workflows/deploy-dashboard.yml" }, { ...delivery, id: 8, source_run_id: 7 }] } },
    })));
    mountGitHubBuildStatus(section, () => [
      { domain: "osher.cc", release: head_sha },
      { domain: "deploy.osher.cc", release: "b".repeat(40) },
    ], { get, now: () => now });
    await vi.advanceTimersByTimeAsync(0);
    const rows = [...section.querySelectorAll("details")].map(row => row.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/^osher.cc.*GitHub build succeeded · Serving on server/);
    expect(rows[1]).toMatch(/^deploy.osher.cc.*GitHub build succeeded · Delivery did not succeed/);
    expect(get).toHaveBeenCalledTimes(1);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});

it("links only known sites to their exact manual build workflow", () => {
  expect(deploymentWorkflow("osher.cc")?.href).toBe("https://github.com/shalev-os/oshercc/actions/workflows/deploy.yml");
  expect(deploymentWorkflow("deploy.osher.cc")?.href).toBe("https://github.com/shalev-os/oshercc/actions/workflows/deploy-dashboard.yml");
  expect(deploymentWorkflow("mazonhaosher.co.il")?.label).toBe("Build in GitHub");
  expect(deploymentWorkflow("other.example")).toBeNull();
});

it("keeps the live status truthful during a GitHub refresh and shows only a short warning", () => {
  const site = { domain: "osher.cc", online: true, release: head_sha };
  const value = { headline: "No main-branch build found" };
  expect(compactDeploymentStatus(site, null, value, now).text).toBe("Live");
  expect(compactDeploymentStatus({ ...site, failed: true }, null, value, now).text).toBe("Live · last deploy failed");
  expect(compactDeploymentStatus({ ...site, online: false }, null, value, now).text).toBe("Offline");
  const running = snapshot({ build: { ...build, status: "in_progress" }, delivery: null });
  expect(compactDeploymentStatus(site, running, value, now).text).toBe("Building");
  expect(compactDeploymentStatus(site, snapshot({ delivery: { ...delivery, status: "in_progress" } }), value, now).text).toBe("Live");
  expect(compactDeploymentStatus(site, { ...running, fetched: now - 310000 }, value, now).text).toBe("Live");
});

const mazon = "shalev-os/mazonhaosher";
const catalog = "mazonhaosher.co.il";
const catalogBuild = { ...build, id: 31, head_repository: { full_name: mazon }, created_at: "2026-12-17T21:45:00Z" };
const earlierCatalogBuild = { ...catalogBuild, id: 30, created_at: "2026-12-17T21:44:00Z" };
const catalogDelivery = { ...delivery, id: 33, head_repository: { full_name: mazon }, source_run_id: 31, conclusion: "success" };
const historicalDelivery = { ...catalogDelivery, id: 34, source_run_id: undefined, created_at:"2026-12-17T21:45:25Z" };

it("requires the exact Mazon source ID when a revision is built twice", () => {
  const orphan = selectGitHubRuns(mazon, [earlierCatalogBuild, catalogBuild,
    { ...catalogDelivery, id: 32, source_run_id: 30 }, historicalDelivery], catalog);
  expect(orphan).toEqual({ build: catalogBuild, delivery: undefined, unlinked: historicalDelivery });
  const view = githubRunStatus({ ...orphan, fetched: now }, [], now);
  expect(view.headline).toBe("GitHub build succeeded · Publication not confirmed");
  expect(view.deliveryId).toBeUndefined();
  const paired = selectGitHubRuns(mazon, [earlierCatalogBuild, catalogBuild, catalogDelivery, historicalDelivery], catalog);
  expect(paired.delivery).toEqual(catalogDelivery);
  expect(paired.unlinked).toEqual(historicalDelivery);
  expect(githubRunStatus({ ...paired, fetched: now }, [], now).headline).toBe("GitHub build succeeded · Delivery workflow passed");
});
it("links a historical unbound Mazon delivery separately from current build progress", async () => {
  vi.useFakeTimers();
  try {
    const section = document.createElement("section");
    const get = async () => new Response(JSON.stringify({ schema: 1, repos: {
      [mazon]: { fetched: now, runs: [catalogBuild, historicalDelivery] },
    } }));
    mountGitHubBuildStatus(section, () => [], { get, now: () => now });
    await vi.advanceTimersByTimeAsync(0);
    const row = [...section.querySelectorAll("details")].find(item => item.querySelector("strong")?.textContent === catalog);
    expect(row?.textContent).toContain("A historical delivery has no verified source build.");
    expect(row?.textContent).toContain("Publication not confirmed");
    const visible = [...(row?.querySelectorAll<HTMLAnchorElement>("a:not([hidden])") ?? [])];
    expect(visible.map(link => [link.textContent, link.href])).toEqual([
      ["Build run", "https://github.com/shalev-os/mazonhaosher/actions/runs/31"],
      ["Unverified historical delivery", "https://github.com/shalev-os/mazonhaosher/actions/runs/34"],
    ]);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});
