import { useMemo, useRef, useState } from "react";

import { Box, ButtonBase, Typography } from "@mui/material";

import {
  QUICK_TEXT_OTHER_CODE,
  QUICK_TEXT_SHAPE_CODES,
  getQuickTextCodeForTemplate,
} from "../constants/quickTextShapeCodes";
import { getDrawingToolByKey } from "Features/mapEditor/constants/drawingTools.jsx";

const LINE_HEIGHT = 24;
const PADDING_Y = 8;
const MIN_LINES = 8;
const MAX_LINES = 18;
const SWATCH_SIZE = 16;
const TOOL_BUTTON_SIZE = 20;
// widest tool toggle: 3 tools
const TOOLS_WIDTH = 3 * TOOL_BUTTON_SIZE + 8;

const PLACEHOLDER = ["Ouvrages", "- (L) Mur ép. 20cm", "- (S) Dalle"].join(
  "\n"
);

const CODES_LEGEND = Object.entries(QUICK_TEXT_SHAPE_CODES)
  .map(([code, { label }]) => `${code} = ${label}`)
  .join(" · ");

// « Saisie rapide » tab of the « Nouveau gabarit » dialog: a multi-line text,
// one template per line, and — facing each template line — the colours of the
// palette, one click to pick, then — for the lines and the surfaces — the
// default drawing tool (clic-clic / rectangle / circle, clic-clic / strip /
// strip segment). State and rules: useAnnotationTemplatesQuickText.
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
    lineToolKeys,
    lineTools,
    setLineTool,
    palette,
    templates,
    refToId,
    diff,
  } = quickText;

  // strings

  const helperS =
    "Une ligne par gabarit : - (code) libellé. Une ligne sans code est un groupe, une ligne vide termine le groupe.";
  const existingHelperS =
    "[n] désigne un gabarit existant : libellé, groupe, couleur, outil par défaut et ordre sont modifiables.";
  const noChangeS = "Aucune modification";

  // state

  const [scrollTop, setScrollTop] = useState(0);
  const textareaRef = useRef(null);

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

  // A tool may rewrite the code of its line: the caret stays where it was
  // (the codes swapped have the same length).
  function handleToolChange(lineIndex, toolKey) {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart;
    const end = textarea?.selectionEnd;
    setLineTool(lineIndex, toolKey);
    if (textarea && start != null)
      requestAnimationFrame(() => textarea.setSelectionRange(start, end));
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
          ref={textareaRef}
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
                  minWidth:
                    palette.length * (SWATCH_SIZE + 2) + 16 + TOOLS_WIDTH,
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
                {lineToolKeys[line.lineIndex] && (
                  <ToolToggle
                    toolKeys={lineToolKeys[line.lineIndex]}
                    value={lineTools[line.lineIndex]}
                    onChange={(toolKey) =>
                      handleToolChange(line.lineIndex, toolKey)
                    }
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

// Default drawing tool of the line, at the right end of the row. No button
// is selected when the template has a tool that is none of the offered ones.
function ToolToggle({ toolKeys, value, onChange }) {
  return (
    <Box
      sx={{
        display: "flex",
        flexShrink: 0,
        ml: "auto",
        pl: 1,
      }}
    >
      {toolKeys.map((toolKey) => {
        const tool = getDrawingToolByKey(toolKey);
        if (!tool) return null;
        const { Icon, label } = tool;
        const selected = toolKey === value;
        return (
          <ButtonBase
            key={toolKey}
            onClick={() => onChange(toolKey)}
            title={label}
            // the text keeps the focus (and its caret) on a click
            onMouseDown={(e) => e.preventDefault()}
            tabIndex={-1}
            sx={{
              width: TOOL_BUTTON_SIZE,
              height: TOOL_BUTTON_SIZE,
              borderRadius: 0.5,
              color: selected ? "text.primary" : "text.disabled",
              bgcolor: selected ? "action.selected" : "transparent",
            }}
          >
            <Icon sx={{ fontSize: 16 }} />
          </ButtonBase>
        );
      })}
    </Box>
  );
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
  if (counts.retooled)
    parts.push(plural(counts.retooled, "outil modifié", "outils modifiés"));
  if (counts.groupsCreated)
    parts.push(plural(counts.groupsCreated, "groupe créé", "groupes créés"));
  if (counts.reordered) parts.push("ordre modifié");
  return parts.join(" · ");
}
