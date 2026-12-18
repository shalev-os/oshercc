import { expect, it } from "vitest";
import { siteTheme } from "../../deployment-console/theme-preference.js";

it("keeps the current light default and restores explicit dark across page controllers", () => {
  window.localStorage.removeItem("osher.theme.v1");
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const first = siteTheme(iframe.contentWindow!);
  expect(first.get()).toBe("light");
  expect(iframe.contentDocument?.documentElement.dataset.theme).toBe("light");
  first.set("dark");
  expect(iframe.contentDocument?.documentElement.classList.contains("dark")).toBe(true);
  const nextFrame = document.createElement("iframe");
  document.body.append(nextFrame);
  const second = siteTheme(nextFrame.contentWindow!);
  expect(second.get()).toBe("dark");
  expect(nextFrame.contentDocument?.documentElement.dataset.theme).toBe("dark");
  second.set("invalid");
  expect(second.get()).toBe("dark");
  second.set("light");
  expect(nextFrame.contentDocument?.documentElement.classList.contains("dark")).toBe(false);
  iframe.remove();
  nextFrame.remove();
  window.localStorage.removeItem("osher.theme.v1");
});
