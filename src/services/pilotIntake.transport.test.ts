import { expect, it, vi } from "vitest";
import { listPilotIntakeRequests } from "./pilotIntake";

const transport = vi.hoisted(() => vi.fn<typeof fetch>());

vi.mock("../lib/supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://fixture.invalid", "local-fixture", {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: { fetch: transport },
    }),
  };
});

it("sends response and notification filters to the database before limiting rows", async () => {
  const rows = Array.from({ length: 401 }, (_, id) => ({
    id: String(id),
    first_responded_at: id >= 100 ? "2026-12-14T15:00:00Z" : null,
    notification_status: id === 0 ? "failed" : id === 1 ? "queued" : "notified",
  }));
  transport.mockImplementation(async (input) => {
    const url = new URL(String(input));
    expect(url.hostname).toBe("fixture.invalid");
    expect(url.pathname).toBe("/rest/v1/pilot_intake_requests");
    const q = url.searchParams;
    const filtered = rows.filter(
      (row) =>
        (!q.has("first_responded_at") || row.first_responded_at === null) &&
        (!q.has("notification_status") ||
          row.notification_status !== "notified"),
    );
    if (q.get("order") === "created_at.desc") filtered.reverse();
    const start = Number(q.get("offset"));
    return Response.json(filtered.slice(start, start + Number(q.get("limit"))));
  });

  const recent = await listPilotIntakeRequests();
  expect(recent).toHaveLength(300);
  expect(recent.some((row) => row.id === "0")).toBe(false);
  const issues = await listPilotIntakeRequests(51, {
    view: "notification",
    offset: 0,
  });
  expect(issues.map((row) => row.id)).toEqual(["0", "1"]);
  const issueQuery = new URL(String(transport.mock.calls[1][0])).searchParams;
  expect(issueQuery.get("first_responded_at")).toBe("is.null");
  expect(issueQuery.get("notification_status")).toBe("neq.notified");
  expect(issueQuery.get("order")).toBe("created_at.asc,id.asc");
  const second = await listPilotIntakeRequests(51, {
    view: "unanswered",
    offset: 50,
  });
  expect(second).toHaveLength(50);
  expect(second[0].id).toBe("50");
  expect(second[49].id).toBe("99");
  expect(transport).toHaveBeenCalledTimes(3);
});
