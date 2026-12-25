import { describe, expect, it } from "vitest";
import { backupStatus, privateBackupHost } from "../../deployment-console/private-backup-status.js";

describe("private standby status", () => {
  const now = 1700000000000;
  const sample = {
    source: "standby-monitor",
    tunnel: { state: "online", observed_at: now - 5_000 },
    terminal: { state: "offline", observed_at: now - 5_000 },
    sync: { observed_at: now - 60_000, completed: 4, total: 4 },
  };
  it("limits host resolution to private dashboard", () => {
    expect(privateBackupHost("osher.cc")).toBeNull();
    expect(privateBackupHost("deploy.osher.cc.example")).toBeNull();
    expect(privateBackupHost("deploy.osher.cc")).toBe(["backup", "osher", "cc"].join("."));
  });
  it("separates tunnel, terminal and successful sync from failover", () => {
    expect(backupStatus(sample, now)).toMatchObject({
      tunnel: "online", terminal: "offline", syncState: "complete", count: "4/4",
      role: "Standby · automatic failover not verified",
    });
  });
  it("does not claim fresh status indefinitely or accept future timestamps", () => {
    expect(backupStatus(sample, now + 3600_000)).toMatchObject({
      tunnel: "unverified", terminal: "unverified", syncState: "stale",
    });
    expect(backupStatus(sample, now - 100_000)).toMatchObject({
      tunnel: "unverified", terminal: "unverified", syncState: "unverified",
    });
  });
  it("summarizes only independently fresh checks, not failover", () => {
    const allOnline = {...sample, terminal: {...sample.terminal, state: "online"}};
    expect(backupStatus(allOnline, now)).toMatchObject({summary:"checks-confirmed", tunnelAt:now-5_000, terminalAt:now-5_000});
    expect(backupStatus(sample, now).summary).toBe("attention");
    expect(backupStatus(allOnline, now + 3600_000)).toMatchObject({summary:"unverified", tunnelAt:now-5_000});
    expect(backupStatus(allOnline, now + 8*86400_000)).toMatchObject({summary:"unverified", tunnelAt:null, terminalAt:null});
    expect(backupStatus({...allOnline, sync:{...sample.sync, completed:3}}, now).summary).toBe("attention");
  });
  it("rejects malformed or absent provenance", () => {
    expect(backupStatus(null, now).syncState).toBe("unverified");
    expect(backupStatus({...sample, source: "unknown"}, now).tunnel).toBe("unverified");
    expect(backupStatus({...sample, sync: {...sample.sync, completed: 5}}, now).syncState).toBe("unverified");
  });
});
