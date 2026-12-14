const NUMBER = "-?\\d+(?:[.,]\\d+)?";
const PAIR_RE = new RegExp(`^\\s*(${NUMBER})\\s*[;\\s]\\s*(${NUMBER})\\s*$`);
const DOTTED_PAIR_RE = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

/** "48,68" / "48.68" → 48.68, NaN when it is not a number. */
export function parseDecimal(text) {
  const s = String(text ?? "")
    .trim()
    .replace(",", ".");
  if (!s || !/^-?\d*\.?\d+$/.test(s)) return NaN;
  return Number(s);
}

/**
 * A pasted "lat, lng" pair ("48.6836, 2.1929", as copied from a map, or
 * "48,6836 ; 2,1929") → { lat, lng }, null when the text is not a pair.
 */
export function parseLatLngPair(text) {
  const s = String(text ?? "");
  const m = s.match(DOTTED_PAIR_RE) ?? s.match(PAIR_RE);
  if (!m) return null;
  const lat = parseDecimal(m[1]);
  const lng = parseDecimal(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}
