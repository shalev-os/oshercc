import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import SelectedWork from "@/components/SelectedWork";

it("lists Osher Terminal without a numbered label and links only to the source", () => {
  render(<SelectedWork />);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
  const cards = screen.getAllByRole("article");
  expect(cards).toHaveLength(5);
  const terminal = within(cards[3]);
  expect(terminal.getByRole("heading", { name: "Osher Terminal" })).toBeInTheDocument();
  expect(terminal.getByText("Infrastructure · Web terminal")).toBeInTheDocument();
  for (const card of cards) expect(within(card).queryByText(/^0?[1-4]\s*\//)).not.toBeInTheDocument();
  const links = terminal.getAllByRole("link");
  expect(links).toHaveLength(1);
  expect(links[0]).toHaveAttribute("href", "https://github.com/shalev-os/osher-terminal");
  expect(terminal.getByText("Bash")).toBeInTheDocument();
  const ai = within(cards[4]);
  expect(ai.getByRole("heading", { name: "Osher AI" })).toBeInTheDocument();
  expect(ai.getAllByRole("link")).toHaveLength(1);
  expect(ai.getByRole("link")).toHaveAttribute("href", "https://github.com/shalev-os/osher-ai-community");
});
