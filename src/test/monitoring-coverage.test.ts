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
  it("keeps status and retained log freshness independent", () => {
    const badLogs=monitoringCoverage({security,statusAt:date,eventsAt:date,events:[ev],logUnavailable:true,now});
    expect(badLogs.caption).toBe("Service status current; event feed unverified");
    expect(badLogs.rows[0].fact).toBe("Needs review");
    expect(badLogs.rows[3].fact).toBe("Historical scan");
    const badStatus=monitoringCoverage({security,statusAt:date,eventsAt:date,events:[ev],unavailable:true,now});
    expect(badStatus.caption).toBe("Current sensor state unverified; event feed current");
    expect(badStatus.rows[0].fact).toBe("Unverified");
    expect(badStatus.rows[3].fact).toBe("Needs review");
  });
  it("treats stale or missing evidence as unverified and rejects unsafe scan payloads", () => {
    const view = monitoringCoverage({ security, statusAt: date, eventsAt: date, unavailable: true, events: [
      {...ev, site:"somewhere-else"}, {...ev, details:{...ev.details,hardeningIndex:111}},
    ], now });
    expect(view.rows).toHaveLength(3);
    expect(view.rows.every(x => x.fact === "Unverified")).toBe(true);
  });
});
