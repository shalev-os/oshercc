const key = "osher.theme.v1";
const options = new Set(["light", "dark", "system"]);
const controllers = new WeakMap();

export function siteTheme(win) {
  if (controllers.has(win)) return controllers.get(win);
  const media = win.matchMedia?.("(prefers-color-scheme: dark)");
  const root = win.document.documentElement;
  const listeners = new Set();
  function read() {
    try {
      const value = win.localStorage.getItem(key);
      return options.has(value) ? value : "system";
    } catch { return "system"; }
  }
  let preference = read();
  function apply() {
    const resolved = preference === "dark" || (preference === "system" && media?.matches) ? "dark" : "light";
    root.dataset.theme = resolved;
    root.classList.toggle("dark", resolved === "dark");
    const meta = win.document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = resolved === "dark" ? "#111827" : "#ffffff";
  }
  const controller = {
    get: () => preference,
    set(value) {
      if (!options.has(value)) return;
      preference = value;
      try { win.localStorage.setItem(key, value); } catch { /* The current tab still changes. */ }
      apply();
      listeners.forEach(listener => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  controllers.set(win, controller);
  if (media?.addEventListener) media.addEventListener("change", apply);
  else media?.addListener?.(apply);
  win.addEventListener("storage", event => {
    if (event.key !== key && event.key !== null) return;
    preference = read();
    apply();
    listeners.forEach(listener => listener());
  });
  apply();
  return controller;
}
