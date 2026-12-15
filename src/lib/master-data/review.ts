import type { Delta } from "./reconciliation";
import { parseCSV } from "../fleet-import";
import { assessSerial } from "../asset-identity/serials";
// Export identifiers are scoped source keys, never SyncAI UUIDs. No asset upsert.
export const fields = {
  partners: ["name", "business_key", "role"],
  accounts: ["name", "parent"],
  centres: ["name", "parent", "account"],
  locations: ["parent", "name"],
  equipment: ["parent", "location", "name", "manufacturer", "serial_number"],
  materials: ["name", "manufacturer", "part_number", "unit"],
  bom: ["equipment", "material", "quantity", "unit"],
  tasks: ["task_label"],
  plans: ["equipment", "task_code", "interval_value", "interval_basis"],
};
export type Kind = keyof typeof fields;
export const kinds = Object.keys(fields) as Kind[];
export type Files = Partial<Record<Kind, string>>;
type Row = Record<string, string>;
export type Data = Record<Kind, Row[]>;
export type Draft = {
  site?: string;
  kind: Kind;
  id: string;
  field: string;
  value: string;
  basis: string;
};
export const header = (kind: Kind) => ["site", "id", ...fields[kind]].join(",");
export const example: Record<Kind, string> = {
  partners: header("partners") + "\nA,V1,Example supplier,K1,supplier",
  accounts: header("accounts") + "\nA,G1,Expenses,",
  centres: header("centres") + "\nA,C1,Operations,,G2",
  locations: header("locations") + "\nA,L1,L2,Plant\nA,L2,L1,Water",
  equipment:
    header("equipment") +
    '\nA,0001,,L2,"Pump, A",Demo,3KR01234\nA,0002,,L9,Pump B,Demo,3KR01234',
  materials:
    header("materials") +
    "\nA,M1,Seal,Sample,P1,EA\nA,M2,Seal kit,Sample,P1,EA",
  bom: header("bom") + "\nA,10,0001,M1,0,KG\nA,20,0001,M1,2,EA",
  tasks: header("tasks") + "\nA,T1,Inspect seal\nA,T2,",
  plans:
    header("plans") +
    "\nA,P1,0001,T1,0,run_hours\nA,P2,0001,T1,20,run_hours\nA,P3,0002,T9,1,calendar_days",
};
export function checkQuotes(text: string) {
  let state: "begin" | "text" | "inside" | "end" = "begin";
  for (const c of text) {
    if (state === "inside") {
      if (c === '"') state = "end";
      continue;
    }
    if (c === "," || c === "\n") state = "begin";
    else if (c === '"' && state !== "text") state = "inside";
    else if (c === '"' || state === "end") throw Error("Invalid CSV quotation");
    else state = "text";
  }
  if (state === "inside") throw Error("Unclosed CSV quotation");
}
export function read(files: Files, multi = false): Data {
  const data = {} as Data;
  const sites = new Set<string>();
  for (const kind of kinds) {
    data[kind] = [];
    if (files[kind] === undefined) continue;
    const text = files[kind]!.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    if (!text || text.length > 5000000 || text.includes("\0"))
      throw Error("Check file size and UTF-8 encoding");
    checkQuotes(text);
    const [names, ...lines] = parseCSV(text);
    const expected = header(kind).split(",");
    if (
      !names ||
      names.length !== expected.length ||
      expected.some((n) => !names.includes(n))
    )
      throw Error("Expected " + kind + " columns " + header(kind));
    if (!lines.length || lines.length > 5000)
      throw Error("Use 1–5,000 records per file");
    data[kind] = lines.map((values, i) => {
      if (values.length !== names.length || values.some((v) => v.length > 512))
        throw Error("Check " + kind + " data row " + (i + 1));
      const row: Row = Object.fromEntries(
        names.map((n, j) => [n, values[j].trim()]),
      );
      sites.add(row.site);
      return row;
    });
  }
  if ((!multi && sites.size !== 1) || !sites.size || sites.has(""))
    throw Error("Use exactly one nonempty site across all files");
  for (const [k, deps] of [
    ["centres", ["accounts"]],
    ["equipment", ["locations"]],
    ["bom", ["materials", "equipment"]],
    ["plans", ["tasks", "equipment"]],
  ] as const)
    if (data[k].length && deps.some((d) => !data[d].length))
      throw Error(k + " requires " + deps.join(" and "));
  return data;
}
function index(rows: Row[], key = (r: Row) => r.id) {
  const m = new Map<string, Row[]>();
  for (const row of rows) {
    const id = key(row);
    if (!id) continue;
    if (!m.has(id)) m.set(id, []);
    m.get(id)!.push(row);
  }
  return m;
}
const norm = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");
const pair = (a: string, b: string) => (a && b ? JSON.stringify([a, b]) : "");
const positive = (s: string) =>
  /^\d+(\.\d+)?$/.test(s) && Number.isFinite(Number(s)) && Number(s) > 0;
function partition(data: Data) {
  const sites = new Map<string, Data>();
  for (const k of kinds)
    for (const row of data[k]) {
      if (!sites.has(row.site))
        sites.set(
          row.site,
          Object.fromEntries(kinds.map((x) => [x, [] as Row[]])) as Data,
        );
      sites.get(row.site)![k].push(row);
    }
  return sites;
}
const duplicateKey = (kind: Kind, r: Row) =>
  kind === "partners"
    ? norm(r.business_key)
    : kind === "materials"
      ? pair(norm(r.manufacturer), norm(r.part_number))
      : kind === "equipment"
        ? pair(
            norm(r.manufacturer),
            assessSerial(r.serial_number).normalised || norm(r.serial_number),
          )
        : "";
export function review(data: Data) {
  const shared = new Map<string, Set<string>>();
  const positions = new Map<Row, number>();
  for (const k of kinds)
    data[k].forEach((r, i) => {
      positions.set(r, i + 1);
      const key = pair(k, duplicateKey(k, r));
      if (key) {
        if (!shared.has(key)) shared.set(key, new Set());
        shared.get(key)!.add(r.site);
      }
    });
  return [...partition(data).values()]
    .flatMap((site) => siteReview(site))
    .map((item) => {
      const key = pair(item.kind, duplicateKey(item.kind, item.row));
      if ((shared.get(key)?.size ?? 0) > 1)
        item.flags.push("Shared business key across sites");
      return { ...item, line: positions.get(item.row)! };
    });
}
function siteReview(data: Data) {
  const keys = Object.fromEntries(
    kinds.map((k) => [k, index(data[k])]),
  ) as Record<Kind, ReturnType<typeof index>>;
  const serial = (r: Row) =>
    pair(
      norm(r.manufacturer),
      assessSerial(r.serial_number).normalised || norm(r.serial_number),
    );
  const part = (r: Row) => pair(norm(r.manufacturer), norm(r.part_number));
  const component = (r: Row) => pair(r.equipment, r.material);
  const task = (r: Row) => pair(r.equipment, r.task_code);
  const group = {
    partners: index(data.partners, (r) => norm(r.business_key)),
    equipment: index(data.equipment, serial),
    materials: index(data.materials, part),
    bom: index(data.bom, component),
    plans: index(data.plans, task),
  };
  // Memoize each ancestry path, including defects inherited by descendants.
  const ancestry = (
    kind: "equipment" | "locations" | "accounts" | "centres",
  ) => {
    const cache = new Map<string, string>();
    return (start: string) => {
      let id = start,
        reason = "";
      const visited = new Set<string>();
      while (id) {
        if (cache.has(id)) {
          reason = cache.get(id)!;
          break;
        }
        if (visited.has(id)) {
          reason = "Parent cycle";
          break;
        }
        visited.add(id);
        const parent = keys[kind].get(id);
        if (!parent || parent.length !== 1) {
          reason = "Unresolved parent " + id;
          break;
        }
        id = parent[0].parent;
      }
      for (const v of visited) cache.set(v, reason);
      return reason;
    };
  };
  const paths = {
    accounts: ancestry("accounts"),
    centres: ancestry("centres"),
    locations: ancestry("locations"),
    equipment: ancestry("equipment"),
  };
  return kinds.flatMap((kind) =>
    data[kind].map((row, i) => {
      const flags: string[] = [];
      const lookup = (k: Kind, id: string, label: string) => {
        const hits = keys[k].get(id);
        if (hits?.length === 1) return hits[0];
        flags.push((hits ? "Ambiguous " : "Missing ") + label + " reference");
      };
      const unique = keys[kind].get(row.id)?.length === 1;
      if (!unique) flags.push(row.id ? "Repeated ID" : "Missing ID");
      if (row.name === "" || row.task_label === "")
        flags.push("Missing description");
      if (
        kind === "equipment" ||
        kind === "locations" ||
        kind === "accounts" ||
        kind === "centres"
      ) {
        const reason = paths[kind](row.parent);
        if (reason) flags.push(reason);
      }
      let related: Row[] | undefined;
      if (kind === "centres") lookup("accounts", row.account, "account");
      if (kind === "partners") {
        if (!row.role) flags.push("Missing partner role");
        if (!row.business_key) flags.push("No partner comparison key");
        related = group.partners.get(norm(row.business_key));
        if (related && related.length > 1) flags.push("Partner key match");
      }
      if (kind === "equipment") {
        if (
          lookup("locations", row.location, "location") &&
          paths.locations(row.location)
        )
          flags.push("Invalid location hierarchy");
        related = group.equipment.get(serial(row));
        if (!row.serial_number || !row.manufacturer)
          flags.push("Incomplete serial comparison");
        if (related && related.length > 1) flags.push("Equipment serial match");
      }
      if (kind === "materials") {
        related = group.materials.get(part(row));
        if (!row.part_number || !row.manufacturer)
          flags.push("Incomplete part comparison");
        if (!row.unit) flags.push("Missing unit");
        if (related && related.length > 1) flags.push("Material part match");
      }
      if (kind === "bom") {
        lookup("equipment", row.equipment, "equipment");
        const material = lookup("materials", row.material, "material");
        if (!positive(row.quantity)) flags.push("Quantity must be positive");
        if (!row.unit) flags.push("Missing unit");
        else if (material && material.unit !== row.unit)
          flags.push("Unit differs from material");
        related = group.bom.get(component(row));
        if (related && related.length > 1) flags.push("Repeated BOM component");
      }
      if (kind === "plans") {
        lookup("equipment", row.equipment, "equipment");
        lookup("tasks", row.task_code, "task");
        if (!positive(row.interval_value))
          flags.push("Interval must be positive");
        if (!["calendar_days", "run_hours"].includes(row.interval_basis))
          flags.push("Check interval basis");
        related = group.plans.get(task(row));
        if (related && related.length > 1)
          flags.push("Repeated task for equipment");
      }
      return {
        kind,
        id: row.id,
        line: i + 1,
        row,
        unique,
        flags,
        related:
          related && related.length > 1
            ? related.slice(0, 6).map((r) => r.id)
            : [],
      };
    }),
  );
}
export function applyDraft(data: Data, changes: Draft[]) {
  const copy = structuredClone(data);
  const sites = partition(copy);
  const maps = new Map(
    [...sites].map(([site, group]) => [
      site,
      new Map(kinds.map((k) => [k, index(group[k])])),
    ]),
  );
  const seen = new Set<string>();
  for (const c of changes) {
    const site = c.site ?? (sites.size === 1 ? [...sites.keys()][0] : "");
    const targets = maps.get(site)?.get(c.kind)?.get(c.id);
    const key = JSON.stringify([site, c.kind, c.id, c.field]);
    if (
      targets?.length !== 1 ||
      !fields[c.kind].includes(c.field) ||
      !c.basis.trim() ||
      c.value.length > 512 ||
      c.value.includes("\0") ||
      seen.has(key) ||
      targets[0][c.field] === c.value.trim()
    )
      throw Error(
        "Choose a unique source row, a changed field and supporting evidence",
      );
    seen.add(key);
    targets[0][c.field] = c.value.trim();
  }
  return copy;
}
type Finding = ReturnType<typeof review>[number];
export function reconcile(data: Data, after: Data, changes: Draft[]) {
  const proposed = applyDraft(data, changes);
  const scope = (d: Data) =>
    JSON.stringify(
      kinds.map((k) => [...new Set(d[k].map((r) => r.site))].sort()),
    );
  if (scope(data) !== scope(after))
    throw Error("Match site and extract types before comparing");
  const key = (r: { kind: Kind; id: string; site?: string; row?: Row }) =>
    JSON.stringify([
      r.row?.site ?? r.site ?? data[r.kind][0]?.site,
      r.kind,
      r.id,
    ]);
  const left = review(data),
    right = review(after);
  const a = new Map(left.map((r) => [key(r), r])),
    b = new Map(right.map((r) => [key(r), r]));
  const edits = new Map<string, Draft[]>();
  for (const c of changes) edits.set(key(c), [...(edits.get(key(c)) || []), c]);
  function compare(old?: Finding, now?: Finding) {
    const r = old || now!;
    const ambiguous =
      !(a.get(key(r))?.unique ?? true) || !(b.get(key(r))?.unique ?? true);
    const status = ambiguous
      ? "Check key"
      : !old
        ? "Added row"
        : !now
          ? "Missing row"
          : now.flags.some((f) => !old.flags.includes(f))
            ? "New flag"
            : now.flags.length
              ? "Still flagged"
              : old.flags.length
                ? "Recheck evidence"
                : "No flags";
    const expected = edits.get(key(r));
    const deltas: Delta[] = [];
    if (!ambiguous && old && now) {
      const planned = proposed[r.kind][old.line - 1];
      for (const field of fields[r.kind]) {
        const before = old.row[field],
          observed = now.row[field],
          target = planned[field];
        if (before === target && observed === before) continue;
        const outcome =
          before === target
            ? "Unexpected"
            : observed === target
              ? "Matched"
              : observed === before
                ? "Unchanged"
                : "Conflict";
        deltas.push({ field, before, expected: target, observed, outcome });
      }
    }
    const match = !expected
      ? ""
      : ambiguous || !old || !now
        ? "Unverified"
        : deltas.filter((d) => d.outcome === "Matched").length ===
            expected.length
          ? "Matches draft"
          : "Differs from draft";
    return { kind: r.kind, id: r.id, old, now, status, match, deltas };
  }
  return [
    ...left.map((r) =>
      compare(r, r.unique && b.get(key(r))?.unique ? b.get(key(r)) : undefined),
    ),
    ...right
      .filter((r) => !r.unique || !a.get(key(r))?.unique)
      .map((r) => compare(undefined, r)),
  ];
}
