import { it, expect } from "vitest";
import { read, applyDraft, reconcile, type Draft } from "./review";
import { summarize, compareSources } from "./reconciliation";
const rows = read(
  { accounts: "site,id,name,parent\nA,01,Old,\nB,01,Other,\nA,02,Root," },
  true,
);
const changes: Draft[] = [
  {
    site: "A",
    kind: "accounts",
    id: "01",
    field: "name",
    value: "New",
    basis: "Chart",
  },
  {
    site: "A",
    kind: "accounts",
    id: "01",
    field: "parent",
    value: "02",
    basis: "Chart",
  },
];
const check = (after: typeof rows) =>
  summarize(reconcile(rows, after, changes), changes.length);
it("distinguishes every edit and catches silent collateral changes even when the requested values match", () => {
  const after = applyDraft(rows, changes);
  after.accounts.reverse();
  expect(check(after)).toMatchObject({
    result: "Mapped values match",
    matched: 2,
    unexpected: 0,
  });
  after.accounts[1].name = "Other changed";
  expect(check(after)).toMatchObject({
    result: "Investigate",
    matched: 2,
    unexpected: 1,
  });
  const other = reconcile(rows, after, changes).find(
    (r) => r.now?.row.site === "B",
  );
  expect(other?.deltas).toEqual([
    {
      field: "name",
      before: "Other",
      observed: "Other changed",
      expected: "Other",
      outcome: "Unexpected",
    },
  ]);
});
it("separates partial application from conflicting edits", () => {
  const after = applyDraft(rows, changes.slice(0, 1));
  expect(check(after)).toMatchObject({
    result: "Investigate",
    matched: 1,
    unchanged: 1,
  });
  after.accounts[0].parent = "01";
  expect(check(after)).toMatchObject({
    result: "Investigate",
    conflicts: 1,
    newFlags: 1,
  });
});
it("counts missing or ambiguous target edits only once and excludes additions", () => {
  const after = applyDraft(rows, changes);
  after.accounts.push(after.accounts[0]);
  expect(check(after)).toMatchObject({
    unverified: 2,
    matched: 0,
    result: "Investigate",
  });
  after.accounts.pop();
  after.accounts.shift();
  expect(check(after)).toMatchObject({ unverified: 2, missing: 1 });
  after.accounts.push({ site: "A", id: "03", name: "Added", parent: "" });
  expect(check(after)).toMatchObject({ added: 1, missing: 1 });
});
it("does not certify zero edits or accept a matching value with a new defect", () => {
  expect(summarize(reconcile(rows, rows, []), 0).result).toBe(
    "No staged changes",
  );
  const bad = [{ ...changes[1], value: "01" }];
  expect(
    summarize(reconcile(rows, applyDraft(rows, bad), bad), 1),
  ).toMatchObject({ result: "Investigate", newFlags: 1 });
});
it("detects changed, missing and extra extracts, rejects blank evidence", () => {
  const a = "a".repeat(64),
    b = "b".repeat(64);
  expect(compareSources({ bom: a }, { bom: a })).toEqual([]);
  expect(
    compareSources({ bom: a, plans: b }, { bom: b, equipment: a }),
  ).toEqual(["equipment", "bom", "plans"]);
  expect(() => compareSources({}, {})).toThrow();
  expect(() => compareSources({ bom: "" }, { bom: "" })).toThrow();
});
