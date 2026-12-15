// @vitest-environment node
import { expect, it } from "vitest";
import { header, read } from "./review";
import { mapExports, sourceKey, sourceTypes, suggestSource } from "./source";
import { masterDraftDigest } from "./digest";
const files = {
  accounts:
    '"Account Name",Org,Number,ParentAccount\r\n"West, office",A,00012,',
};
const scope = {
  system: "generic_ems",
  instance: "EMS-QA",
  columns: { accounts: ["Org", "Number", "Account Name", "ParentAccount"] },
};
it("supports customer-specific headers without changing IDs or relying on column order", () => {
  for (const system of Object.keys(sourceTypes)) {
    const out = mapExports(files, { ...scope, system });
    expect(read(out).accounts[0]).toEqual({
      id: "00012",
      name: "West, office",
      site: "A",
      parent: "",
    });
  }
  expect(
    read(
      mapExports(
        { accounts: "Org,Number,ParentAccount,Account Name\nA,00012,,Team" },
        scope,
      ),
    ).accounts[0].name,
  ).toBe("Team");
});
it("rejects ambiguous, incomplete and changed mappings", () => {
  for (const columns of [
    ["Org", "Org", "Account Name", "ParentAccount"],
    ["Org", "Number", "Account Name"],
    ["Org", "Number", "Other", "ParentAccount"],
  ])
    expect(() =>
      mapExports(files, { ...scope, columns: { accounts: columns } }),
    ).toThrow();
  expect(() =>
    mapExports({ accounts: "Org,Org,Number,ParentAccount\nA,A,1," }, scope),
  ).toThrow();
  expect(() => mapExports(files, { ...scope, instance: "" })).toThrow();
  expect(() => mapExports(files, { ...scope, system: "unknown" })).toThrow();
  const suggested = suggestSource({
    accounts: header("accounts") + "\nHQ,X,Factory,",
  });
  expect(suggested.columns.accounts).toEqual(["site", "id", "name", "parent"]);
});
it("prevents reuse of a decision across installations, systems or changed field meanings", async () => {
  const hashes = { accounts: "1".repeat(64) };
  const edits = [
    {
      site: "A",
      kind: "accounts" as const,
      id: "00012",
      field: "name",
      value: "Main",
      basis: "chart",
    },
  ];
  const original = await masterDraftDigest(hashes, edits, sourceKey(scope));
  for (const other of [
    { ...scope, system: "maximo" },
    { ...scope, instance: "EMS-PROD" },
    {
      ...scope,
      columns: { accounts: ["Number", "Org", "Account Name", "ParentAccount"] },
    },
  ])
    expect(await masterDraftDigest(hashes, edits, sourceKey(other))).not.toBe(
      original,
    );
});
