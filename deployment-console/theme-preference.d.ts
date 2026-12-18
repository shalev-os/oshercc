export type ThemePreference = "light" | "dark" | "system";

export function siteTheme(win: Window): {
  get(): ThemePreference;
  set(value: string): void;
  subscribe(listener: () => void): () => void;
};
