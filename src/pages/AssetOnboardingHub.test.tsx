import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AssetOnboardingHub } from "./AssetOnboardingHub";
import * as onboarding from "../services/assetOnboardingAutonomy";

vi.mock("../components/FleetHistoryImport", () => ({ FleetHistoryImport: () => null }));
vi.mock("../components/ScopingAnalysis", () => ({ ScopingAnalysis: () => null }));
vi.mock("../hooks/useRealtimeRefetch", () => ({ useRealtimeRefetch: () => ({ live: false }) }));
vi.mock("../services/assetOnboardingAutonomy", async (original) => ({
  ...await original<typeof onboarding>(),
  getOnboardingOverview: vi.fn(),
  getOnboardingChecklist: vi.fn(),
  getGoliveReadiness: vi.fn(),
}));

it("opens a later asset by its imported tag without carrying over the previous asset's approval", async () => {
  const fleet = Array.from({ length: 51 }, (_, index) => ({
    asset_id: String(index), status: "in_progress" as const, completion_pct: 0,
    human_required_count: 0, approved_by_label: null, approved_at: null, updated_at: "",
    asset: { id: String(index), name: "Pump " + index, tag: null,
      asset_tag: "SOURCE_[" + index + "]", asset_class: "pump", criticality: null },
  }));
  vi.mocked(onboarding.getOnboardingOverview).mockResolvedValue(fleet);
  vi.mocked(onboarding.getOnboardingChecklist).mockResolvedValue([]);
  vi.mocked(onboarding.getGoliveReadiness).mockImplementation(async id => {
    if (id === "0") return { ready: true, required: 1, satisfied: 1, missing: [] };
    return new Promise(() => {});
  });
  render(<MemoryRouter><AssetOnboardingHub /></MemoryRouter>);
  await screen.findByText(/ready for SME approval/);
  expect(screen.getByTestId("approve-golive")).toBeEnabled();
  expect(screen.queryByRole("button", { name: /Pump 50/ })).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "source_[50]" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Pump 50/ })); });
  expect(screen.getByRole("heading", { name: "Go-live gate — Pump 50" })).toBeVisible();
  expect(screen.getByTestId("approve-golive")).toBeDisabled();
  expect(screen.queryByText(/ready for SME approval/)).toBeNull();
});

it("does not open another asset when the checklist link is unavailable in this workspace", async () => {
  vi.mocked(onboarding.getOnboardingOverview).mockResolvedValue([{
    asset_id: "local", status: "in_progress", completion_pct: 0, human_required_count: 0,
    approved_by_label: null, approved_at: null, updated_at: "",
    asset: { id: "local", name: "Local pump", tag: "P-1", asset_class: "pump", criticality: null },
  }]);
  vi.mocked(onboarding.getOnboardingChecklist).mockClear();
  vi.mocked(onboarding.getGoliveReadiness).mockClear();
  render(<MemoryRouter initialEntries={["/onboarding?asset=unavailable"]}><AssetOnboardingHub /></MemoryRouter>);
  await screen.findByText(/no onboarding checklist in this workspace/);
  expect(screen.queryByTestId("golive-gate")).toBeNull();
  expect(onboarding.getGoliveReadiness).not.toHaveBeenCalled();
  expect(onboarding.getOnboardingChecklist).not.toHaveBeenCalled();
});

it("shows the missing work-order closeout even when an older checklist claimed success", async () => {
  const key = "s13_wo_integration_verified";
  vi.mocked(onboarding.getOnboardingOverview).mockResolvedValue([{
    asset_id: "pump", status: "in_progress", completion_pct: 100, human_required_count: 0,
    approved_by_label: null, approved_at: null, updated_at: "",
    asset: { id: "pump", name: "Cooling pump", tag: "P-1", asset_class: "pump", criticality: null },
  }]);
  vi.mocked(onboarding.getOnboardingChecklist).mockResolvedValue([{
    id: "item", asset_id: "pump", requirement_key: key, status: "auto_filled",
    value: "Round trip already verified", source: "work_order_history", confidence: "high", note: null, filled_at: null,
    requirement: { key, section_number: 13, section_title: "Work management", item_label: "Work order integration verified",
      hint: null, fill_strategy: "derived", required_for_golive: true, sort_order: 1 },
  }]);
  vi.mocked(onboarding.getGoliveReadiness).mockResolvedValue({
    ready: false, required: 2, satisfied: 0, workflow_checks: { [key]: "pending" },
    missing: [
      { key, label: "Work order integration verified", section: "Work management", status: "pending" },
      { key: "s11_sensor_tags_mapped", label: "Sensor/historian tags mapped", section: "Condition monitoring", status: "pending" },
    ],
  });
  render(<MemoryRouter><AssetOnboardingHub /></MemoryRouter>);
  await screen.findByText(/0 of 2 go-live requirements satisfied/);
  expect(screen.getByRole("link", { name: "View plant historian connection" }))
    .toHaveAttribute("href", "/integrations?onboardingAsset=pump");
  fireEvent.click(screen.getByRole("button", { name: /Work management/ }));
  expect(screen.getByText("Record closeout of the work order linked to a reviewed alert.")).toBeVisible();
  expect(screen.queryByText("Round trip already verified")).toBeNull();
  expect(screen.getByTestId("approve-golive")).toBeDisabled();
});

it("keeps approval disabled until a failed readiness check succeeds on retry", async () => {
  vi.mocked(onboarding.getOnboardingOverview).mockResolvedValue([{
    asset_id: "pump", status: "in_progress", completion_pct: 100, human_required_count: 0,
    approved_by_label: null, approved_at: null, updated_at: "",
    asset: { id: "pump", name: "Cooling pump", tag: "P-1", asset_class: "pump", criticality: null },
  }]);
  vi.mocked(onboarding.getOnboardingChecklist).mockResolvedValue([]);
  vi.mocked(onboarding.getGoliveReadiness).mockRejectedValueOnce(new Error("Readiness temporarily unavailable"))
    .mockResolvedValue({ ready: true, required: 1, satisfied: 1, missing: [] });
  render(<MemoryRouter><AssetOnboardingHub /></MemoryRouter>);
  await screen.findByText("Readiness temporarily unavailable");
  expect(screen.getByTestId("approve-golive")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /retry/i }));
  await screen.findByText(/ready for SME approval/);
  expect(screen.getByTestId("approve-golive")).toBeEnabled();
});
