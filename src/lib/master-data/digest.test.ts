// @vitest-environment node
import { it, expect } from "vitest";
import { masterDraftDigest as digest } from "./digest";
import type { Draft } from "./review";
const masterDraftDigest = (h: Parameters<typeof digest>[0], c: Draft[]) =>
  digest(h, c, "synthetic");
it("binds raw inputs and every correction field to the review, independent of object key order", async () => {
  const files = { materials: "a".repeat(64), equipment: "b".repeat(64) };
  const change: Draft = {
    site: "A",
    kind: "materials",
    id: "0001",
    field: "name",
    value: "Seal",
    basis: "Drawing 2",
  };
  const hash = await masterDraftDigest(files, [change]);
  expect(hash).toMatch(/^[0-9a-f]{64}$/);
  expect(
    await masterDraftDigest(
      { equipment: files.equipment, materials: files.materials },
      [change],
    ),
  ).toBe(hash);
  for (const [k, v] of Object.entries(change)) {
    expect(
      await masterDraftDigest(files, [
        { ...change, [k]: k === "kind" ? "equipment" : v + "!" },
      ]),
    ).not.toBe(hash);
  }
  expect(
    await masterDraftDigest({ ...files, equipment: "d".repeat(64) }, [change]),
  ).not.toBe(hash);
  await expect(masterDraftDigest({}, [change])).rejects.toThrow();
  await expect(masterDraftDigest(files, [])).rejects.toThrow();
});
