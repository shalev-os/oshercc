import {describe, expect, it} from "vitest";
import {releaseReadiness, renderReleaseReadiness} from "../../deployment-console/release-readiness.js";

const now = Date.parse("2026-12-17T16:00:00Z");
const stamp = (minutes = 0) => new Date(now + minutes * 60000).toISOString();
const sha = "a".repeat(40);
const site = {domain:"one.internal",name:"One",online:true,release:sha,lastCheck:stamp(-2),building:false,deploying:false};
const proof = {site:site.domain,component:"Deploy",level:"success",time:stamp(-3),
  details:{healthCheck:"passed",outcome:"published",commit:sha}};

describe("private release readiness", () => {
  it("recognizes only exact retained successful publication evidence", () => {
    expect(releaseReadiness([site], [proof], stamp(), stamp(), false, now).cards[0]).toMatchObject({
      release:"aaaaaaaaaaaa",build:"Idle",online:"Reported online",proof:"Passed at publication · 2026-12-17 15:57:00 UTC",
    });
    for (const wrong of [{...proof,site:"other.internal"}, {...proof,level:"error"}, {...proof,time:stamp(2)},
      {...proof,details:{...proof.details,commit:"b".repeat(40)}}, {...proof,details:{...proof.details,healthCheck:"failed"}}]) {
      expect(releaseReadiness([site],[wrong],stamp(),stamp(),false,now).cards[0].proof).toBe("No matching publication proof retained");
    }
  });
  it("distinguishes failed state from unknown proof and highlights explicit failures", () => {
    const result=releaseReadiness([site,{...site,name:"Failed",failed:true}],[],stamp(-6),stamp(-6),true,now);
    expect(result.snapshot).toMatch(/^Stale status/);
    expect(result.cards[0]).toMatchObject({name:"Failed",build:"Deploy failed",attention:true});
    expect(result.cards[1].proof).toContain("Unknown");
    const unknown=releaseReadiness([{name:"Unknown"}],[],null,null,false,now).cards[0];
    expect(unknown).toMatchObject({release:"Unknown",build:"Build state unknown",online:"Availability unknown",attention:false});
  });
  it("never presents old status as current and independently rejects a bad event feed", () => {
    const stale=releaseReadiness([site],[proof],stamp(-6),stamp(),false,now).cards[0];
    expect(stale.online).toBe("Previously reported online — unverified now");
    expect(stale.proof).toMatch(/^Passed at publication/);
    const badFeed=releaseReadiness([site],[proof],stamp(),stamp(),false,now,true).cards[0];
    expect(badFeed.online).toBe("Reported online");
    expect(badFeed.proof).toMatch(/^Unknown/);
  });
  it("limits the panel to the private hostname and opens existing verification details", () => {
    document.body.innerHTML='<section><div id="sites"></div></section><details><div id="operations-verification"></div></details>';
    const anchor=document.getElementById("sites");
    const data={sites:[site],events:[proof],statusAt:stamp(),logAt:stamp(),unavailable:false};
    renderReleaseReadiness({hostname:"osher.cc"},anchor,data);
    expect(document.querySelector(".release-readiness")).toBeNull();
    renderReleaseReadiness({hostname:"deploy.osher.cc.example"},anchor,data);
    expect(document.querySelector(".release-readiness")).toBeNull();
    renderReleaseReadiness({hostname:"deploy.osher.cc"},anchor,data);
    expect(document.querySelector(".release-readiness")?.textContent).toContain("Release readiness");
    document.querySelector<HTMLAnchorElement>(".release-readiness a")?.click();
    expect(document.querySelector("details")?.open).toBe(true);
  });
});
