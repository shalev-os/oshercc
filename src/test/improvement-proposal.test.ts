import { describe, expect, it } from "vitest";
import { showImprovementProposal } from "../../deployment-console/improvement-proposal.js";

describe("improvement proposal preview", () => {
  it.each([
    ["localhost", "?pilot=improvements", true],
    ["127.0.0.1", "?pilot=improvements", true],
    ["[::1]", "?pilot=improvements", true],
    ["localhost", "", false],
    ["osher.cc", "?pilot=improvements", false],
    ["deploy.osher.cc", "", true],
    ["deploy.osher.cc", "?pilot=improvements", true],
    ["deploy.osher.cc.example", "?pilot=improvements", false],
  ])("for %s and %s exposes the sample only when enabled", (hostname, search, expected) => {
    const panel = document.createElement("section");
    panel.hidden = true;
    expect(showImprovementProposal({ hostname, search }, panel)).toBe(expected);
    expect(panel.hidden).toBe(!expected);
  });
});
