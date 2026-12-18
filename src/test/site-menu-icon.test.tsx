import { render } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import SiteMenuIcon from "@/components/SiteMenuIcon";

describe("shared navigation menu visual", () => {
  it("uses the same three evenly spaced lines as the dashboard", () => {
    const { container } = render(<SiteMenuIcon />);
    const icon = container.querySelector("svg");
    expect(icon?.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(icon?.getAttribute("stroke")).toBe("currentColor");
    expect(icon?.getAttribute("stroke-width")).toBe("1.8");
    expect(icon?.getAttribute("stroke-linecap")).toBe("round");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("path")?.getAttribute("d")).toBe("M3 6h18M3 12h18M3 18h18");
  });
});
