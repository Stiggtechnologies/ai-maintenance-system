import { kinds, type Files, type reconcile } from "./review";

export function compareSources(original: Files, current: Files) {
  for (const files of [original, current]) {
    const present = kinds.filter((k) => files[k] !== undefined);
    if (
      !present.length ||
      present.some((k) => !/^[a-f0-9]{64}$/.test(files[k]!))
    )
      throw Error("Verified source hashes are required");
  }
  return kinds.filter((k) => original[k] !== current[k]);
}
export type Delta = {
  field: string;
  before: string;
  expected: string;
  observed: string;
  outcome: "Matched" | "Unchanged" | "Conflict" | "Unexpected";
};

export function summarize(
  comparison: ReturnType<typeof reconcile>,
  requested: number,
) {
  const counts = {
    requested,
    matched: 0,
    unchanged: 0,
    conflicts: 0,
    unexpected: 0,
    unverified: requested,
    added: 0,
    missing: 0,
    ambiguousRows: 0,
    newFlags: 0,
    flaggedRows: 0,
  };
  for (const line of comparison) {
    if (line.status === "Added row") counts.added++;
    if (line.status === "Missing row") counts.missing++;
    if (line.status === "Check key") counts.ambiguousRows++;
    if (line.now?.flags.length) counts.flaggedRows++;
    if (line.now)
      counts.newFlags += line.now.flags.filter(
        (f) => !line.old?.flags.includes(f),
      ).length;
    for (const change of line.deltas) {
      if (change.outcome === "Unexpected") {
        counts.unexpected++;
        continue;
      }
      counts.unverified--;
      if (change.outcome === "Matched") counts.matched++;
      else if (change.outcome === "Conflict") counts.conflicts++;
      else counts.unchanged++;
    }
  }
  const failure =
    counts.matched !== requested ||
    counts.unverified !== 0 ||
    counts.unexpected ||
    counts.added ||
    counts.missing ||
    counts.ambiguousRows ||
    counts.newFlags;
  return {
    ...counts,
    result: failure
      ? "Investigate"
      : !requested
        ? "No staged changes"
        : "Mapped values match",
  };
}
