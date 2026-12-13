import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DecisionSourceApplicability } from "./DecisionSourceApplicability";
import { getControlledDocumentRegister } from "../services/controlledDocumentsService";

vi.mock("../services/controlledDocumentsService", () => ({
  getControlledDocumentRegister: vi.fn(),
}));

it("shows only revisions for the cited source and distinguishes lookup failure from an absent record", async () => {
  const record = {
    id: "revision-a",
    sourceId: "manual-a",
    documentNumber: "M-7",
    revisionLabel: "C",
    controlStatus: "superseded",
    securityStatus: "cleared",
    applicability: "Original pump housing only.",
    siteId: "site-a",
    assetId: "pump-7",
    componentId: "seal-2",
    siteName: "North",
    assetName: "Feed pump",
    assetTag: "P-10",
    componentName: "Mechanical seal",
    installationMatches: false,
  };
  const register = {
    documents: [
      record,
      { ...record, id: "other", sourceId: "manual-b", documentNumber: "M-99" },
    ],
  };
  const lookup = vi.mocked(getControlledDocumentRegister);
  lookup
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ...register, documents: [] } as unknown as Awaited<
      ReturnType<typeof getControlledDocumentRegister>
    >)
    .mockResolvedValueOnce(
      register as unknown as Awaited<
        ReturnType<typeof getControlledDocumentRegister>
      >,
    );
  render(<DecisionSourceApplicability sourceId="manual-a" />);
  const check = screen.getByRole("button");
  fireEvent.click(check);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "could not be loaded",
  );
  fireEvent.click(check);
  expect(await screen.findByRole("status")).toHaveTextContent(
    "no controlled revision",
  );
  fireEvent.click(check);
  expect(await screen.findByText(/M-7 · Revision C/)).toHaveTextContent(
    "superseded",
  );
  expect(screen.getByText("Asset · Feed pump · P-10")).toBeVisible();
  expect(screen.getByText("Component · Mechanical seal")).toBeVisible();
  expect(screen.getByText(/Original pump housing only/)).toBeVisible();
  expect(screen.getByText("Site · North")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(
    "current component installation differs",
  );
  expect(screen.queryByText(/M-99/)).toBeNull();
});

it("confirms only an effective revision for the selected installation", async () => {
  const { compareRevisionScope } =
    await import("./DecisionSourceApplicability");
  const doc = {
    controlStatus: "effective",
    securityStatus: "released",
    componentId: "seal",
    assetId: "pump",
    siteId: "north",
    installationMatches: true,
  } as import("../services/controlledDocumentsService").ControlledDocument;
  const selected = {
    id: "seal",
    label: "Seal",
    component_id: "seal",
    asset_id: "pump",
    site_id: "north",
  };
  expect(compareRevisionScope(doc, selected)).toContain("matches the selected");
  expect(
    compareRevisionScope({ ...doc, assetId: "other" }, selected),
  ).toContain("does not match");
  expect(
    compareRevisionScope({ ...doc, componentId: null }, selected),
  ).toContain("broader scope");
  expect(
    compareRevisionScope({ ...doc, installationMatches: false }, selected),
  ).toContain("cannot be confirmed");
  expect(
    compareRevisionScope({ ...doc, controlStatus: "under_review" }, selected),
  ).toContain("no effective");
  expect(
    compareRevisionScope({ ...doc, securityStatus: "quarantined" }, selected),
  ).toContain("no effective");
});
