// Annotation groups in display order: fractional-indexing keys (orderIndex)
// compared by char code — never with localeCompare, which ranks the letters
// case-insensitively —, unranked groups last, then by name.
export default function sortAnnotationGroups(groups) {
  return [...(groups ?? [])].sort((a, b) => {
    const ka = a.orderIndex ?? null;
    const kb = b.orderIndex ?? null;
    if (ka !== kb) {
      if (ka == null) return 1;
      if (kb == null) return -1;
      return ka < kb ? -1 : 1;
    }
    return String(a.name ?? "").localeCompare(String(b.name ?? ""));
  });
}
