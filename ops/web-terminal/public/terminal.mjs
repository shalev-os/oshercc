import { resilientConnection } from "./connection.mjs";
import { mountKeyboard } from "./connection.mjs";
import { Terminal } from "/vendor/xterm.mjs";
import { FitAddon } from "/vendor/addon-fit.mjs";
import { SearchAddon } from "/vendor/addon-search.mjs";
const id = name => document.getElementById(name);
const clock = id("local-time");
if (clock) {
  const timeFormat = new Intl.DateTimeFormat("en-GB", {timeZone:"Asia/Jerusalem", hour:"2-digit", minute:"2-digit", hourCycle:"h23"});
  let clockTimer;
  function updateClock() {
    clearTimeout(clockTimer);
    const now = new Date();
    clock.textContent = timeFormat.format(now);
    clock.dateTime = now.toISOString();
    if (!document.hidden) clockTimer = setTimeout(updateClock, 60000 - now.getTime() % 60000 + 25);
  }
  document.addEventListener("visibilitychange", updateClock);
  updateClock();
}
const fontKey = "osher-terminal-font-size-v2";
const savedSize = (() => {
  try { const n = Number(localStorage.getItem(fontKey)); return n >= 10 && n <= 25 ? n : null; }
  catch { return null; }
})();
const terminal = new Terminal({ cursorBlink: true, fontSize: savedSize ?? (matchMedia("(max-width: 480px)").matches ? 11 : 13), fontFamily: '"SF Mono", Menlo, Consolas, "Liberation Mono", monospace', lineHeight: 1.13, scrollback: 1500, macOptionIsMeta: true, theme: { background: "#f7f7f8", foreground: "#151820", cursor: "#2449e8", selectionBackground: "#d7e2ff", black: "#151820", red: "#9b293b", green: "#186548", yellow: "#80520c", blue: "#2449e8", magenta: "#764476", cyan: "#126379", white: "#4e5663", brightBlack: "#5d6471", brightRed: "#a72a3b", brightGreen: "#137752", brightYellow: "#82530b", brightBlue: "#1b48aa", brightMagenta: "#804c87", brightCyan: "#0e6b80", brightWhite: "#151820" } });
const fit = new FitAddon(), search = new SearchAddon();
terminal.loadAddon(fit); terminal.loadAddon(search); terminal.open(id("screen")); fit.fit();
const enc = new TextEncoder();
const send = (type, data) => {
  const socket = connection.socket;
  if (!socket || socket.bufferedAmount > 65536 || document.hidden) return;
  socket.send(enc.encode(type + data));
};
const resize = () => { fit.fit(); send("1", JSON.stringify({columns:terminal.cols, rows:terminal.rows})); };
const keyboard = mountKeyboard(id("keys"), data => send("0", data), {
  async copy() {
    const selected = terminal.getSelection();
    try { if (selected) await navigator.clipboard.writeText(selected); } catch { /* Native copy remains available. */ }
  },
  async paste() {
    try { const value = await navigator.clipboard.readText(); if (value) terminal.paste(value); } catch { /* Native paste remains available. */ }
  },
});
let clearOnFrame = true;
const connection = resilientConnection({
  visible: () => !document.hidden, online: () => navigator.onLine,
  status(text, ready) { id("state").textContent = ready ? "Live" : text; id("state").dataset.ready = String(ready); id("state").dataset.offline = String(text === "Offline"); keyboard.setReady(ready); },
  restored(socket) {
    clearOnFrame = true;
    fit.fit();
    socket.send(enc.encode(JSON.stringify({AuthToken:"",columns:terminal.cols,rows:terminal.rows})));
  },
  stopped() {},
  connect(callbacks) {
    const uri = new URL("/ws", location.href);
    uri.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(uri, ["tty"]);
    socket.binaryType = "arraybuffer";
    socket.addEventListener("open", callbacks.opened);
    socket.addEventListener("close", event => callbacks.closed(event.code));
    socket.addEventListener("message", event => {
      if (connection.socket !== socket || !(event.data instanceof ArrayBuffer)) return;
      const frame = new Uint8Array(event.data);
      if (frame[0] !== 48) return; // Only ttyd output; never render server HTML.
      if (clearOnFrame) { terminal.reset(); clearOnFrame = false; }
      terminal.write(frame.subarray(1));
    });
    return socket;
  },
});
terminal.onData(data => send("0", data));
new ResizeObserver(resize).observe(id("screen"));
function changeFont(amount) {
  terminal.options.fontSize = Math.min(25, Math.max(10, terminal.options.fontSize + amount));
  try { localStorage.setItem(fontKey, String(terminal.options.fontSize)); } catch { /* Size still works. */ }
  resize();
}
id("up").addEventListener("click", () => changeFont(1));
id("down").addEventListener("click", () => changeFont(-1));
id("find").addEventListener("submit", event => { event.preventDefault(); if(id("query").value) search.findNext(id("query").value,{regex:false}); });
id("reconnect").addEventListener("click", () => connection.manual());
document.addEventListener("visibilitychange", () => document.hidden ? connection.background() : connection.foreground());
window.addEventListener("pagehide", () => connection.background());
window.addEventListener("pageshow", () => connection.foreground());
window.addEventListener("online", () => connection.online());
window.addEventListener("offline", () => connection.offline());
connection.start();
