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
  fireEvent.click(screen.getByText("Clear review"));
  expect(screen.queryByText("A / bom / 10")).toBeNull();
});
