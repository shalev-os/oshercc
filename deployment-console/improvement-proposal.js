// Read-only sample for the private console or an explicit loopback preview.
export function showImprovementProposal({ hostname, search }, panel) {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  const visible = hostname === "deploy.osher.cc"
    || (local && new URLSearchParams(search).get("pilot") === "improvements");
  if (!panel) return false;
  panel.hidden = !visible;
  return visible;
}
