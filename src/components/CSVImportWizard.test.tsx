import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CSVImportWizard } from "./CSVImportWizard";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("../lib/supabase", () => ({ supabase: { from } }));
vi.mock("../services/operatingLoopService", () => ({
  getOrgContext: async () => ({ organizationId: "test-organization" }),
}));

describe("asset register import receipts", () => {
  it("skips a prior asset beyond page one and stops sending when a batch is unconfirmed", async () => {
    const firstPage = Array.from({ length: 500 }, (_, i) => ({
      id: String(i), name: "Registered " + i,
    }));
    const secondPage = [{ id: "500", name: "Existing pump" }];
    const select = vi.fn().mockImplementation(() => {
      const response = Promise.resolve({ data: firstPage });
      const query = {
        eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        then: response.then.bind(response),
        gt: vi.fn().mockResolvedValue({ data: secondPage }),
      };
      return query;
    });
    const insert = vi.fn().mockResolvedValueOnce({ status: 201 })
      .mockResolvedValueOnce({ status: 504, error: { message: "Timed out" } });
    from.mockReturnValue({ select, insert });

    const { container } = render(<CSVImportWizard onClose={() => {}} onComplete={() => {}} />);
    const csv = ["name", "Existing pump", ...Array.from({ length: 210 }, (_, i) => "New pump " + i)].join("\n");
    const file = new File([csv], "register.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => csv });
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } });
    fireEvent.click(await screen.findByRole("button", { name: "Import Assets" }));

    expect(await screen.findByText("Import Stopped")).toBeTruthy();
    expect(screen.getByText(/100 assets imported, 1 skipped as already existing, 100 unconfirmed, 10 not sent/)).toBeTruthy();
    expect(insert).toHaveBeenCalledTimes(2);
    expect(select).toHaveBeenCalledTimes(2);
  });
});
