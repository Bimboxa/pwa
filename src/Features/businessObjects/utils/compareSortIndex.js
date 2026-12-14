// Comparator of fractional-indexing keys (sortIndex / rank). The keys are
// base-62 strings ordered by char code ("Zz" < "a0" < "aA" < "aa"): never
// compare them with localeCompare, which ranks letters case-insensitively
// and sends a key generated before the first sibling ("Zz") to the end.
// A missing key sorts first.
export default function compareSortIndex(a, b) {
  const ka = String(a ?? "");
  const kb = String(b ?? "");
  if (ka < kb) return -1;
  if (ka > kb) return 1;
  return 0;
}
