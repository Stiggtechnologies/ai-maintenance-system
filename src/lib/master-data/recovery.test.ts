import { expect, it } from "vitest";
import { recoveryDraft, journalHeader } from "./recovery";
import { applyDraft, read, type Draft, reconcile } from "./review";
import { summarize } from "./reconciliation";
const original = read(
  {
    accounts:
      "site,id,name,parent\nHQ,01,Original,\nWEST,01,Field,\nHQ,02,Root,",
  },
  true,
);
const changes: Draft[] = [
  {
    kind: "accounts",
    site: "HQ",
    id: "01",
    field: "name",
    value: "Changed",
    basis: "Fixture A",
  },
  {
    kind: "accounts",
    site: "HQ",
    id: "01",
    field: "parent",
    value: "02",
    basis: "Fixture B",
  },
];
const partial = applyDraft(original, changes.slice(0, 1));
const entry = "TEST-01,DOC-012,HQ,accounts,01,name,Original,Changed";
const journal = journalHeader + "\n" + entry;
const fingerprint = "a".repeat(64);
function plan(log = journal, latest = partial, recorded = partial) {
  return recoveryDraft(original, changes, recorded, latest, log, fingerprint);
}
it("prepares only the completed portion for separate review and reconciles its inverse", () => {
  const restore = plan();
  expect(restore).toHaveLength(1);
  expect(restore[0]).toMatchObject({
    site: "HQ",
    kind: "accounts",
    field: "name",
    value: "Original",
  });
  expect(restore[0].basis).toContain("DOC-012");
  expect(restore[0].basis).toContain(fingerprint);
  expect(applyDraft(partial, restore)).toEqual(original);
  expect(summarize(reconcile(partial, original, restore), 1).result).toBe(
    "Mapped values match",
  );
  expect(partial.accounts[0].name).toBe("Changed");
});
it("requires the journal to account for every observed edit exactly once", () => {
  for (const log of [
    journalHeader,
    journal + "\n" + entry,
    journal.replace("Original", "Else"),
    journal.replace("Changed", "Other"),
    journal.replace("HQ", "WEST"),
    journal.replace("01,name", "1,name"),
    journal.replace("DOC-012", ""),
    journal + '"',
    journal.replace("accounts", "plans"),
  ])
    expect(() => plan(log)).toThrow();
  const all = applyDraft(original, changes);
  expect(() => plan(journal, all, all)).toThrow();
  const second = "TEST-01,DOC-013,HQ,accounts,01,parent,,02";
  expect(plan(journal + "\n" + second, all, all)).toHaveLength(2);
  expect(() =>
    plan(journal + "\n" + second.replace("TEST-01", "TEST-02"), all, all),
  ).toThrow();
});
it("stops on any unrelated change, drift, ambiguous key, conflict or missing field", () => {
  for (const edit of [
    (r: typeof partial) => (r.accounts[1].name = "Else"),
    (r: typeof partial) => (r.accounts[0].name = "Third"),
    (r: typeof partial) => r.accounts.push(r.accounts[0]),
    (r: typeof partial) => r.accounts.pop(),
  ]) {
    const modified = structuredClone(partial);
    edit(modified);
    expect(() => plan(journal, modified)).toThrow();
    expect(() => plan(journal, modified, modified)).toThrow();
  }
  expect(() => plan(journal, original, original)).toThrow();
});
it("refuses an inverse that reintroduces invalid references", () => {
  const invalid = structuredClone(original);
  invalid.accounts[0].parent = "X";
  const repaired = applyDraft(invalid, changes.slice(1));
  expect(() =>
    recoveryDraft(
      invalid,
      changes.slice(1),
      repaired,
      repaired,
      journalHeader + "\nTEST-01,DOC-013,HQ,accounts,01,parent,X,02",
      fingerprint,
    ),
  ).toThrow(/warning/);
});
