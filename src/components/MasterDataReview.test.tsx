import { fireEvent, render, screen, within } from "@testing-library/react";
import { it, expect } from "vitest";
import { MasterDataReview } from "./MasterDataReview";
it("stages a correction and checks a separate extract without applying it", () => {
  render(<MasterDataReview />);
  fireEvent.click(screen.getByText("Explore sample"));
  const row = screen.getByText("A / bom / 10").closest("tr")!;
  fireEvent.click(within(row).getByText("Review"));
  fireEvent.change(screen.getByLabelText("Field"), {
    target: { value: "quantity" },
  });
  fireEvent.change(screen.getByLabelText("Proposed value"), {
    target: { value: "2" },
  });
  fireEvent.change(screen.getByLabelText("Evidence reference"), {
    target: { value: "Drawing revision 8" },
  });
  fireEvent.click(screen.getByText("Stage correction"));
  expect(
    screen.queryByText("Quantity must be positive", { exact: false }),
  ).toBeNull();
  fireEvent.click(screen.getByText("Compare original sample"));
  expect(screen.getByText("Differs from draft")).toBeTruthy();
  expect(
    screen.getByText(/0 of 1 requested fields match · 1 unchanged/),
  ).toBeTruthy();
  expect(screen.getByText(/quantity · Unchanged/)).toBeTruthy();
  fireEvent.click(screen.getByText("Clear review"));
  expect(screen.queryByText("A / bom / 10")).toBeNull();
});
it("shows assignment only after rechecking source bytes and removes it when the extract changes", async () => {
  render(<MasterDataReview handoff={() => <p>Assignment controls</p>} />);
  function load(label: string, hash: string) {
    const bytes = new TextEncoder().encode(
      "site,id,name,parent\nA,01," + hash + ",",
    );
    const file = {
      name: "accounts.csv",
      size: bytes.length,
      arrayBuffer: async () => bytes.buffer,
    };
    fireEvent.change(screen.getByLabelText(label), {
      target: { files: [file] },
    });
  }
  fireEvent.change(screen.getByLabelText("Installation code"), {
    target: { value: "TEST-01" },
  });
  load("Choose baseline CSVs", "Before");
  fireEvent.click(await screen.findByText("Use mapped files"));
  fireEvent.click(await screen.findByText("Review"));
  fireEvent.change(screen.getByLabelText("Proposed value"), {
    target: { value: "Corrected" },
  });
  fireEvent.change(screen.getByLabelText("Evidence reference"), {
    target: { value: "Chart" },
  });
  fireEvent.click(screen.getByText("Stage correction"));
  expect(screen.queryByText("Assignment controls")).toBeNull();
  load("Check current CSVs against baseline", "Before");
  expect(await screen.findByText("Assignment controls")).toBeTruthy();
  load("Check current CSVs against baseline", "Changed");
  expect(await screen.findByText(/Review on hold/)).toBeTruthy();
  expect(screen.queryByText("Assignment controls")).toBeNull();
});
