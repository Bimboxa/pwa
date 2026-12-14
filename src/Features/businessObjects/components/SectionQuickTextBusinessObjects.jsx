import { useState } from "react";

import { Box, ButtonBase, Typography } from "@mui/material";

const LINE_HEIGHT = 24;
const PADDING_Y = 8;
const MIN_LINES = 8;
const MAX_LINES = 18;
const SWATCH_SIZE = 16;

const PLACEHOLDER = ["Gros œuvre []", "\tVoiles (m²)", "Joints (ml)"].join(
  "\n"
);

// « Création rapide » tab of the business object creation dialog: a
// multi-line text, one object per line, and — facing each line, for the
// types carrying a colour — the colours of the palette, one click to pick.
// State and rules: useBusinessObjectsQuickText (`quickText`).
//
// The text does not wrap and both columns share the same line height, so a
// row of swatches always faces its line; the swatches follow the vertical
// scroll of the text.
export default function SectionQuickTextBusinessObjects({
  quickText,
  type,
  hasColor,
}) {
  const {
    text,
    setText,
    lines,
    lineColors,
    setLineColor,
    palette,
    hasExistingObjects,
    diff,
  } = quickText;

  // strings

  const objectS = type.strings.objectLabel.toLowerCase();
  const helperS = `Une ligne par ${objectS}, TAB pour l'indentation. Unité entre parenthèses, en un seul mot : (m²), (ml), (u), (ens)... — sans parenthèses : pas d'unité. Titres entre crochets : [m²], ou [] sans unité.`;
  const existingHelperS = `[n] en début de ligne désigne un élément existant : libellé, unité, niveau, ordre${
    hasColor ? ", couleur" : ""
  } sont modifiables. Une ligne retirée ne supprime rien.`;
  const noChangeS = "Aucune modification";

  // state

  const [scrollTop, setScrollTop] = useState(0);

  // helpers

  const height =
    Math.min(Math.max(lines.length + 1, MIN_LINES), MAX_LINES) * LINE_HEIGHT +
    2 * PADDING_Y;

  const showSwatches = hasColor && palette.length > 0;
  const errorLines = new Set(diff.errors.map((e) => e.lineIndex));
  const summaryS = getSummary(diff.counts) || noChangeS;

  // handlers

  function handleScroll(e) {
    setScrollTop(e.target.scrollTop);
  }

  // TAB indents instead of moving the focus: single cursor inserts a tab,
  // a multi-line selection indents each line; Shift+TAB outdents.
  function handleKeyDown(e) {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const el = e.target;
    const { selectionStart, selectionEnd, value } = el;

    const lineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
    const isMultiline = value
      .slice(selectionStart, selectionEnd)
      .includes("\n");

    let newValue;
    let newStart;
    let newEnd;

    if (!e.shiftKey && !isMultiline) {
      newValue =
        value.slice(0, selectionStart) + "\t" + value.slice(selectionEnd);
      newStart = newEnd = selectionStart + 1;
    } else {
      // indent / outdent every line touched by the selection
      const blockEnd = value.indexOf("\n", selectionEnd);
      const end = blockEnd === -1 ? value.length : blockEnd;
      const newBlock = value
        .slice(lineStart, end)
        .split("\n")
        .map((line) =>
          e.shiftKey ? line.replace(/^(\t| {2})/, "") : "\t" + line
        )
        .join("\n");
      newValue = value.slice(0, lineStart) + newBlock + value.slice(end);
      newStart = lineStart;
      newEnd = lineStart + newBlock.length;
    }

    setText(newValue);
    requestAnimationFrame(() => el.setSelectionRange(newStart, newEnd));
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
          onKeyDown={handleKeyDown}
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
            tabSize: 4,
            overflow: "auto",
          }}
        />

        {/* colours (or the error mark alone), one row per line of text */}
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
                  px: showSwatches ? 1 : 0.5,
                  minWidth: showSwatches
                    ? palette.length * (SWATCH_SIZE + 2) + 16
                    : 0,
                  ...(errorLines.has(line.lineIndex) && {
                    borderLeft: "3px solid",
                    borderColor: "error.main",
                  }),
                }}
              >
                {showSwatches && line.kind === "OBJECT" && !line.error && (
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
      </Box>

      <Box sx={{ display: "flex", flexDirection: "column" }}>
        <Typography variant="caption" color="text.secondary">
          {helperS}
        </Typography>
        {hasExistingObjects && (
          <Typography variant="caption" color="text.secondary">
            {existingHelperS}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

// Colours of the palette, plus the current colour when it is not one of them
// (existing object).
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
  if (counts.created) parts.push(plural(counts.created, "créé", "créés"));
  if (counts.renamed) parts.push(plural(counts.renamed, "renommé", "renommés"));
  if (counts.moved)
    parts.push(plural(counts.moved, "changé de niveau", "changés de niveau"));
  if (counts.unitChanged)
    parts.push(
      plural(counts.unitChanged, "unité modifiée", "unités modifiées")
    );
  if (counts.titleChanged)
    parts.push(plural(counts.titleChanged, "titre modifié", "titres modifiés"));
  if (counts.recolored)
    parts.push(plural(counts.recolored, "recoloré", "recolorés"));
  if (counts.reordered) parts.push("ordre modifié");
  return parts.join(" · ");
}
