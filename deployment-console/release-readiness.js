const expectedHost = "deploy.osher.cc";
const snapshotLimit = 5 * 60000;
const checkLimit = 15 * 60000;
const validSha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value) && value.length === 40;
const date = value => {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};
const knownTime = (ms, now) => ms !== null && ms <= now + 60000;
const utc = ms => new Date(ms).toISOString().slice(0, 19).replace("T", " ") + " UTC";

export function releaseReadiness(sites, events, statusAt, logAt, unavailable = false, now = Date.now(), logUnavailable = false) {
  const snapshot = date(statusAt);
  const log = date(logAt);
  const stale = unavailable || (knownTime(snapshot, now) && now - snapshot > snapshotLimit);
  const freshLog = !logUnavailable && knownTime(log, now) && now - log <= snapshotLimit;
  const statusFresh = !unavailable && knownTime(snapshot, now) && now - snapshot <= snapshotLimit;
  const latestProof = new Map();
  for (const event of events) {
    const time = date(event?.time);
    const d = event?.details;
    if (!freshLog || !knownTime(time, now) || time > log || event.component !== "Deploy"
        || event.level !== "success" || d?.outcome !== "published" || d.healthCheck !== "passed"
        || typeof event.site !== "string" || !validSha(d.commit)) continue;
    const key = JSON.stringify([event.site, d.commit]);
    if (!latestProof.has(key) || time > latestProof.get(key)) latestProof.set(key, time);
  }
  return {
    snapshot: stale ? (snapshot === null ? "Live status unavailable" : "Stale status · last sample " + utc(snapshot))
      : knownTime(snapshot, now) ? "Status sampled " + utc(snapshot) : "Status snapshot time unknown",
    cards: sites.map(site => {
      const check = date(site.lastCheck);
      const serving = validSha(site.release) ? site.release : null;
      const build = site.failed === true ? "Deploy failed" : site.building === true ? "Building"
        : site.deploying === true ? "Deploying"
        : site.building === false && site.deploying === false ? "Idle" : "Build state unknown";
      const online = site.online === true ? (statusFresh ? "Reported online" : "Previously reported online — unverified now") : site.online === false ? (statusFresh ? "Reported offline" : "Previously reported offline — unverified now") : "Availability unknown";
      const proofTime = serving ? latestProof.get(JSON.stringify([site.domain, serving])) : undefined;
      const proof = !freshLog ? "Unknown · log snapshot unavailable or stale"
        : !serving ? "Unknown · no reported release"
        : proofTime !== undefined ? "Passed at publication · " + utc(proofTime)
        : "No matching publication proof retained";
      return {
        domain: site.domain,
        proofTime,
        name: site.name || site.domain || "Unnamed service",
        release: serving?.slice(0, 12) || "Unknown",
        build, online, attention: site.failed === true || site.online === false,
        check: !knownTime(check, now) ? "Last check unknown"
          : (now - check > checkLimit ? "Older check · " : "") + utc(check),
        proof,
      };
    }).sort((a, b) => Number(b.attention) - Number(a.attention)),
  };
}

const panels = new WeakMap();
const node = (doc, tag, text) => {
  const element = doc.createElement(tag);
  if (text) element.textContent = text;
  return element;
};

export function renderReleaseReadiness({ hostname }, anchor, data) {
  if (hostname !== expectedHost || !anchor?.parentElement) return;
  const doc = anchor.ownerDocument;
  let view = panels.get(anchor);
  if (!view) {
    const panel = node(doc, "section");
    panel.className = "release-readiness";
    panel.setAttribute("aria-labelledby", "release-readiness-heading");
    const head = node(doc, "header");
    const title = node(doc, "h2", "Release readiness");
    title.id = "release-readiness-heading";
    const link = node(doc, "a", "Open release verification");
    link.href = "#operations-verification";
    link.addEventListener("click", () => {
      const detail = doc.getElementById("operations-verification")?.closest("details");
      if (detail) detail.open = true;
    });
    head.append(title, link);
    const status = node(doc, "p");
    status.className = "release-readiness-meta";
    const cards = node(doc, "ul");
    cards.className = "release-readiness-cards";
    status.setAttribute("aria-live", "polite");
    panel.append(head, status, cards, node(doc, "p", "Publication proof is historical, not a current health check. Missing proof is not a failed deployment."));
    anchor.parentElement.before(panel);
    view = { status, cards };
    panels.set(anchor, view);
  }
  const result = releaseReadiness(data.sites, data.events, data.statusAt, data.logAt, data.unavailable, Date.now(), data.logUnavailable);
  // Update the existing site cards when status or the independent event stream refreshes.
  // Do this before the readiness panel's render shortcut: site cards may have been rebuilt.
  const byDomain = new Map(result.cards.map(card => [card.domain, card]));
  for (const row of anchor.querySelectorAll(".site-verification")) {
    const card = byDomain.get(row.dataset.domain);
    row.hidden = !card;
    if (!card) continue;
    const field = row.querySelector("dd");
    if (card.proofTime === undefined) {
      const message = card.proof.startsWith("Unknown") ? card.proof : "No matching verification retained";
      if (field.textContent !== message) {
        field.textContent = message;
      }
      field.title = card.proof;
      continue;
    }
    const dateTime = new Date(card.proofTime).toISOString();
    if (field.firstElementChild?.dateTime !== dateTime) {
      const time = node(doc, "time", utc(card.proofTime));
      time.dateTime = dateTime;
      field.replaceChildren(time);
    }
    field.title = "Historical passed publication check for this release, not current site health.";
  }
  if (view.status.textContent !== result.snapshot) view.status.textContent = result.snapshot;
  const terminal = data.terminal ?? {};
  const availability = terminal.availability === "online" ? "Authenticated terminal online"
    : terminal.availability === "offline" ? "Authenticated terminal offline" : "Terminal availability unverified";
  const terminalCard = { domain: "ssh.osher.cc", name: "ssh.osher.cc", online: terminal.live ? (terminal.availability === "online" ? "Live · authenticated browser" : "Live · origin/server") : availability,
    build: terminal.packaging ?? "Packaging status unavailable", attention: terminal.availability === "offline",
    details: [["Browser availability", availability], ["Publication", terminal.publication ?? "Publication unverified"],
      ["Evidence", terminal.evidence ?? "No current verified serving revision for the terminal."],
      ["Fallback", terminal.timer ?? "Fallback timer unverified"]] };
  const ai = data.ai;
  const aiCard = ai && { domain: ai.host, name: ai.host, online: ai.headline, build: "Direct deployment",
    attention: ai.state === "offline", details:[["Origin", ai.headline], ["Release evidence", ai.release],
      ["Edge access", ai.access], ["Fallback", ai.fallback]] };
  const rows = [...result.cards, terminalCard, ...(aiCard ? [aiCard] : [])].sort((a, b) => Number(b.attention) - Number(a.attention));
  const next = JSON.stringify(rows);
  if (view.last === next) return;
  view.last = next;
  view.cards.replaceChildren(...rows.map(row => {
    const card = node(doc, "li");
    card.dataset.attention = String(row.attention);
    const heading = node(doc, "h3", row.name);
    const marker = node(doc, "p", row.online + " · " + row.build);
    marker.className = "release-readiness-state";
    const details = node(doc, "dl");
    for (const [term, value] of row.details ?? [["Reported release", row.release], ["Last deploy check", row.check], ["Publication evidence", row.proof]]) {
      details.append(node(doc, "dt", term), node(doc, "dd", value));
    }
    card.append(heading, marker, details);
    return card;
  }));
}
