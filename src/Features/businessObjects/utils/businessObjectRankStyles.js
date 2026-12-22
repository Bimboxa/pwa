// « Style par rang » of a business-object listing: the row style of each
// tree rank (rank 1 = root rows), set in the listing's properties.
//
// Stored on the listing: listing.rankStyles = [{bold, bgTone, textTone}],
// index 0 = rank 1. RANK_STYLES_COUNT ranks are editable; the deeper rows
// take the style of the last rank. Absent / empty => the default display of
// the tree (grey title bands, white object rows).
//   bold: boolean — label (and number) in bold
//   bgTone: key of RANK_BG_TONES — grey tone of the row background
//   textTone: key of RANK_TEXT_TONES — label color, black or grey
//
// Pure module (node --test friendly).

export const RANK_STYLES_COUNT = 3;

// [key, label, theme color]
export const RANK_BG_TONES = [
  { key: "WHITE", label: "Blanc", color: "background.paper" },
  { key: "LIGHT", label: "Gris clair", color: "grey.100" },
  { key: "MEDIUM", label: "Gris", color: "grey.200" },
  { key: "DARK", label: "Gris foncé", color: "grey.300" },
];
export const RANK_TEXT_TONES = [
  { key: "BLACK", label: "Noir", color: "text.primary" },
  { key: "GREY", label: "Gris", color: "text.secondary" },
];

const DEFAULT_RANK_STYLE = { bold: false, bgTone: "WHITE", textTone: "BLACK" };

// Style proposed when « Style par rang » is switched on: three levels, from
// the chapters (bold on a grey band) down to the details (grey text).
export const DEFAULT_RANK_STYLES = [
  { bold: true, bgTone: "MEDIUM", textTone: "BLACK" },
  { bold: false, bgTone: "LIGHT", textTone: "BLACK" },
  { bold: false, bgTone: "WHITE", textTone: "GREY" },
];

const hasKey = (tones, key) => tones.some((tone) => tone.key === key);

// stored value → RANK_STYLES_COUNT clean entries, or null when there is none
export function normalizeRankStyles(rankStyles) {
  if (!Array.isArray(rankStyles) || rankStyles.length === 0) return null;
  return Array.from({ length: RANK_STYLES_COUNT }, (_, index) => {
    const style = rankStyles[index] ?? {};
    return {
      bold: Boolean(style.bold),
      bgTone: hasKey(RANK_BG_TONES, style.bgTone)
        ? style.bgTone
        : DEFAULT_RANK_STYLE.bgTone,
      textTone: hasKey(RANK_TEXT_TONES, style.textTone)
        ? style.textTone
        : DEFAULT_RANK_STYLE.textTone,
    };
  });
}

// rankStyles with the style of `rank` (1-based) patched
export function setRankStyle(rankStyles, rank, patch) {
  const styles = normalizeRankStyles(rankStyles) ?? DEFAULT_RANK_STYLES;
  return styles.map((style, index) =>
    index === rank - 1 ? { ...style, ...patch } : style
  );
}

// Row style of a rank (1-based): {bold, bgcolor, color} in theme colors, or
// null when the listing has no rank styles.
export function getRankRowStyle(rankStyles, rank) {
  const styles = normalizeRankStyles(rankStyles);
  if (!styles || !(rank >= 1)) return null;
  const style = styles[Math.min(rank, RANK_STYLES_COUNT) - 1];
  return {
    bold: style.bold,
    bgcolor: RANK_BG_TONES.find((tone) => tone.key === style.bgTone).color,
    color: RANK_TEXT_TONES.find((tone) => tone.key === style.textTone).color,
  };
}
