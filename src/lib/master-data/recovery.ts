import { parseCSV } from "../fleet-import";
import {
  applyDraft,
  checkQuotes,
  reconcile,
  type Data,
  type Draft,
} from "./review";
import { summarize } from "./reconciliation";

export const journalHeader = "batch,document,site,kind,id,field,before,after";

// Mapped change documents support a human review, never direct execution.
// Deliberately stop the entire proposal if the completed subset is uncertain.
export function recoveryDraft(
  original: Data,
  edits: Draft[],
  recorded: Data,
  current: Data,
  journal: string,
  originDigest: string,
): Draft[] {
  if (!/^[a-f0-9]{64}$/.test(originDigest))
    throw Error("Original draft fingerprint required");
  const drift = summarize(reconcile(recorded, current, []), 0);
  if (drift.result !== "No staged changes")
    throw Error(
      "The current extract differs from the recorded result. Investigate before recovery.",
    );
  const result = reconcile(original, recorded, edits);
  const checks = summarize(result, edits.length);
  if (
    !checks.matched ||
    checks.conflicts ||
    checks.unexpected ||
    checks.missing ||
    checks.added ||
    checks.ambiguousRows ||
    checks.unverified
  )
    throw Error(
      "Recovery requires matched edits and no unresolved records, conflicts or unrelated changes.",
    );
  if (!journal || journal.length > 5000000 || journal.includes("\0"))
    throw Error("Use one change document export up to 5 MB");
  const text = journal.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  checkQuotes(text);
  const [headers, ...lines] = parseCSV(text);
  if (
    !headers ||
    JSON.stringify(headers) !== JSON.stringify(journalHeader.split(",")) ||
    lines.length !== checks.matched
  )
    throw Error(
      "Check journal headers and include one document row per matched field.",
    );
  const documents = new Map<string, string>();
  const batch = lines[0][0];
  for (const line of lines) {
    const [run, ref, ...values] = line;
    if (
      line.length !== 8 ||
      run !== batch ||
      ![run, ref].every((x) => /^[A-Za-z0-9_./:-]{1,100}$/.test(x)) ||
      values.some((v) => v.length > 512)
    )
      throw Error(
        "Supply one batch and a document reference for every change.",
      );
    const key = JSON.stringify(values);
    if (documents.has(key)) throw Error("Repeated journal entry");
    documents.set(key, ref);
  }
  const inverse: Draft[] = [];
  for (const r of result) {
    for (const d of r.deltas) {
      if (d.outcome !== "Matched") continue;
      const site = r.old!.row.site;
      const ref = documents.get(
        JSON.stringify([site, r.kind, r.id, d.field, d.before, d.observed]),
      );
      if (!ref)
        throw Error(
          "Change document does not match the exact scope, key, field and values.",
        );
      inverse.push({
        site,
        kind: r.kind,
        id: r.id,
        field: d.field,
        value: d.before,
        basis:
          "Recovery proposal · batch " +
          batch +
          " · document " +
          ref +
          " · original draft " +
          originDigest,
      });
    }
  }
  const simulated = applyDraft(current, inverse);
  const safety = summarize(
    reconcile(current, simulated, inverse),
    inverse.length,
  );
  if (safety.newFlags)
    throw Error(
      "Restoring the previous values would introduce a data warning. Request a corrective change instead.",
    );
  if (
    safety.result !== "Mapped values match" ||
    summarize(reconcile(original, simulated, []), 0).result !==
      "No staged changes"
  )
    throw Error(
      "The proposed recovery did not reproduce the original mapped state.",
    );
  return inverse;
}
