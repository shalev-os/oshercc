import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Index from "@/pages/Index";
import { LanguageProvider } from "@/contexts/LanguageContext";

function mount() { return render(<LanguageProvider><Index /></LanguageProvider>); }

describe("portfolio entry", () => {
  it("offers recruiter shortcuts, both direct résumé PDFs, and a searchable case study", () => {
    mount();
    expect(screen.getByRole("link", {name: "Get in touch"})).toHaveAttribute("href", "#contact");
    const hero=within(document.getElementById("hero")!);
    expect(hero.getByRole("heading",{level:1})).toHaveTextContent("I make complex systems easier to support.");
    expect(hero.getByRole("button",{name:"View résumé"})).toBeInTheDocument();
    expect(hero.getByRole("link",{name:"Explore my work"})).toHaveAttribute("href","#projects");
    expect(hero.queryByRole("link",{name:"English PDF"})).not.toBeInTheDocument();
    expect(hero.queryByRole("link",{name:"Hebrew PDF"})).not.toBeInTheDocument();
    const downloads=within(screen.getByRole("complementary",{name:"Résumé downloads"}));
    expect(downloads.getByRole("link",{name:"English PDF"})).toHaveAttribute("download");
    expect(downloads.getByRole("link",{name:"Hebrew PDF"})).toHaveAttribute("download");
    expect(screen.getByRole("link", {name: "English PDF"})).toHaveAttribute("href", "/cv/shalev-osher.pdf");
    expect(screen.getByRole("link", {name: "Hebrew PDF"})).toHaveAttribute("href", "/cv/shalev-osher-he.pdf");
    expect(screen.getByRole("heading", {name: "Follow the incident."})).toBeInTheDocument();
    expect(screen.getByRole("button", {name: "Search"})).toBeInTheDocument();
  });
  it("counts message characters and rejects whitespace-only draft fields", () => {
    mount();
    const message = screen.getByRole("textbox", {name: "What’s on your mind?"});
    fireEvent.change(message, {target: {value: "hello"}});
    expect(screen.getByText("5/2000 characters")).toBeInTheDocument();
    const name = screen.getByRole("textbox", {name: "Your name"}) as HTMLInputElement;
    fireEvent.change(name, {target: {value: "   "}});
    fireEvent.change(screen.getByRole("textbox", {name: "Your email"}), {target: {value: "test@example.com"}});
    fireEvent.submit(message.closest("form")!);
    expect(name.validationMessage).toContain("not just spaces");
    expect(screen.queryByText(/Finish sending/)).not.toBeInTheDocument();
    fireEvent.input(name, {target: {value: "Recruiter"}});
    expect(name.validationMessage).toBe("");
  });
  it("copies public email to clipboard and confirms locally", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {configurable: true, value: {writeText}});
    mount();
    fireEvent.click(screen.getByRole("button", {name: "Copy email"}));
    expect(await screen.findByText("Email copied to clipboard.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("shalev@osher.cc");
  });
});
