import { describe, expect, it } from "vitest";
import { deploymentEvidenceForSite, reconcileDeploymentObservations } from "../../deployment-console/deploy-run-evidence.js";
const now = Date.parse("2026-12-17T20:00:00Z");
const at = (seconds: number) => new Date(now + seconds * 1000).toISOString();
const commit = "a".repeat(40);
const site = { domain: "deploy.osher.cc", deploying: true, building: true, lastCheck: at(-60), release: commit };
const opts = { sampleAt: at(0), eventsAt: at(0), now };
function event(seconds: number, component: string, details: Record<string, unknown>, domain = site.domain) {
  return { time: at(seconds), component, site: domain, level: "info", details };
}
const start = event(-60, "Deploy", { phase: "started" });
const render = event(-4, "Build", { tool: "Vite", phase: "render" });
describe("deployment telemetry evidence", () => {
  it("shows verified milestones and the real phase but no ETA when history is sparse", () => {
    const v = deploymentEvidenceForSite(site, [render, start], opts);
    expect(v).toMatchObject({ title: "Rendering output chunks", tool: "Vite", elapsedMs: 60_000, elapsedKind: "exact",
      stepAgeMs: 4000, progressPercent: 50, remaining: null });
  });
  it("does not attribute the previous run or another site's events to a current one", () => {
    const v = deploymentEvidenceForSite({ ...site, lastCheck: at(-12) },
      [start, event(-7, "Build", { tool: "Vite", phase: "render" }, "osher.cc")], { ...opts, observedAt: now - 5000 });
    expect(v).toMatchObject({ title: "Checking release", tool: null, elapsedMs: 5000, elapsedKind: "minimum", progressPercent: null, remaining: null });
  });
  it("works with compatible build-phase evidence but does not invent an elapsed clock or progress", () => {
    const v = deploymentEvidenceForSite(site, [render], opts);
    expect(v).toMatchObject({ title: "Rendering output chunks", elapsedMs: null, progressPercent: null, remaining: null });
    expect(deploymentEvidenceForSite(site, [start, render], { ...opts, sampleAt: at(-360) })).toMatchObject({
      stale: true, elapsedMs: null, progressPercent: null, remaining: null,
    });
  });
  it("shows verified GitHub artifact and host phases without inventing a build milestone", () => {
    const download = event(-17, "Build", { phase: "downloading" });
    const health = event(-3, "Deploy", { phase: "health" });
    expect(deploymentEvidenceForSite(site, [start, download], opts)).toMatchObject({
      title: "Downloading build from GitHub", tool: "GitHub Actions", progressPercent: 25,
    });
    expect(deploymentEvidenceForSite(site, [start, download, health], opts)).toMatchObject({
      title: "Checking site availability", tool: null, stepAgeMs: 3000, progressPercent: 25,
    });
    expect(deploymentEvidenceForSite({ ...site, lastCheck: at(-12) }, [download], opts)?.title).toBe("Checking release");
  });
  it("shows npm only when the current run reports npm evidence", () => {
    const notice = { ...event(-20, "Build", { tool: "npm", package: "example" }), level: "warning" };
    const installed = event(-10, "Build", { tool: "npm", packages: 42, durationSeconds: 12 });
    expect(deploymentEvidenceForSite(site, [start, notice], opts)).toMatchObject({
      title: "Installing dependencies", tool: "npm",
    });
    expect(deploymentEvidenceForSite(site, [start, notice, installed], opts)).toMatchObject({
      title: "Dependencies installed", tool: "npm",
    });
    expect(deploymentEvidenceForSite(site, [start, notice, installed, render], opts)).toMatchObject({
      title: "Rendering output chunks", tool: "Vite",
    });
  });
  it("requires comparable retained history before showing a range", () => {
    const sample = Array.from({ length: 5 }, (_, i) => {
      const t = -500 - i * 240;
      return [event(t, "Deploy", { phase: "started" }), event(t + 50, "Build", { outcome: "built" }),
        event(t + 95 + i * 10, "Deploy", { outcome: "published", healthCheck: "passed", commit })];
    }).flat();
    expect(deploymentEvidenceForSite(site, [...sample, start, render], opts)?.remaining)
      .toEqual({ lowMs: 45000, highMs: 65000, samples: 5 });
  });
  it("does not treat a successful systemd job as a publication and verifies 100% only after publication", () => {
    const idle = { ...site, deploying: false, building: false };
    const finished = event(-12, "Build", { phase: "finished" });
    const publish = event(-5, "Deploy", { outcome: "published", healthCheck: "passed", commit });
    expect(deploymentEvidenceForSite(site, [start, finished], opts)?.progressPercent).toBe(50);
    expect(deploymentEvidenceForSite(idle, [start, finished], opts)).toBeNull();
    expect(deploymentEvidenceForSite(idle, [start, event(-12, "Build", { outcome: "built" }), publish], opts))
      .toMatchObject({ progressPercent: 100, elapsedMs: 55_000, active: false, remaining: null });
    expect(deploymentEvidenceForSite({ ...idle, release: "b".repeat(40) }, [start, finished, publish], opts)).toBeNull();
  });
});

describe("retaining the elapsed anchor", () => {
  it("keeps the same anchor on refresh and tab reload, ignores older status, then resets for a new check", () => {
    const first = reconcileDeploymentObservations(null, [site], at(-10), now);
    const reloaded = JSON.parse(JSON.stringify(first));
    const refreshed = reconcileDeploymentObservations(reloaded, [{ ...site, building: false }], at(-5), now);
    expect(refreshed.runs[site.domain].since).toBe(now - 10_000);
    const idle = { ...site, deploying: false, building: false };
    expect(reconcileDeploymentObservations(refreshed, [idle], at(-9), now)).toBe(refreshed);
    const newRun = { ...site, lastCheck: at(-3) };
    expect(reconcileDeploymentObservations(refreshed, [newRun], at(-1), now).runs[site.domain].since).toBe(now - 1000);
    expect(reconcileDeploymentObservations(refreshed, [idle], at(0), now).runs[site.domain]).toBeUndefined();
  });
});
