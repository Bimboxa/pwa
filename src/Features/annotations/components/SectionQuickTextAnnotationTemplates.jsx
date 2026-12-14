import { useMemo, useState } from "react";

import { Box, ButtonBase, Typography } from "@mui/material";

import {
  QUICK_TEXT_OTHER_CODE,
  QUICK_TEXT_SHAPE_CODES,
  getQuickTextCodeForTemplate,
} from "../constants/quickTextShapeCodes";

const LINE_HEIGHT = 24;
const PADDING_Y = 8;
const MIN_LINES = 8;
const MAX_LINES = 18;
const SWATCH_SIZE = 16;

const PLACEHOLDER = ["Ouvrages", "- (L) Mur ép. 20cm", "- (S) Dalle"].join(
  "\n"
);

const CODES_LEGEND = Object.entries(QUICK_TEXT_SHAPE_CODES)
  .map(([code, { label }]) => `${code} = ${label}`)
  .join(" · ");

// « Saisie rapide » tab of the « Nouveau gabarit » dialog: a multi-line text,
// one template per line, and — facing each template line — the colours of the
// palette, one click to pick. State and rules: useAnnotationTemplatesQuickText.
//
// The text does not wrap and both columns share the same line height, so a
// row of swatches always faces its line; the swatches follow the vertical
// scroll of the text.
export default function SectionQuickTextAnnotationTemplates({
  quickText,
  hasExistingTemplates,
}) {
  const {
    text,
    setText,
    lines,
    lineColors,
    setLineColor,
    palette,
    templates,
    refToId,
    diff,
  } = quickText;

  // strings

  const helperS =
    "Une ligne par gabarit : - (code) libellé. Une ligne sans code est un groupe, une ligne vide termine le groupe.";
  const existingHelperS =
    "[n] désigne un gabarit existant : libellé, groupe, couleur et ordre sont modifiables.";
  const noChangeS = "Aucune modification";

  // state

  const [scrollTop, setScrollTop] = useState(0);

  // helpers

  const height =
    Math.min(Math.max(lines.length + 1, MIN_LINES), MAX_LINES) * LINE_HEIGHT +
    2 * PADDING_Y;

  // lines with a colour to pick: every template line, but the existing
  // templates whose shape has no quick code
  const colorableLines = useMemo(() => {
    const templateById = new Map(templates.map((t) => [t.id, t]));
    return lines.map((line) => {
      if (line.kind !== "TEMPLATE") return false;
      if (line.ref === null) return Boolean(QUICK_TEXT_SHAPE_CODES[line.code]);
      const template = templateById.get(refToId[line.ref]);
      return (
        Boolean(template) &&
        getQuickTextCodeForTemplate(template) !== QUICK_TEXT_OTHER_CODE
      );
    });
  }, [lines, templates, refToId]);

  const errorLines = new Set(diff.errors.map((e) => e.lineIndex));

  const summaryS = getSummary(diff.counts) || noChangeS;

  // handlers

  function handleScroll(e) {
    setScrollTop(e.target.scrollTop);
  }

  // render

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1, p: 1 }}>
      <Box
        sx={{
          display: "flex",
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
          overflow: "hidden",
          "&:focus-within": { borderColor: "primary.main" },
        }}
      >
        <Box
          component="textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onScroll={handleScroll}
          placeholder={PLACEHOLDER}
          spellCheck={false}
          autoFocus
          wrap="off"
          sx={{
            flex: 1,
            minWidth: 0,
            height,
            m: 0,
            px: 1,
            py: `${PADDING_Y}px`,
            border: "none",
            outline: "none",
            resize: "none",
            bgcolor: "transparent",
            color: "text.primary",
            fontFamily: "monospace",
            fontSize: 13,
            lineHeight: `${LINE_HEIGHT}px`,
            whiteSpace: "pre",
            overflow: "auto",
          }}
        />

        {/* colours, one row per line of text */}
        <Box
          sx={{
            flexShrink: 0,
            height,
            overflow: "hidden",
            borderLeft: "1px solid",
            borderColor: "divider",
            bgcolor: "background.default",
          }}
        >
          <Box
            sx={{
              pt: `${PADDING_Y}px`,
              transform: `translateY(${-scrollTop}px)`,
            }}
          >
            {lines.map((line) => (
              <Box
                key={line.lineIndex}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: "2px",
                  height: LINE_HEIGHT,
                  px: 1,
                  minWidth: palette.length * (SWATCH_SIZE + 2) + 16,
                  ...(errorLines.has(line.lineIndex) && {
                    borderLeft: "3px solid",
                    borderColor: "error.main",
                  }),
                }}
              >
                {colorableLines[line.lineIndex] && (
                  <ColorSwatches
                    palette={palette}
                    value={lineColors[line.lineIndex]}
                    onChange={(color) => setLineColor(line.lineIndex, color)}
                  />
                )}
              </Box>
            ))}
          </Box>
        </Box>
      </Box>

      {/* live summary of what the save will do */}
      <Box sx={{ display: "flex", flexDirection: "column" }}>
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {summaryS}
        </Typography>
        {diff.errors.map((error) => (
          <Typography
            key={`e-${error.lineIndex}`}
            variant="caption"
            color="error"
          >
            {`Ligne ${error.lineIndex + 1} : ${error.message}`}
          </Typography>
        ))}
        {diff.warnings.map((warning) => (
          <Typography
            key={`w-${warning.lineIndex}`}
            variant="caption"
            color="warning.main"
          >
            {`Ligne ${warning.lineIndex + 1} : ${warning.message}`}
          </Typography>
        ))}
      </Box>

      <Box sx={{ display: "flex", flexDirection: "column" }}>
        <Typography variant="caption" color="text.secondary">
          {helperS}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {CODES_LEGEND}
        </Typography>
        {hasExistingTemplates && (
          <Typography variant="caption" color="text.secondary">
            {existingHelperS}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

// Colours of the palette, plus the current colour when it is not one of them
// (existing template).
function ColorSwatches({ palette, value, onChange }) {
  const current = (value ?? "").toLowerCase();
  const inPalette = palette.some((hex) => hex.toLowerCase() === current);
  const colors = value && !inPalette ? [...palette, value] : palette;

  return colors.map((hex) => {
    const selected = hex.toLowerCase() === current;
    return (
      <ButtonBase
        key={hex}
        onClick={() => onChange(hex)}
        title={hex}
        // the text keeps the focus (and its caret) on a click
        onMouseDown={(e) => e.preventDefault()}
        tabIndex={-1}
        sx={{
          flexShrink: 0,
          width: SWATCH_SIZE,
          height: SWATCH_SIZE,
          borderRadius: 0.5,
          bgcolor: hex,
          border: "2px solid",
          borderColor: selected ? "text.primary" : "transparent",
          boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)",
        }}
      />
    );
  });
}

function getSummary(counts) {
  const plural = (count, one, many) => `${count} ${count > 1 ? many : one}`;
  const parts = [];
  if (counts.created)
    parts.push(plural(counts.created, "gabarit créé", "gabarits créés"));
  if (counts.renamed) parts.push(plural(counts.renamed, "renommé", "renommés"));
  if (counts.regrouped)
    parts.push(
      plural(counts.regrouped, "changé de groupe", "changés de groupe")
    );
  if (counts.recolored)
    parts.push(plural(counts.recolored, "recoloré", "recolorés"));
  if (counts.groupsCreated)
    parts.push(plural(counts.groupsCreated, "groupe créé", "groupes créés"));
  if (counts.reordered) parts.push("ordre modifié");
  return parts.join(" · ");
}
