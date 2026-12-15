import { it, expect } from "vitest";
import {
  read,
  review,
  reconcile,
  example,
  applyDraft,
  type Draft,
} from "./review";
const rows = read(example);
it("follows both hierarchies and checks related maintenance records", () => {
  const flags = review(rows).flatMap((r) => r.flags);
  for (const f of [
    "Parent cycle",
    "Equipment serial match",
    "Material part match",
    "Quantity must be positive",
    "Unit differs from material",
    "Repeated BOM component",
    "Repeated task for equipment",
    "Missing task reference",
    "Interval must be positive",
    "Missing description",
  ])
    expect(flags).toContain(f);
});
it("retains leading zeros and quoted text and refuses malformed or mixed extracts", () => {
  expect(rows.equipment[0].id).toBe("0001");
  expect(rows.equipment[0].name).toBe("Pump, A");
  for (const tail of ["\nOTHER,Z,,", '\nA,"unclosed', "\nA,1"])
    expect(() =>
      read({ ...example, locations: example.locations + tail }),
    ).toThrow();
  expect(() => read({ ...example, materials: undefined })).toThrow();
});
it("rechecks a draft without mutating source and compares exact fields independently of order", () => {
  const changes: Draft[] = [
    {
      kind: "bom",
      id: "10",
      field: "quantity",
      value: "2",
      basis: "Marked drawing R2",
    },
  ];
  const next = applyDraft(rows, changes);
  expect(rows.bom[0].quantity).toBe("0");
  expect(next.bom[0].quantity).toBe("2");
  next.bom.reverse();
  expect(reconcile(rows, next, changes).find((r) => r.id === "10")?.match).toBe(
    "Matches draft",
  );
  expect(reconcile(rows, rows, changes).find((r) => r.id === "10")?.match).toBe(
    "Differs from draft",
  );
  for (const bad of [
    { field: "id" },
    { basis: " " },
    { id: "unknown" },
    { field: "__proto__" },
  ])
    expect(() => applyDraft(rows, [{ ...changes[0], ...bad }])).toThrow();
  expect(() => applyDraft(rows, changes.concat(changes))).toThrow();
});
it("never credits disappearance, ambiguous keys or a site switch", () => {
  const next = structuredClone(rows);
  next.equipment.shift();
  next.materials.push(next.materials[0]);
  const result = reconcile(rows, next, []);
  expect(result.find((r) => r.id === "0001")?.status).toBe("Missing row");
  expect(result.filter((r) => r.status === "Check key")).toHaveLength(3);
  expect(() =>
    reconcile(
      rows,
      read(
        Object.fromEntries(
          Object.entries(example).map(([k, v]) => [
            k,
            v.replaceAll("\nA,", "\nB,"),
          ]),
        ),
      ),
      [],
    ),
  ).toThrow();
});
it("separates sites, checks business partners, cost centres and accounts and flags reused business keys across sites", () => {
  const data = read(
    {
      ...example,
      partners:
        "site,id,name,business_key,role\nA,V1,Demo,K1,supplier\nB,V1,Demo,K1,supplier",
      accounts: "site,id,name,parent\nA,G1,Expenses,G1",
      centres: "site,id,name,parent,account\nA,C1,Works,,G2",
    },
    true,
  );
  const findings = review(data);
  expect(
    findings.filter((x) =>
      x.flags.includes("Shared business key across sites"),
    ),
  ).toHaveLength(2);
  expect(
    findings.filter((x) => x.kind === "partners").every((x) => x.unique),
  ).toBe(true);
  expect(findings.find((x) => x.kind === "centres")?.flags).toContain(
    "Missing account reference",
  );
  expect(findings.find((x) => x.kind === "accounts")?.flags).toContain(
    "Parent cycle",
  );
  expect(() =>
    applyDraft(data, [
      {
        kind: "partners",
        id: "V1",
        field: "name",
        value: "Other",
        basis: "example",
      },
    ]),
  ).toThrow();
});
