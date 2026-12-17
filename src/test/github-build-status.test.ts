import { describe, expect, it } from "vitest";
import { githubRunStatus, selectGitHubRuns } from "../../deployment-console/github-build-status.js";

const repo = "shalev-os/oshercc";
const now = Date.parse("2026-12-17T21:45:45Z");
const head_sha = "a".repeat(40);
const build = { id: 3, path: ".github/workflows/deploy.yml", head_branch: "main", head_sha,
  head_repository: { full_name: repo }, event: "push", created_at: "2026-12-17T21:44:01Z",
  run_started_at: "2026-12-17T21:44:45Z", status: "completed", conclusion: "success" };
const delivery = { ...build, id: 4, path: ".github/workflows/trigger-linux-deploy.yml",
  event: "workflow_run", created_at: "2026-12-17T21:45:15Z", conclusion: "failure" };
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
