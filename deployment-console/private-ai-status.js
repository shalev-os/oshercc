// The private sibling URL is derived only on the private console.
export const privateAiHost = hostname => hostname === "deploy.osher.cc" ? hostname.replace(/^deploy\./, "ai.") : null;

export function privateAiStatus(sample, now = Date.now()) {
  const at = sample?.observed_at;
  const fresh = sample?.source === "local-service-listener" && Number.isSafeInteger(at)
    && at <= now && now - at <= 90_000 && ["online", "offline"].includes(sample.state);
  const state = fresh ? sample.state : "unverified";
  const revision = fresh && typeof sample.ui_revision === "string" && /^[a-f0-9]{40}$/.test(sample.ui_revision)
    ? sample.ui_revision : null;
  const headline = state === "online" ? "Origin online" : state === "offline" ? "Origin offline" : "Origin unverified";
  return {
    state, headline, checkedAt: fresh ? at : null, revision,
    access: "Private · Cloudflare Access; signed-in availability not measured",
    release: revision ? "Installed UI assets match " + revision.slice(0,12) + " · backend revision not verified"
      : "Direct deployment · installed UI revision unverified",
    traffic: "Not collected for this private workspace",
    fallback: "No dashboard-managed fallback timer",
  };
}

export function mountPrivateAi(host, { onView, onEvents }) {
  const make = (tag, text = "") => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  const link = (text, url) => {
    const a = make("a", text);
    a.href = url;
    a.referrerPolicy = "no-referrer";
    return a;
  };
  const views = [];
  function section(parent, tag, id, before = null) {
    const node = make(tag);
    node.id = id;
    parent.insertBefore(node, before);
    return node;
  }
  const site = make("article");
  site.id = "ai-production-site";
  site.className = "card site-card";
  const top = make("div");
  top.className = "card-top";
  const mark = make("span", "AI");
  mark.className = "site-mark";
  mark.setAttribute("aria-hidden", "true");
  const badge = make("span");
  badge.className = "badge";
  top.append(mark, badge);
  const open = link("Open Osher AI", `https://${host}/`);
  open.className = "site-url";
  const details = make("dl");
  details.id = "ai-site-details";
  for (const [label,key] of [["Availability","headline"],["Access","access"],["Release","release"],["Fallback","fallback"]]) {
    const group = make("div"), value = make("dd");
    group.append(make("dt", label), value);
    details.append(group);
    views.push(view => { value.textContent = view[key]; });
  }
  const toggle = make("button", "Details");
  toggle.className = "mobile-site-details";
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", details.id);
  toggle.setAttribute("aria-label", "Release details for Osher AI");
  toggle.addEventListener("click", () => toggle.setAttribute("aria-expanded", String(toggle.getAttribute("aria-expanded") !== "true")));
  const actions = make("div");
  actions.className = "site-actions";
  const history = make("button", "Service events");
  history.type = "button";
  history.addEventListener("click", onEvents);
  actions.append(history, link("Release verification", "#operations-release-verification"));
  site.append(top, make("h3", host), open, toggle, details, actions);
  const progressAnchor = document.getElementById("deploy-run-empty");
  const progress = section(progressAnchor.parentNode, "details", "ai-deployment-progress", progressAnchor);
  progress.className = "deployment-status-row";
  const progressTop = make("summary"), progressState = make("span");
  progressState.className = "deployment-status-label";
  progressTop.append(make("strong", host), progressState);
  const progressCopy = make("p");
  progressCopy.className = "deployment-status-detail";
  progress.append(progressTop, progressCopy);
  const monitor = document.getElementById("security-coverage");
  const security = section(monitor.parentNode, "p", "ai-security-coverage", monitor.nextSibling);
  const quick = document.querySelector(".command-quick");
  quick.append(link("Osher AI service", "#ai-production-site"));
  const commandNote = section(quick.parentNode, "p", "ai-command-status", quick);
  const privateCard = document.getElementById("private-ai-open").closest("article");
  const privateNote = section(privateCard.querySelector(".private-interface-info"), "p", "ai-interface-origin");
  let current;
  function update(raw, now) {
    const view = privateAiStatus(raw, now);
    const key = JSON.stringify(view);
    if (key === current) return;
    current = key;
    const observed = view.checkedAt === null ? "" : " · checked " + new Date(view.checkedAt).toLocaleTimeString();
    const tone = view.state === "online" ? "ok" : view.state === "offline" ? "error" : "warn";
    badge.textContent = progressState.textContent = view.headline;
    badge.dataset.tone = progressState.dataset.tone = tone;
    progressCopy.textContent = view.release + " · " + view.fallback;
    security.textContent = host + " · " + view.access + ". No chat content is collected.";
    commandNote.textContent = host + " · " + view.headline + observed;
    privateNote.textContent = view.headline + observed;
    for (const render of views) render(view);
    onView(view);
  }
  return { card: site, update };
}
