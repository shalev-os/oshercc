import { describe, expect, it } from "vitest";
import { monitoringCoverage } from "../../deployment-console/monitoring-coverage.js";

const now = Date.parse("2026-12-17T21:00:00Z");
const date = new Date(now - 1000).toISOString();
const security = { auditActive: true, audit: { lost: 3 }, fail2ban: false,
  integrityTimer: true, integrity: "changes" };
const ev = { time: date, site: "server", component: "Lynis",
  details: { warningCount: 2, suggestionCount: 5, hardeningIndex: 76 } };
describe("security monitoring coverage", () => {
  it("distinguishes inactive services, evidence loss, and hardening findings", () => {
    const view = monitoringCoverage({ security, statusAt: date, eventsAt: date, events: [ev], now });
    expect(view.rows.map(x => [x.title,x.fact])).toEqual([["Auditd","Needs review"],
      ["Fail2Ban","Inactive"],["AIDE","Needs review"],["Lynis hardening audit","Needs review"]]);
    expect(view.rows[3].note).toContain("2 warnings");
  });
  it("treats stale or missing evidence as unverified and rejects unsafe scan payloads", () => {
    const view = monitoringCoverage({ security, statusAt: date, eventsAt: date, unavailable: true, events: [
      {...ev, site:"somewhere-else"}, {...ev, details:{...ev.details,hardeningIndex:111}},
    ], now });
    expect(view.rows).toHaveLength(3);
    expect(view.rows.every(x => x.fact === "Unverified")).toBe(true);
  });
});
