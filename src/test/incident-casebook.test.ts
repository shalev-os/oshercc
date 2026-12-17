import { webcrypto } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { filterIncidentCases, incidentCaseId, mountIncidentCasebook, readIncidentCases, saveIncidentCase } from "../../deployment-console/incident-casebook.js";

const event = { time: "2026-12-17T18:45:22Z", level: "warning", site: "private-site.example",
  component: "AIDE", message: "PRIVATE-MESSAGE", details: { path: "/private/file" } };

describe("Incident casebook", () => {
  beforeEach(() => {
    vi.stubGlobal("crypto", webcrypto);
    localStorage.clear();
    document.body.innerHTML = "<div id='triage'></div>";
  });

  it("uses a stable opaque identifier without storing event evidence", async () => {
    const id = await incidentCaseId(event);
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(await incidentCaseId({ ...event, time: "2026-12-17T18:45:22.000Z", details: { path: "/different" } })).toBe(id);
    expect(await incidentCaseId({ ...event, time: "2026-12-17T18:45:23Z" })).not.toBe(id);
    expect(await incidentCaseId({ ...event, time: "invalid" })).toBeNull();
    saveIncidentCase(localStorage, { id, title: "My investigation", notes: "Operator note", status: "Completed", event });
    expect(localStorage.getItem("osher.incident-cases.v1")).not.toMatch(/PRIVATE-MESSAGE|private-site|private\/file/);
    expect(filterIncidentCases(readIncidentCases(localStorage), "active", "")).toHaveLength(0);
    expect(filterIncidentCases(readIncidentCases(localStorage), "completed", "operator")).toHaveLength(1);
  });

  it("tracks an incident, protects unsaved notes, and restores/copies the saved case", async () => {
    const root = document.getElementById("triage")!;
    const clipboard = vi.fn(async () => {});
    const casebook = mountIncidentCasebook(root, localStorage, clipboard);
    await casebook.track(event);
    expect(document.activeElement).toBe(root.querySelector("form input"));
    expect(readIncidentCases(localStorage)).toHaveLength(0);
    const editor = root.querySelector("form")!;
    editor.querySelector("input")!.value = "Investigate integrity";
    editor.querySelector("textarea")!.value = "Compare to reviewed release";
    await casebook.track({ ...event, site: "other" });
    expect(root.querySelector("[role=status]")!.textContent).toMatch(/Save or cancel/);
    expect(editor.querySelector("textarea")!.value).toBe("Compare to reviewed release");
    editor.querySelector("select")!.value = "Completed";
    editor.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(root.querySelector("ul")!.textContent).toContain("Investigate integrity · Completed");
    const button = (text: string) => [...root.querySelectorAll("button")].find(button => button.textContent === text)!;
    button("Copy saved handoff").click();
    await vi.waitFor(() => expect(clipboard).toHaveBeenCalledWith(expect.stringContaining("Operator notes: Compare to reviewed release")));
    expect(clipboard.mock.calls.flat().join()).not.toMatch(/PRIVATE-MESSAGE|private-site|private\/file/);
    root.replaceChildren();
    mountIncidentCasebook(root, localStorage, clipboard);
    root.querySelector("select")!.value = "completed";
    root.querySelector("select")!.dispatchEvent(new Event("change"));
    button("Investigate integrity · Completed").click();
    expect(root.querySelector<HTMLTextAreaElement>("form textarea")!.value).toBe("Compare to reviewed release");
    button("Delete saved case").click();
    expect(readIncidentCases(localStorage)).toHaveLength(1);
    button("Delete this case").click();
    expect(readIncidentCases(localStorage)).toHaveLength(0);
  });
});
