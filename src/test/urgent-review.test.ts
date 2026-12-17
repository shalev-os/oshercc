import { beforeEach, describe, expect, it, vi } from "vitest";

function fixture() {
  const time = new Date().toISOString();
  const status = { sampled: time, sites: [{ domain: "private-host.example", online: false }],
    security: { integrity: "changes" } };
  const event = { site: "server", component: "AIDE", level: "warning", time,
    message: "PRIVATE-MESSAGE", details: { baseline: "changed", path: "/private/app" } };
  return { status, snapshot: { updated: time, entries: [event] }, event };
}

describe("Urgent review", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    document.body.innerHTML = `
      <div hidden><a id="urgent-review-jump" href="#urgent-review-heading">Review urgent items</a></div>
      <p id="urgent-review-live"></p>
      <details id="operations-triage"><summary id="operations-triage-summary">Incident triage</summary>
        <div id="urgent-review"><h3 tabindex="-1" id="urgent-review-heading">Urgent review</h3>
          <p id="urgent-review-notice"></p><p id="urgent-review-rationale"></p><ol id="urgent-review-list"></ol>
        </div>
      </details>`;
  });

  it("orders confirmed current status, ignoring unknowns", async () => {
    const { rankUrgent } = await import("../../deployment-console/urgent-review.js");
    const { status, snapshot } = fixture();
    const result = rankUrgent(status, snapshot);
    expect(result.items.map(({ key }) => key)).toEqual(["offline:private-host.example", "integrity:changes"]);
    expect(result.items[1].event).toBe(snapshot.entries[0]);
    expect(rankUrgent({ ...status, sites: [{ domain: "unknown.example" }], security: {} }, snapshot).items).toEqual([]);
    expect(rankUrgent(status, { ...snapshot, updated: "2020-01-01T00:00:00Z" }).items[1].event).toBeNull();
  });

  it("sends one sanitized private review, opens the existing panel and links its event", async () => {
    const sent = [];
    vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
      if (!options.method) return { ok: true, json: async () => ({ enabled: true, reviewEnabled: true }) };
      sent.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ review: { order: [1, 0], rationale: "Review integrity first." } }) };
    }));
    const { initializeUrgentReview, renderUrgentReview } = await import("../../deployment-console/urgent-review.js");
    const { status, snapshot, event } = fixture();
    const investigate = vi.fn();
    initializeUrgentReview();
    const render = () => renderUrgentReview(status, snapshot, { investigate, live: true });
    render();
    document.getElementById("urgent-review-jump").click();
    expect((document.getElementById("operations-triage") as HTMLDetailsElement).open).toBe(true);
    expect(document.activeElement.id).toBe("urgent-review-heading");
    await vi.waitFor(() => expect(document.querySelector("#urgent-review-list li strong").textContent).toBe("Integrity review required"));
    expect(document.getElementById("urgent-review-rationale").textContent).toMatch(/Review integrity first/);
    const rows = document.querySelectorAll("#urgent-review-list li");
    expect(rows[0].textContent).toContain("Observed: The latest status reports protected-file differences.");
    expect(rows[0].textContent).toContain("Impact: The cause and effect on service are not established.");
    expect(rows[0].textContent).toContain("Evidence: Related event available. It does not establish cause.");
    expect(rows[1].textContent).toContain("Evidence: No related event linked.");
    expect(rows[0].textContent).not.toMatch(/PRIVATE-MESSAGE|private\/app/);
    document.querySelector<HTMLButtonElement>(".urgent-review-event").click();
    expect(investigate).toHaveBeenCalledWith(event, { showExplanation: true });
    render();
    expect(sent).toHaveLength(1);
    expect(sent[0].mode).toBe("review");
    expect(sent[0].candidates.map(({ category }) => category)).toEqual(["http", "integrity"]);
    expect(JSON.stringify(sent)).not.toMatch(/private-host|private\/app|PRIVATE-MESSAGE|"site"|"time"/);
  });

  it("does not call AI in the demo or for stale status, and discards delayed results", async () => {
    let complete;
    const response = new Promise(resolve => { complete = resolve; });
    const fetch = vi.fn(async (_url, options) => options.method
      ? response : { ok: true, json: async () => ({ enabled: true, reviewEnabled: true }) });
    vi.stubGlobal("fetch", fetch);
    const { renderUrgentReview, validUrgentReview } = await import("../../deployment-console/urgent-review.js");
    const { status, snapshot } = fixture();
    const investigate = vi.fn();
    const render = (data, live) => renderUrgentReview(data, snapshot, { investigate, live });
    render(status, false);
    render({ ...status, sampled: "2020-01-01T00:00:00Z" }, true);
    expect(fetch).not.toHaveBeenCalled();
    expect(document.querySelector("#urgent-review-list li").textContent).toContain("Last reported:");
    expect(validUrgentReview({ order: [0, 0], rationale: "Duplicate" }, 2)).toBe(false);
    render(status, true);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    render({ ...status, security: {} }, true);
    complete({ ok: true, json: async () => ({ review: { order: [1, 0], rationale: "Wrong set." } }) });
    await response;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(document.getElementById("urgent-review-rationale").textContent).toBe("");
    expect(document.querySelectorAll("#urgent-review-list li")).toHaveLength(1);
  });
});
