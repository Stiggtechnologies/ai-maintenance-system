import { parseCSV } from "../fleet-import";
import { checkQuotes, header, kinds, type Kind, type Files } from "./review";
// Reuse connector identifiers for source attribution only. No connector calls.
export const sourceTypes = {
  generic_cmms: "Other CMMS",
  generic_eam: "Other EAM",
  generic_ems: "Other EMS",
  generic_erp: "Other ERP",
  sap_pm: "SAP PM",
  sap_s4: "SAP S/4HANA",
  maximo: "IBM Maximo",
  oracle_eam: "Oracle EAM",
  other: "Other system",
};
export type Profile = {
  system: string;
  instance: string;
  columns: Partial<Record<Kind, string[]>>;
};
function extract(text: string) {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const end = normalized.indexOf("\n");
  if (end < 0) throw Error("Provide a header row and data");
  const first = normalized.slice(0, end);
  checkQuotes(first);
  const [names] = parseCSV(first);
  if (
    !names?.length ||
    new Set(names.map((n) => n.trim().toLowerCase())).size !== names.length ||
    names.some((n) => !n.trim() || n.length > 128 || n.includes("\0"))
  )
    throw Error("Use distinct, nonblank source headers");
  return { names, body: normalized.slice(end) };
}
export function suggestSource(files: Files) {
  const columns: Profile["columns"] = {},
    options: Profile["columns"] = {};
  for (const k of kinds) {
    if (files[k] === undefined) continue;
    const { names } = extract(files[k]!);
    const targets = header(k).split(",");
    if (names.length !== targets.length)
      throw Error(
        "For " +
          k +
          " supply exactly " +
          targets.length +
          " columns. Omit unrelated or sensitive fields.",
      );
    options[k] = names;
    columns[k] = targets.map(
      (t) => names.find((n) => n.trim().toLowerCase() === t) ?? "",
    );
  }
  return { columns, options };
}
export function sourceKey(p: Profile) {
  if (
    !Object.hasOwn(sourceTypes, p.system) ||
    !/^[-A-Za-z0-9_.]{1,80}$/.test(p.instance)
  )
    throw Error(
      "Choose a source and enter its short installation code using letters, numbers, dots, dashes or underscores",
    );
  return JSON.stringify([
    p.system,
    p.instance,
    kinds.filter((k) => p.columns[k]).map((k) => [k, p.columns[k]]),
  ]);
}
export function mapExports(files: Files, p: Profile): Files {
  sourceKey(p);
  const mapped: Files = {};
  for (const k of kinds) {
    const source = files[k],
      namesForTarget = p.columns[k];
    if (source === undefined && !namesForTarget) continue;
    if (source === undefined || !namesForTarget)
      throw Error("Use the original set of file types");
    const { names, body } = extract(source);
    const targets = header(k).split(",");
    if (
      namesForTarget.length !== targets.length ||
      names.length !== targets.length ||
      names.some((n) => !namesForTarget.includes(n))
    )
      throw Error(
        "Map each " +
          k +
          " column exactly once and retain the same source headers",
      );
    mapped[k] =
      names.map((n) => targets[namesForTarget.indexOf(n)]).join(",") + body;
  }
  return mapped;
}
