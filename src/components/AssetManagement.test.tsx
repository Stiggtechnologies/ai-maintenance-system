import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { AssetManagement } from "./AssetManagement";

const from = vi.hoisted(() => vi.fn());
vi.mock("../lib/supabase", () => ({ supabase: { from } }));
vi.mock("../services/platform", () => ({ platformService: {
  getCurrentUserContext: async () => ({ organization_id: "test-organization" }),
} }));
vi.mock("./CSVImportWizard", () => ({ CSVImportWizard: () => null }));

it("pages the register and searches both tag columns across the full fleet", async () => {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(), abortSignal: vi.fn(),
  };
  const row = (id: string) => ({ id, name: "Pump " + id, asset_tag: "P_[" + id + "]", status: "operational" });
  query.abortSignal
    .mockResolvedValueOnce({ data: [row("1")], count: 1200 })
    .mockResolvedValueOnce({ data: [row("51")], count: 1200 })
    .mockResolvedValueOnce({ data: [row("1200")], count: 1 });
  from.mockReturnValue(query);
  render(<MemoryRouter><AssetManagement /></MemoryRouter>);
  expect(await screen.findByText("1200 assets registered")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await screen.findByRole("link", { name: /Pump 51/ });
  expect(query.range).toHaveBeenLastCalledWith(50, 99);
  fireEvent.change(screen.getByPlaceholderText("Search assets by name or tag..."), { target: { value: "P_[1200]" } });
  expect(await screen.findByRole("link", { name: /Pump 1200/ })).toHaveAttribute("href", "/assets/1200");
  expect(query.range).toHaveBeenLastCalledWith(0, 49);
  expect(query.eq).toHaveBeenCalledWith("organization_id", "test-organization");
  expect(query.or).toHaveBeenCalledWith(expect.stringContaining("asset_tag.imatch."));
});
