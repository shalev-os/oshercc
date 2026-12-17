import { describe, expect, it } from "vitest";
import { commandCenterModel, renderCommandCenter, snapshotFresh } from "../../deployment-console/command-center.js";

const now = Date.parse("2026-12-17T19:00:00Z");
const current = new Date(now).toISOString();
const at = (delay: number) => new Date(now + delay).toISOString();
const data = {
  sampled: current, eventsUpdated: current,
  sites: [
    { domain: "osher.cc", online: true, failed: true, timer: true },
    { domain: "other.example", online: false, failed: false, timer: false },
    { domain: "unknown.example", manualDeploy: true, timer: false },
  ],
  security: { integrity: "changes" },
  host: { disk: { used: 88, total: 100 } },
};

describe("command center", () => {
  it("ranks observed availability first without conflating a deployment failure with an outage", () => {
    const view = commandCenterModel(data, { now });
    expect(view).toMatchObject({ state: "current", online: 1, unknown: 1, sites: 3 });
    expect(view.signals.map(item => item.priority)).toEqual([0, 1, 1, 2, 2]);
    expect(view.signals[0].title).toContain("other.example did not pass");
    expect(view.signals[1].title).toContain("osher.cc reported a failed deployment");
  });
  it("never presents old or unavailable status as current", () => {
    expect(commandCenterModel({ ...data, sampled: at(-300_001) }, { now })).toEqual({ state: "stale", signals: [] });
    expect(commandCenterModel(data, { now, stale: true })).toEqual({ state: "stale", signals: [] });
    expect(commandCenterModel(null, { now, stale: true })).toEqual({ state: "stale", signals: [] });
    expect(snapshotFresh(at(61_000), now)).toBe(false);
    expect(snapshotFresh(at(-300_000), now)).toBe(true);
  });
  it("marks old logs separately from fresh host status and ignores intentionally timerless deployment", () => {
    expect(commandCenterModel({
      ...data, eventsUpdated: at(-400_000),
      sites: [{ domain: "test.example", online: true, timer: false, manualDeploy: true }],
      security: { integrity: "clean" }, host: { disk: { used: 0, total: 0 } },
    }, { now }).signals.map(item => item.title)).toEqual(["Retained event evidence is stale or unavailable"]);
  });
  it("keeps the demo inert and renders text rather than markup", () => {
    const el = document.createElement("section");
    el.innerHTML = '<span data-command="freshness"></span><b data-command="headline"></b><p data-command="impact"></p><ol data-command="signals"></ol>';
    const unsafe = { ...data, sites: [{ domain: "<b>x</b>", online: false, timer: true }] };
    el.hidden = true;
    renderCommandCenter(el, unsafe, { now });
    expect(el.querySelector("li")).toBeNull();
    el.hidden = false;
    renderCommandCenter(el, unsafe, { now });
    expect(el.querySelector("li b")).toBeNull();
    expect(el.querySelector("li")?.textContent).toContain("<b>x</b>");
    expect(el.querySelector("li a")?.getAttribute("href")).toBe("#sites-heading");
  });
});
