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
