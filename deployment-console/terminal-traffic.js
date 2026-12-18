const maxAge = 180_000;
const source = "authenticated-terminal-gateway";
const countKeys = [
  "page_loads", "http_2xx", "http_3xx", "http_4xx", "http_5xx", "http_aborted",
  "ws_attempts", "ws_accepted", "ws_rejected", "ws_completed", "ws_errors",
  "ws_client_bytes", "ws_terminal_bytes",
];
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const format = new Intl.NumberFormat();
const time = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" });
const checkPercentile = (val, bounds) => val === null || (
  val && isCount(val.samples) && val.samples > 0 && bounds.includes(val.upper_ms)
  && (val.above_ms === null || bounds.includes(val.above_ms))
);
const httpBounds = [10, 50, 100, 250, 500, 1000, null];
const wsBounds = [1000, 10000, 60000, 300000, 900000, 3600000, null];

export function terminalTrafficView(raw, now = Date.now()) {
  if (!raw || !isCount(raw.generated_at) || raw.generated_at > now) return { state: "missing" };
  if (raw.state === "stale" || now - raw.generated_at > maxAge) {
    return { state: "stale", generated_at: raw.generated_at };
  }
  const totals = raw.totals;
  if (raw.state !== "measured" || raw.source !== source || !isCount(raw.window_start)
    || raw.window_start > raw.generated_at || raw.generated_at - raw.window_start >= 86_400_000
    || !isCount(raw.process_started) || raw.process_started > raw.generated_at
    || typeof raw.partial !== "boolean" || raw.partial !== (raw.process_started > raw.window_start)
    || !isCount(raw.active_ws) || raw.active_ws > 2 || !totals
    || !countKeys.every(key => isCount(totals[key])) || !checkPercentile(totals.http_latency_p95, httpBounds)
    || !checkPercentile(totals.ws_duration_p95, wsBounds)) return { state: "missing" };
  const metrics = Object.fromEntries(countKeys.map(key => [key, totals[key]]));
  for (const key of ["http_latency_p95", "ws_duration_p95"]) {
    const percentile = totals[key];
    metrics[key] = percentile === null ? null
      : { samples: percentile.samples, upper_ms: percentile.upper_ms, above_ms: percentile.above_ms };
  }
  return { state: "measured", source, generated_at: raw.generated_at, window_start: raw.window_start,
    process_started: raw.process_started, partial: raw.partial, active_ws: raw.active_ws, totals: metrics };
}

export function formatTrafficP95(data) {
  if (!data) return "—";
  return data.upper_ms === null ? "> " + format.format(data.above_ms) + " ms"
    : "≤ " + format.format(data.upper_ms) + " ms";
}

export function terminalTrafficState(view) {
  if (view?.state === "stale") return "Terminal traffic sample is stale; current counts unavailable.";
  if (view?.state !== "measured") return "No verified Terminal traffic sample is available.";
  const end = time.format(new Date(view.generated_at));
  const begin = time.format(new Date(view.window_start));
  return (view.partial ? "Partial coverage: gateway restarted or began collecting within the window. " : "")
    + "Gateway-origin sample " + begin + " – " + end + "; aligned five-minute buckets, up to 24 hours. "
    + "Excludes requests blocked before reaching the authenticated gateway.";
}

export function terminalTrafficRows(view) {
  if (view?.state !== "measured") return [];
  const t = view.totals;
  const row = (group, metric, value) => [group, metric, typeof value === "number" ? format.format(value) : value];
  return [
    row("HTTP", "Page loads", t.page_loads),
    ...["2xx", "3xx", "4xx", "5xx"].map(type => row("HTTP", type + " responses", t["http_" + type])),
    row("HTTP", "Aborted requests", t.http_aborted),
    row("HTTP", "P95 origin response (bucket upper bound)", formatTrafficP95(t.http_latency_p95)),
    row("WebSocket", "Attempts", t.ws_attempts),
    row("WebSocket", "Accepted connections", t.ws_accepted),
    row("WebSocket", "Rejected upgrades", t.ws_rejected),
    row("WebSocket", "Completed connections", t.ws_completed),
    row("WebSocket", "Connections with errors", t.ws_errors),
    row("WebSocket", "Active connections at sample time", view.active_ws),
    row("WebSocket", "Client payload bytes", t.ws_client_bytes),
    row("WebSocket", "Terminal payload bytes", t.ws_terminal_bytes),
    row("WebSocket", "P95 connection duration (bucket upper bound)", formatTrafficP95(t.ws_duration_p95)),
  ];
}

export function renderTerminalTrafficDetails(root, view) {
  root.hidden = false;
  const state = root.querySelector("[data-terminal-traffic-state]");
  state.textContent = terminalTrafficState(view);
  const rows = root.querySelector("dl");
  rows.replaceChildren(...terminalTrafficRows(view).filter(([group]) => group === "WebSocket").flatMap(([,label,value]) => {
    const term = root.ownerDocument.createElement("dt");
    const val = root.ownerDocument.createElement("dd");
    term.textContent = label;
    val.textContent = value;
    return [term,val];
  }));
}
