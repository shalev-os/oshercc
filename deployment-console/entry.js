import { mountSimpleLayout } from "./simple-layout.js";
import { mountWorkspace } from "./workspace-nav.js";
import { siteTheme } from "./theme-preference.js";
import { privateAiHost } from "./private-ai-status.js";
import { startLive } from "./console.js";
import { showImprovementProposal } from "./improvement-proposal.js";

const theme = siteTheme(window);
const themeChoices = [...document.querySelectorAll("[data-theme-choice]")];
const updateThemeChoices = () => themeChoices.forEach(choice => { choice.value = theme.get(); });
theme.subscribe(updateThemeChoices);
updateThemeChoices();
themeChoices.forEach(choice => choice.addEventListener("change", () => theme.set(choice.value)));

const live = location.hostname === "deploy.osher.cc";
const byId = (id) => document.getElementById(id);

byId("environment-label").textContent = live ? "PRODUCTION" : "DEMO";
byId("sites-heading").textContent = live ? "Production sites" : "Sample sites";
byId("console-description").textContent = live
  ? "Live release status for the Osher websites."
  : "Sample releases, events, and server metrics.";

if (showImprovementProposal(location, byId("improvement-proposal"))) {
  byId("improvement-jump").hidden = false;
}

if (live) {
  byId("connection-summary").hidden = false;
  byId("command-center").hidden = false;
  byId("private-terminal-open").href = "https://ssh.osher.cc/";
  byId("private-terminal-git").href = "https://github.com/shalev-os/osher-terminal";
  const aiInterface = byId("private-ai-template").content.cloneNode(true);
  // Only resolve the sibling workspace on the private dashboard host.
  const aiHost = privateAiHost(location.hostname);
  aiInterface.querySelector("#private-ai-open").href = `https://${aiHost}/`;
  byId("private-interfaces").append(aiInterface);
  byId("private-interfaces").hidden = false;
  document.querySelectorAll("[data-private-command-link]").forEach(link => { link.hidden = false; });
  startLive();
} else {
  document.title = "Deployment Console Demo · Osher";
  byId("portfolio-link").hidden = false;
  byId("demo-controls").hidden = false;
}

mountSimpleLayout(document, window);
mountWorkspace(document, window);

export const ready = live ? Promise.resolve() : import("./demo.js");
