// ---------------------------------------------------------------------------
// reconcileQuickTextColors — keeps the colour of each line of the « Saisie
// rapide » text while the text is edited (lines inserted, removed, moved).
//
// A colour is attached to a line key, not to a line index:
// - `#n` for the line of an existing template (`[n]`);
// - `new:<text>#<occurrence>` for the line of a new template.
//
// A new line whose key is unknown takes:
// - the colour of the line that was at the same index when the text has the
//   same number of lines (the line is being typed);
// - else the next colour of the palette (pickNextQuickTextColor).
//
// Returns { lineKeys, colorByKey }: `lineKeys[i]` is null for a line that is
// not a template. `colorByKey` only keeps the keys still in the text.
// lineKind: `kind` of the lines carrying a colour ("TEMPLATE" by default; the
// business objects quick text reuses these rules with its own kind).
// ---------------------------------------------------------------------------

export default function reconcileQuickTextColors({
  text,
  lines,
  previousLineKeys,
  colorByKey,
  palette,
  lineKind = "TEMPLATE",
}) {
  const rawLines = (text ?? "").split("\n");
  const sameLineCount = previousLineKeys?.length === rawLines.length;
  const occurrences = new Map();
  const nextColorByKey = {};

  const lineKeys = (lines ?? []).map((line) => {
    if (line.kind !== lineKind) return null;
    if (line.ref !== null) return `#${line.ref}`;
    const lineText = rawLines[line.lineIndex].trim();
    const occurrence = occurrences.get(lineText) ?? 0;
    occurrences.set(lineText, occurrence + 1);
    return `new:${lineText}#${occurrence}`;
  });

  // known keys first: their colours are the ones the rotation avoids
  lineKeys.forEach((key) => {
    if (key && colorByKey?.[key]) nextColorByKey[key] = colorByKey[key];
  });

  lineKeys.forEach((key, index) => {
    if (!key || nextColorByKey[key] || key.startsWith("#")) return;
    const previousKey = sameLineCount ? previousLineKeys[index] : null;
    nextColorByKey[key] =
      (previousKey && colorByKey?.[previousKey]) ||
      pickNextQuickTextColor(palette, Object.values(nextColorByKey));
  });

  return { lineKeys, colorByKey: nextColorByKey };
}

// Least used colour of the palette (the first one on a tie): the colours
// rotate, and the ones already taken in the listing come last.
export function pickNextQuickTextColor(palette, usedColors) {
  if (!palette?.length) return null;
  const countByColor = new Map();
  (usedColors ?? []).forEach((color) => {
    const key = (color ?? "").toLowerCase();
    countByColor.set(key, (countByColor.get(key) ?? 0) + 1);
  });
  let best = palette[0];
  let bestCount = Infinity;
  for (const color of palette) {
    const count = countByColor.get(color.toLowerCase()) ?? 0;
    if (count < bestCount) {
      best = color;
      bestCount = count;
    }
  }
  return best;
}
