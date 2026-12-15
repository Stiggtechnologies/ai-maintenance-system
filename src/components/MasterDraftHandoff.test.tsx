import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { MasterDraftHandoff } from "./MasterDraftHandoff";
import { webcrypto } from "node:crypto";
const rpc = vi.fn();
let actor = "creator";
vi.mock("./AuthProvider", () => ({
  useAuth: () => ({ profile: { id: actor } }),
}));
vi.mock("../lib/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));
const workspace = {
  data: {
    assessments: [
      {
        id: "test",
        domainLabel: "Asset register",
        createdBy: "creator",
        createdAt: "date",
      },
    ],
    reviewers: [
      { id: "reviewer", name: "Reviewer", role: "admin" },
      { id: "creator", name: "Author", role: "admin" },
    ],
  },
};
const change = {
  site: "SITE",
  kind: "equipment" as const,
  id: "007",
  field: "name",
  value: "Local-only pump",
  basis: "Local drawing",
};
const note = "Reviewed the register against the drawing.";
beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  rpc.mockReset().mockResolvedValueOnce(workspace);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function open(user: string) {
  actor = user;
  render(
    <MasterDraftHandoff
      source="synthetic"
      hashes={{ equipment: "a".repeat(64) }}
      changes={[change]}
    />,
  );
  await screen.findByText(/Asset register/);
  fireEvent.change(screen.getByLabelText("Data Steward assessment"), {
    target: { value: "test" },
  });
}
function respond(status: string) {
  rpc.mockImplementationOnce(async (_name, args) => ({
    data: {
      status,
      sha256: args.p_sha256,
      reviewer: "reviewer",
      dueDate: "2030-01-01",
    },
  }));
}
it("assigns only a fingerprint and review metadata, excludes author", async () => {
  await open("creator");
  expect(screen.queryByText(/Author ·/)).toBeNull();
  fireEvent.change(screen.getByLabelText("Independent reviewer"), {
    target: { value: "reviewer" },
  });
  fireEvent.change(screen.getByLabelText(/Review note/), {
    target: { value: note },
  });
  respond("pending");
  fireEvent.click(screen.getByText("Assign seven-day review"));
  await screen.findByText(/Draft pending/);
  expect(rpc.mock.calls[1]).toEqual([
    "review_master_draft",
    {
      p_action: "assign",
      p_reviewer: "reviewer",
      p_note: note,
      p_assessment_id: "test",
      p_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    },
  ]);
  expect(screen.queryByText("Accept draft")).toBeNull();
});
it("requires matching review before acceptance, then hides decision actions", async () => {
  await open("reviewer");
  expect(screen.queryByText("Accept draft")).toBeNull();
  respond("pending");
  fireEvent.click(screen.getByText(/Check assignment/));
  await screen.findByText("Accept draft");
  fireEvent.change(screen.getByLabelText(/Review note/), {
    target: { value: note },
  });
  respond("accepted");
  fireEvent.click(screen.getByText("Accept draft"));
  await screen.findByText(/Draft accepted/);
  expect(rpc.mock.calls[2][1].p_sha256).toBe(rpc.mock.calls[1][1].p_sha256);
  expect(screen.queryByText("Reject draft")).toBeNull();
});
it("withholds review on a mismatched receipt", async () => {
  await open("reviewer");
  rpc.mockResolvedValueOnce({
    data: { status: "pending", sha256: "other", reviewer: "reviewer" },
  });
  fireEvent.click(screen.getByText(/Check assignment/));
  await screen.findByText("Review fingerprint mismatch");
  expect(screen.queryByText("Accept draft")).toBeNull();
});
