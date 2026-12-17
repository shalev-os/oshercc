const storageKey = "osher.incident-cases.v1";
const maxCases = 100;
const maxTitle = 100;
const maxNote = 2000;
const statuses = ["Open", "In progress", "Completed"];
const validId = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const clean = (value, maximum) => typeof value === "string" ? value.trim().slice(0, maximum) : "";

export async function incidentCaseId(event) {
  const stamp = Date.parse(event?.time);
  if (!Number.isFinite(stamp) || typeof event.site !== "string" || typeof event.component !== "string") return null;
  // The fingerprint incorporates incident identity but never persists log fields or evidence.
  const stable = JSON.stringify([new Date(stamp).toISOString(), event.site, event.component,
    event.level, event.message, event.details?.cursor ?? null]);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(stable));
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function normalize(record) {
  if (!record || !validId(record.id) || !statuses.includes(record.status)) return null;
  return { id: record.id, status: record.status, title: clean(record.title, maxTitle) || "Incident case",
    notes: clean(record.notes, maxNote) };
}

export function readIncidentCases(storage) {
  try {
    const items = JSON.parse(storage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(items)) return [];
    return [...new Map(items.slice(0, maxCases).map(normalize).filter(Boolean).map(item => [item.id, item])).values()];
  } catch { return []; }
}

export function saveIncidentCase(storage, record) {
  const item = normalize(record);
  if (!item) throw new Error("Invalid incident");
  const others = readIncidentCases(storage).filter(saved => saved.id !== item.id);
  if (others.length >= maxCases) throw new Error("The casebook is full (100 cases).");
  storage.setItem(storageKey, JSON.stringify([item, ...others]));
  return item;
}

export function filterIncidentCases(records, filter, query) {
  const match = query.trim().toLowerCase();
  return records.filter(item => (filter === "all" || (item.status === "Completed") === (filter === "completed"))
    && [item.title, item.notes, item.status, item.id].some(value => value.toLowerCase().includes(match)));
}

export function incidentHandoff(record) {
  const item = normalize(record);
  if (!item) return "";
  return ["Incident handoff", "Case ID: " + item.id, "Title: " + item.title,
    "Status: " + item.status, "Operator notes: " + (item.notes || "None added.")].join("\n");
}

export function mountIncidentCasebook(parent, storage, writeClipboard) {
  const doc = parent.ownerDocument;
  const node = (tag, label) => {
    const element = doc.createElement(tag);
    if (label) element.textContent = label;
    return element;
  };
  const bind = (label, input) => {
    const wrap = node("label", label);
    wrap.append(input);
    return wrap;
  };
  const select = options => {
    const input = node("select");
    for (const [value, label] of options) {
      const option = node("option", label);
      option.value = value;
      input.append(option);
    }
    return input;
  };
  const action = (label, handler) => {
    const button = node("button", label);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  };
  const panel = node("details");
  panel.className = "incident-casebook";
  const summary = node("summary", "Incident casebook");
  const notice = node("p", "Cases and your notes stick to this browser on this device. No logs are saved or sent. Anyone with this browser profile can read the notes; do not add secrets or personal data.");
  const search = node("input");
  search.type = "search";
  search.maxLength = 120;
  const filter = select([["active", "Active"], ["completed", "Completed"], ["all", "All cases"]]);
  const controls = node("div");
  controls.className = "incident-casebook-controls";
  controls.append(bind("Search cases", search), bind("Show", filter));
  const results = node("ul");
  results.setAttribute("aria-label", "Saved incident cases");
  const editor = node("form");
  editor.hidden = true;
  const title = node("input");
  title.required = true;
  title.maxLength = maxTitle;
  const status = select(statuses.map(value => [value, value]));
  const notes = node("textarea");
  notes.rows = 3;
  notes.maxLength = maxNote;
  const feedback = node("p");
  feedback.setAttribute("role", "status");
  const handoff = node("textarea");
  handoff.readOnly = true;
  handoff.rows = 5;
  handoff.setAttribute("aria-label", "Handoff text");
  handoff.hidden = true;
  let selected;
  let tracking = 0;
  function render() {
    const records = filterIncidentCases(readIncidentCases(storage), filter.value, search.value);
    const rows = records.map(item => {
      const li = node("li");
      const button = action(item.title + " · " + item.status, () => {
        if (!editor.hidden && !close()) return;
        ++tracking;
        open(item);
      });
      button.title = "Case " + item.id;
      li.append(button);
      return li;
    });
    results.replaceChildren(...(rows.length ? rows : [node("li", "No saved cases match. Use Track case on an incident to get started.")]));
  }
  const dirty = () => !editor.hidden && (title.value !== selected.title || status.value !== selected.status || notes.value !== selected.notes);
  function close(force = false) {
    if (!force && dirty()) {
      feedback.textContent = "Save or cancel these changes before opening another case.";
      return false;
    }
    editor.hidden = true;
    removeConfirm.hidden = true;
    handoff.hidden = true;
    handoff.value = "";
    return true;
  }
  function open(item) {
    selected = item;
    editor.hidden = false;
    panel.open = true;
    title.value = item.title;
    status.value = item.status;
    notes.value = item.notes;
    removeConfirm.hidden = true;
    handoff.hidden = true;
    handoff.value = "";
    feedback.textContent = "Case " + item.id.slice(0, 12);
    title.focus();
  }
  const removeConfirm = node("div");
  removeConfirm.hidden = true;
  removeConfirm.append(node("p", "Delete this case and its notes from this device?"),
    action("Delete this case", () => {
      try {
        const retained = readIncidentCases(storage).filter(item => item.id !== selected.id);
        storage.setItem(storageKey, JSON.stringify(retained));
        close(true);
        render();
        feedback.textContent = "Case deleted from this device.";
        summary.focus();
      } catch {
        feedback.textContent = "Could not delete the saved case.";
      }
    }), action("Keep case", () => { removeConfirm.hidden = true; }));
  const remove = action("Delete saved case", () => {
    if (!readIncidentCases(storage).some(item => item.id === selected?.id)) {
      feedback.textContent = "This case is not saved on this device.";
      return;
    }
    removeConfirm.hidden = false;
    removeConfirm.querySelector("button").focus();
  });
  const save = node("button", "Save case");
  save.type = "submit";
  const copy = action("Copy saved handoff", async () => {
    const item = readIncidentCases(storage).find(record => record.id === selected?.id);
    if (!item || dirty()) {
      feedback.textContent = "Save this case before copying its handoff.";
      return;
    }
    const text = incidentHandoff(item);
    try {
      await writeClipboard(text);
      feedback.textContent = "Saved handoff copied.";
    } catch {
      handoff.hidden = false;
      handoff.value = text;
      handoff.focus();
      handoff.select();
      feedback.textContent = "Clipboard unavailable. Copy the selected handoff text.";
    }
  });
  editor.addEventListener("submit", event => {
    event.preventDefault();
    if (!selected) return;
    try {
      selected = saveIncidentCase(storage, { ...selected, title: title.value, status: status.value, notes: notes.value });
      title.value = selected.title;
      notes.value = selected.notes;
      feedback.textContent = "Saved on this device.";
      filter.value = selected.status === "Completed" ? "completed" : "active";
      search.value = "";
      handoff.hidden = true;
      handoff.value = "";
      render();
    } catch (error) {
      feedback.textContent = error?.message === "The casebook is full (100 cases)."
        ? error.message : "Could not save on this device. Your changes have not been saved.";
    }
  });
  const actions = node("div");
  actions.className = "incident-casebook-controls";
  actions.append(save, copy, remove, action("Cancel edits", () => { ++tracking; close(true); summary.focus(); }));
  editor.append(bind("Case title", title), bind("Status", status), bind("Operator notes", notes), actions, removeConfirm, handoff);
  filter.addEventListener("change", render);
  search.addEventListener("input", render);
  panel.append(summary, notice, controls, results, editor, feedback);
  parent.append(panel);
  render();
  return {
    async track(event) {
      const request = ++tracking;
      if (!close()) return;
      panel.open = true;
      try {
        const id = await incidentCaseId(event);
        if (!id) throw new Error("Invalid incident");
        if (request !== tracking) return;
        open(readIncidentCases(storage).find(item => item.id === id)
          ?? { id, status: "Open", title: "Incident " + id.slice(0, 8), notes: "" });
      } catch {
        if (request === tracking) feedback.textContent = "Could not identify this incident. No case was created.";
      }
    },
  };
}
