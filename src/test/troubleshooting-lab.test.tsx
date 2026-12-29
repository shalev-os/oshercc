import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it } from "vitest";
import TroubleshootingLab from "@/components/TroubleshootingLab";

it("walks through evidence, explains wrong and correct actions, and resets", () => {
  render(<TroubleshootingLab />);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
  expect(screen.getByText(/Illustrative exercise only/)).toBeInTheDocument();
  expect(screen.getByText(/Outbound calls fail/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name: "Next evidence"}));
  expect(screen.getByText(/403 Forbidden/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name: "Next evidence"}));
  expect(screen.getByText(/old address/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", {name: "Restart every voice server"}));
  expect(screen.getByRole("status")).toHaveTextContent("broad restart");
  fireEvent.click(screen.getByRole("radio", {name: /Validate the changed gateway/}));
  expect(screen.getByRole("status")).toHaveTextContent("Correct.");
  fireEvent.click(screen.getByRole("button", {name: "Reset"}));
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.getByText(/Outbound calls fail/)).toBeInTheDocument();
});

it("switches between integration and database incidents and clears previous choices", () => {
  render(<TroubleshootingLab />);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
  fireEvent.change(screen.getByRole("combobox", {name: "Choose an incident"}), {target: {value: "1"}});
  expect(screen.getByText(/credential rotation/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name: "Next evidence"}));
  expect(screen.getByText(/401 Unauthorized/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name: "Next evidence"}));
  fireEvent.click(screen.getByRole("radio", {name: /Confirm the approved replacement/}));
  expect(screen.getByRole("status")).toHaveTextContent("Correct.");
  fireEvent.change(screen.getByRole("combobox", {name: "Choose an incident"}), {target: {value: "2"}});
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name: "Next evidence"}));
  fireEvent.click(screen.getByRole("button", {name: "Next evidence"}));
  fireEvent.click(screen.getByRole("radio", {name: /Reproduce the query safely/}));
  expect(screen.getByRole("status")).toHaveTextContent("Correct.");
});

it("keeps complete accessible step names and reviewed status while showing compact mobile labels", () => {
  render(<TroubleshootingLab />);document.querySelectorAll<HTMLDetailsElement>(".so-disclosure").forEach(panel=>{panel.open=true;});
  const scenarios=[["Ticket","SIP trace","Configuration"],["Ticket","Delivery log","Configuration"],["Ticket","Monitoring","Query plan"]];
  scenarios.forEach((labels,index)=>{
    fireEvent.change(screen.getByRole("combobox",{name:"Choose an incident"}),{target:{value:String(index)}});
    const controls=screen.getByRole("list",{name:"Investigation steps"});
    expect(controls.querySelectorAll("button")).toHaveLength(3);
    labels.forEach((label,step)=>{
      const button=controls.querySelectorAll("button")[step];
      expect(button).toHaveAttribute("aria-label",`${step+1}. ${label}${step===0?", reviewed":""}`);
      expect(button.querySelector(".so-step-compact")).toBeInTheDocument();
    });
    fireEvent.click(controls.querySelectorAll("button")[2]);
    expect(controls.querySelectorAll("button")[2]).toHaveAttribute("aria-current","step");
    expect(controls.querySelectorAll("button")[2]).toHaveAttribute("aria-label",`3. ${labels[2]}, reviewed`);
  });
});
