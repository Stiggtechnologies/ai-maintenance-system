import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DocumentScopePicker } from "./DocumentScopePicker";
import { searchDocumentScope } from "../services/controlledDocumentsService";

vi.mock("../services/controlledDocumentsService", () => ({
  searchDocumentScope: vi.fn(),
}));

it("submits the chosen installation and clears it when the reviewer changes the search", async () => {
  vi.mocked(searchDocumentScope).mockResolvedValueOnce([
    {
      id: "seal",
      label: "North / Pump / P-10 / Seal",
      site_id: "north",
      asset_id: "pump",
      component_id: "seal",
    },
  ]);
  render(
    <form aria-label="Revision">
      <DocumentScopePicker />
    </form>,
  );
  const form = screen.getByRole<HTMLFormElement>("form");
  expect(form.checkValidity()).toBe(true);
  fireEvent.change(screen.getByLabelText("Registered equipment scope"), {
    target: { value: "component" },
  });
  expect(form.checkValidity()).toBe(false);
  const search = screen.getByRole("textbox");
  fireEvent.change(search, { target: { value: "P-10" } });
  await screen.findByRole("option", { name: "North / Pump / P-10 / Seal" });
  expect(searchDocumentScope).toHaveBeenCalledWith("component", "P-10");
  fireEvent.change(screen.getByLabelText("Matching equipment"), {
    target: { value: "seal" },
  });
  expect(Object.fromEntries(new FormData(form))).toEqual({
    siteId: "north",
    assetId: "pump",
    componentId: "seal",
  });
  expect(form.checkValidity()).toBe(true);
  fireEvent.change(search, { target: { value: "P" } });
  expect(form.checkValidity()).toBe(false);
  expect(new FormData(form).get("componentId")).toBe("");
});
