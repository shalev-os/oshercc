import {describe, expect, it} from "vitest";
import {renderDeployRun} from "../../deployment-console/deploy-run-view.js";

const view = {
  domain:"portfolio.example",tool:"npm",title:"Publishing release",summary:"Files validated",elapsedMs:92312,
  elapsedKind:"exact",stepAgeMs:12345,progressPercent:42,progressLabel:"Reported build progress",
  remaining:{lowMs:23000,highMs:41000,samples:4},stale:false,active:true,
};

describe("deploy run presentation", () => {
  it("renders exposed progress, times, state, and historical range without adding focus stops", () => {
    const panel=document.createElement("section");
    renderDeployRun(panel,view);
    expect(panel.hidden).toBe(false);
    expect(panel.getAttribute("aria-label")).toBe("Deployment run");
    expect(panel.querySelector('[role="status"]')?.textContent).toBe("Running");
    expect(panel.querySelector("progress")?.getAttribute("aria-label")).toBe("Reported deployment progress");
    expect(panel.querySelector("progress")?.value).toBe(42);
    expect(panel.querySelector(".deploy-run-tool")?.textContent).toBe("npm");
    expect(panel.querySelector("p.deploy-run-estimate")?.textContent).toContain("23s to 41s · Based on 4 comparable runs");
    expect([...panel.querySelectorAll("dd")].map(el=>el.textContent)).toEqual(["1m 32s","12s"]);
    expect(panel.querySelectorAll("a, button, input, [tabindex]")).toHaveLength(0);
  });
  it("keeps nodes stable, shows lower bound, hides stale estimate and unknown progress, and uses plain text", () => {
    const panel=document.createElement("section");
    renderDeployRun(panel,view);
    const heading=panel.querySelector("h3");
    renderDeployRun(panel,{...view,title:"<img src=x onerror=alert(1)>",elapsedKind:"minimum",progressPercent:null,progressLabel:null,stale:true});
    expect(panel.querySelector("h3")).toBe(heading);
    expect(panel.querySelector("img")).toBeNull();
    expect(panel.querySelector('[role="status"]')?.textContent).toContain("Updates are stale");
    expect(panel.querySelector("dd")?.textContent).toBe("At least 1m 32s");
    expect(panel.querySelector("progress")?.hidden).toBe(true);
    expect(panel.querySelector<HTMLElement>(".deploy-run-estimate")?.hidden).toBe(true);
    renderDeployRun(panel,null);
    expect(panel.hidden).toBe(true);
  });
  it("does not invent elapsed, progress or an estimate for absent or malformed data", () => {
    const panel=document.createElement("div");
    renderDeployRun(panel,{...view,elapsedKind:null,stepAgeMs:-1,progressPercent:101,remaining:{lowMs:5000,highMs:1000,samples:8},active:false});
    expect(panel.getAttribute("role")).toBe("region");
    expect(panel.querySelector('[role="status"]')?.textContent).toBe("Not running");
    expect([...panel.querySelectorAll("dd")].map(el=>el.textContent)).toEqual(["Unknown","Unknown"]);
    expect(panel.querySelector("progress")?.hidden).toBe(true);
    expect(panel.querySelector<HTMLElement>(".deploy-run-estimate")?.hidden).toBe(true);
  });
});
