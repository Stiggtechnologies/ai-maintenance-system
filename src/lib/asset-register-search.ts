/** PostgREST OR filter matching a literal name or either supported asset tag. */
export function assetNameOrTagFilter(term: string): string {
  const literal = JSON.stringify(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return ["name", "tag", "asset_tag"].map(key => key + ".imatch." + literal).join(",");
}
