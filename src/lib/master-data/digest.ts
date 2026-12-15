import { kinds, type Draft, type Files } from "./review";

// Hash ordered tuples so a restored JSON document's property order is irrelevant.
// The fingerprint intentionally excludes comparison results and UI presentation.
export async function masterDraftDigest(
  hashes: Files,
  changes: Draft[],
  source: string,
) {
  const sources = kinds
    .filter((k) => hashes[k] !== undefined)
    .map((k) => [k, hashes[k]]);
  if (
    !source ||
    !changes.length ||
    !sources.length ||
    sources.some(([, h]) => !h || !/^[a-f0-9]{64}$/.test(h)) ||
    changes.some((c) => !c.site || !hashes[c.kind])
  )
    throw Error("Verified source files and scoped edits required");
  const payload = JSON.stringify([
    "syncai-master-review-v2",
    source,
    sources,
    changes.map((c) => [c.site, c.kind, c.id, c.field, c.value, c.basis]),
  ]);
  const bytes = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(payload),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
