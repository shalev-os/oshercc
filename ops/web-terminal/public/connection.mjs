export function resilientConnection({ connect, visible, online, now = Date.now, set = setTimeout, clear = clearTimeout, status, restored, stopped, probeAfter = 12000 }) {
  let socket, timer, retry = 0, generation = 0, suspendedAt = null, ended = false, policyStop = false, connecting = false, deadline;
  const delays = [350, 900, 2000, 4000, 8000, 15000, 30000];
  const cancel = () => { clear(timer); timer = undefined; };
  const current = () => socket && socket.readyState === 1;
  function schedule() {
    if (ended || policyStop || connecting || !visible() || !online() || timer !== undefined || current()) return;
    if (retry >= delays.length) { status("Reconnect needed", false); return; }
    timer = set(() => { timer = undefined; open(); }, delays[retry++]);
  }
  function discard() {
    ++generation;
    clear(deadline);
    connecting = false;
    const previous = socket; socket = undefined;
    if (previous && previous.readyState < 2) previous.close(1000, "Resume terminal");
  }
  function open() {
    if (ended || policyStop || !visible() || !online() || connecting || current()) return;
    cancel(); connecting = true;
    const own = ++generation;
    status("Connecting…", false);
    deadline = set(() => {
      if (own !== generation) return;
      discard(); status("Reconnecting…", false); schedule();
    }, 9000);
    try {
      socket = connect({
        opened() {
          if (own !== generation) return;
          clear(deadline); connecting = false; retry = 0;
          status("Connected", true); restored(socket);
        },
        closed(code) {
          if (own !== generation) return;
          clear(deadline); socket = undefined; connecting = false; stopped();
          if ([1000, 1008, 4001, 4003, 4401, 4403].includes(code)) {
            policyStop = true; status(code === 1000 ? "Session closed" : "Sign in to reconnect", false); return;
          }
          status(online() ? "Reconnecting…" : "Offline", false); schedule();
        },
      });
    } catch {
      clear(deadline); connecting = false; socket = undefined;
      status("Reconnecting…", false); schedule();
    }
  }
  return {
    start: open,
    background() { if (suspendedAt === null) suspendedAt = now(); cancel(); },
    foreground() {
      const gap = suspendedAt === null ? 0 : now() - suspendedAt;
      suspendedAt = null;
      if (ended || policyStop || !visible()) return;
      if (gap >= probeAfter) { discard(); stopped(); }
      retry = 0;
      if (!current()) open();
    },
    offline() { cancel(); discard(); stopped(); status("Offline", false); },
    online() { if (!ended && !policyStop) { retry = 0; open(); } },
    manual() { if (!ended) { policyStop = false; retry = 0; discard(); stopped(); open(); } },
    stop() { ended = true; cancel(); discard(); stopped(); },
    get socket() { return current() ? socket : undefined; },
  };
}

// Hardware-independent US terminal keyboard. Function/navigation bytes follow xterm.
const key = (label, bytes, weight = 1) => ({label, bytes, weight});
const pairRow = (plain, shifted) => [...plain].map((value, i) => ({label:value, shifted:shifted[i], weight:1}));
const modifier = (label, mod, weight=1.3) => ({label, mod, weight});
const keyboardRows = [
  [key("Esc","\x1b",1.23), ..."PQRS".split("").map((s,i)=>key("F"+(i+1),"\x1bO"+s)),
    ...[15,17,18,19,20,21,23,24].map((n,i)=>key("F"+(i+5),"\x1b["+n+"~"))],
  [...pairRow('`1234567890-=','~!@#$%^&*()_+'), key("⌫","\x7f",1.75)],
  [key("Tab","\t",1.45), ...pairRow("qwertyuiop[]\\","QWERTYUIOP{}|")],
  [modifier("Caps","caps",1.7), ...pairRow("asdfghjkl;'","ASDFGHJKL:\""), key("Enter","\r",1.65)],
  [modifier("⇧ Shift","shift",2.1), ...pairRow("zxcvbnm,./","ZXCVBNM<>?"), modifier("⇧ Shift","shift",2.1)],
  [modifier("Fn","fn",1), modifier("Ctrl","ctrl",1), modifier("Alt","alt",1), modifier("Command","cmd",1.25),
    key("Space"," ",4.55), modifier("Command","cmd",1.25), modifier("Alt","alt",1),
    key("←","\x1b[D"), key("↑","\x1b[A"), key("↓","\x1b[B"), key("→","\x1b[C")],
];
const fnCodes = {"←":"\x1b[H","→":"\x1b[F","↑":"\x1b[5~","↓":"\x1b[6~","⌫":"\x1b[3~",Enter:"\x1b[2~"};
export function terminalKeyBytes(item, mods) {
  if (item.bytes !== undefined) {
    const param = 1 + Number(mods.shift) + 2*Number(mods.alt) + 4*Number(mods.ctrl);
    if (param !== 1 && /^\x1b\[[A-DHF]$/.test(item.bytes)) return "\x1b[1;" + param + item.bytes.at(-1);
    if (param !== 1 && /^\x1b\[\d+~$/.test(item.bytes)) return item.bytes.slice(0,-1) + ";" + param + "~";
    if (param !== 1 && /^\x1bO[P-S]$/.test(item.bytes)) return "\x1b[1;" + param + item.bytes.at(-1);
    if (item.bytes === "\t" && mods.shift) return "\x1b[Z";
    if (item.bytes === " " && mods.ctrl) return (mods.alt ? "\x1b" : "") + "\x00";
    return (mods.alt ? "\x1b" : "") + item.bytes;
  }
  const alpha = /^[a-z]$/.test(item.label);
  const ch = (alpha ? mods.shift !== mods.caps : mods.shift) ? item.shifted : item.label;
  const upper = ch.toUpperCase().charCodeAt(0);
  const control = mods.ctrl && upper >= 64 && upper <= 95;
  return (mods.alt ? "\x1b" : "") + (control ? String.fromCharCode(upper & 31) : ch);
}
const keyFaces = {
  Esc:["esc","Escape"], Ctrl:["⌃","Ctrl"], Alt:["⌥","Option"],
  Command:["⌘","Command"], Fn:["fn","Fn"],
  Tab:["⇥","Tab"], Caps:["⇪","Caps Lock"], Enter:["↵","Return"], "⇧ Shift":["⇧","Shift"],
  Space:["","Space"],
};
export function mountKeyboard(root, send, shortcuts={}) {
  const mods = {shift:false,ctrl:false,alt:false,caps:false,fn:false,cmd:false};
  const tracked = [];
  function paint() {
    for (const [item,button,legend] of tracked) {
      if (item.mod) button.setAttribute("aria-pressed",String(mods[item.mod]));
      else if (item.shifted) legend.textContent = (/^[a-z]$/.test(item.label) ? mods.shift !== mods.caps : mods.shift) ? item.shifted : item.label;
    }
  }
  keyboardRows.forEach((items,index) => {
    const row = document.createElement("div");
    row.className = "key-row" + (index === 0 ? " utilities" : "");
    const arrows = document.createElement("div");
    arrows.className = "arrow-cluster";
    for (const item of items) {
      const button = document.createElement("button");
      button.type = "button"; button.disabled = true;
      const face = keyFaces[item.label];
      const legend = document.createElement("span");
      legend.className = "key-legend";
      legend.textContent = face ? face[0] : item.label;
      button.dataset.legend = String(Math.min(4, Array.from(legend.textContent).length));
      if (item.label === "⌫" || item.label === "Del") {
        button.dataset.deleteKey = "";
        const ns = "http://www.w3.org/2000/svg";
        const drawing = document.createElementNS(ns,"svg");
        drawing.setAttribute("viewBox","0 0 24 18");
        drawing.setAttribute("aria-hidden","true");
        const outline = document.createElementNS(ns,"path");
        outline.setAttribute("d", item.label === "⌫"
          ? "M9 2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9L1 9 9 2zm4 4 6 6m0-6-6 6"
          : "M15 2H3a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12l8-7-8-7zM5 6l6 6m0-6-6 6");
        drawing.append(outline);
        legend.replaceChildren(drawing);
      }
      button.append(legend);
      if (/^[a-z]$/.test(item.label) && item.shifted) button.classList.add("letter-key");
      if (face) { button.setAttribute("aria-label",face[1]); button.title=face[1]; button.classList.add("symbol-key"); }
      button.style.setProperty("--weight",item.weight);
      if (item.mod) button.dataset.mod = item.mod;
      else if (item.bytes !== undefined) button.dataset.special = "";
      if (item.label === "⌫") button.setAttribute("aria-label","Backspace");
      else if (item.label === "↑") button.setAttribute("aria-label","Up");
      else if (item.label === "↓") button.setAttribute("aria-label","Down");
      else if (item.label === "←") button.setAttribute("aria-label","Left");
      else if (item.label === "→") button.setAttribute("aria-label","Right");
      button.addEventListener("click",() => {
        if (item.mod) mods[item.mod] = !mods[item.mod];
        else {
          if (mods.fn && fnCodes[item.label]) send(fnCodes[item.label]);
          else if (mods.cmd && item.label === "c") shortcuts.copy?.();
          else if (mods.cmd && item.label === "v") shortcuts.paste?.();
          else if (!mods.cmd) send(terminalKeyBytes(item,mods));
          mods.shift=mods.ctrl=mods.alt=mods.fn=mods.cmd=false;
        }
        paint();
      });
      tracked.push([item,button,legend]);
      if (index===5 && /^[←↑↓→]$/.test(item.label)) arrows.append(button);
      else row.append(button);
    }
    if (arrows.childElementCount) row.append(arrows);
    root.append(row);
  });
  paint();
  return {setReady(ready){for (const [,button] of tracked) button.disabled = !ready;}};
}
