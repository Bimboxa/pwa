import { useEffect, useState } from "react";

import {
  Box,
  Button,
  Divider,
  MenuItem,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import {
  FormatAlignCenter,
  FormatAlignLeft,
  FormatAlignRight,
  FormatBold,
  FormatItalic,
  VerticalAlignBottom,
  VerticalAlignCenter,
  VerticalAlignTop,
} from "@mui/icons-material";

import ColorDot from "Features/annotations/components/ColorDot";

import { FREE_TEXT_FONT_OPTIONS } from "Features/annotations/constants/freeTextConstants";
import {
  TABLE_MAX_COLUMN_WIDTH,
  TABLE_MIN_COLUMN_WIDTH,
  getTableCellKey,
} from "../constants/tableConstants";
import {
  patchCellStyle,
  patchColumn,
  patchHeader,
  patchStyle,
  setHasHeader,
} from "../utils/tableEditOps";

// strings

const tableS = "Tableau";
const headerS = "En-tête";
const columnS = "Colonne";
const cellS = "Cellule";
const fontS = "Police";
const sizeS = "Taille (pt)";
const textColorS = "Couleur du texte";
const backgroundS = "Fond";
const borderS = "Bordure";
const borderWidthS = "Épaisseur (pt)";
const paddingXS = "Marge horizontale (pt)";
const paddingYS = "Marge verticale (pt)";
const verticalAlignS = "Alignement vertical";
const alignS = "Alignement";
const showHeaderS = "Afficher l'en-tête";
const boldS = "Gras";
const italicS = "Italique";
const widthS = "Largeur (pt)";
const noteS = "Note sous le titre";
const noCellS = "Cliquez dans une cellule pour régler sa colonne et son style.";
const resetCellS = "Réinitialiser le style de la cellule";
const cellHintS = "Le style de la cellule remplace celui de la colonne.";

const rowSx = { display: "flex", alignItems: "center", gap: 1, minHeight: 32 };
const sectionSx = { display: "flex", flexDirection: "column", gap: 0.75 };

function SectionTitle({ children, action }) {
  return (
    <Box sx={rowSx}>
      <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
        {children}
      </Typography>
      {action}
    </Box>
  );
}

function Row({ label, children }) {
  return (
    <Box sx={rowSx}>
      <Typography variant="body2" sx={{ flex: 1 }}>
        {label}
      </Typography>
      {children}
    </Box>
  );
}

// Number input keeping its own text while typing: the value is committed as
// soon as it parses to a number within [min, max].
function NumberInput({ value, onChange, min = 0, max = 1000, step = 1 }) {
  const [text, setText] = useState(String(value ?? ""));

  useEffect(() => {
    setText((prev) => (Number(prev) === value ? prev : String(value ?? "")));
  }, [value]);

  function handleChange(e) {
    const next = e.target.value;
    setText(next);
    const n = Number(next.replace(",", "."));
    if (next.trim() !== "" && Number.isFinite(n) && n >= min && n <= max) {
      onChange(n);
    }
  }

  return (
    <TextField
      size="small"
      value={text}
      onChange={handleChange}
      onBlur={() => setText(String(value ?? ""))}
      slotProps={{
        htmlInput: { inputMode: "decimal", step, style: { textAlign: "right" } },
      }}
      sx={{ width: 76, "& input": { py: 0.5, fontSize: 13 } }}
    />
  );
}

function AlignToggle({ value, onChange }) {
  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={value}
      onChange={(_, next) => next && onChange(next)}
    >
      <ToggleButton value="LEFT" sx={{ p: 0.5 }}>
        <FormatAlignLeft fontSize="small" />
      </ToggleButton>
      <ToggleButton value="CENTER" sx={{ p: 0.5 }}>
        <FormatAlignCenter fontSize="small" />
      </ToggleButton>
      <ToggleButton value="RIGHT" sx={{ p: 0.5 }}>
        <FormatAlignRight fontSize="small" />
      </ToggleButton>
    </ToggleButtonGroup>
  );
}

// Style side panel of the table editor: table-wide style, header style, then
// the column and the cell of the selected cell.
export default function TableEditorStylePanel({ table, selectedCell, onChange }) {
  // helpers

  const { style, header, hasHeader } = table;
  const column = table.columns.find((c) => c.id === selectedCell?.columnId);
  const row = table.rows.find((r) => r.id === selectedCell?.rowId);
  const cellStyle =
    column && row
      ? (table.cellStyles[getTableCellKey(row.id, column.id)] ?? {})
      : null;
  const hasCellStyle = Boolean(cellStyle && Object.keys(cellStyle).length > 0);

  // handlers

  const handleStyle = (patch) => onChange(patchStyle(table, patch));
  const handleHeader = (patch) => onChange(patchHeader(table, patch));
  const handleColumn = (patch) =>
    onChange(patchColumn(table, column.id, patch));
  const handleCell = (patch) =>
    onChange(patchCellStyle(table, row.id, column.id, patch));

  function handleResetCell() {
    onChange(
      patchCellStyle(table, row.id, column.id, {
        bold: null,
        italic: null,
        align: null,
        textColor: null,
        fillColor: null,
      })
    );
  }

  // render

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      {/* Table */}
      <Box sx={sectionSx}>
        <SectionTitle>{tableS}</SectionTitle>
        <Row label={fontS}>
          <TextField
            select
            size="small"
            value={style.fontFamily}
            onChange={(e) => handleStyle({ fontFamily: e.target.value })}
            sx={{ width: 150, "& .MuiSelect-select": { py: 0.5, fontSize: 13 } }}
          >
            {FREE_TEXT_FONT_OPTIONS.map((option) => (
              <MenuItem key={option.key} value={option.key}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
        </Row>
        <Row label={sizeS}>
          <NumberInput
            value={style.fontSize}
            min={1}
            max={200}
            onChange={(fontSize) => handleStyle({ fontSize })}
          />
        </Row>
        <Row label={textColorS}>
          <ColorDot
            value={style.textColor}
            onChange={(textColor) => handleStyle({ textColor })}
            title={textColorS}
          />
        </Row>
        <Row label={backgroundS}>
          <ColorDot
            value={style.fillColor}
            onChange={(fillColor) => handleStyle({ fillColor })}
            title={backgroundS}
            disabled={!style.hasBackground}
          />
          <Switch
            size="small"
            checked={Boolean(style.hasBackground)}
            onChange={(e) => handleStyle({ hasBackground: e.target.checked })}
          />
        </Row>
        <Row label={borderS}>
          <ColorDot
            value={style.borderColor}
            onChange={(borderColor) => handleStyle({ borderColor })}
            title={borderS}
          />
        </Row>
        <Row label={borderWidthS}>
          <NumberInput
            value={style.borderWidth}
            min={0}
            max={20}
            step={0.25}
            onChange={(borderWidth) => handleStyle({ borderWidth })}
          />
        </Row>
        <Row label={paddingXS}>
          <NumberInput
            value={style.paddingX}
            min={0}
            max={100}
            onChange={(paddingX) => handleStyle({ paddingX })}
          />
        </Row>
        <Row label={paddingYS}>
          <NumberInput
            value={style.paddingY}
            min={0}
            max={100}
            onChange={(paddingY) => handleStyle({ paddingY })}
          />
        </Row>
        <Row label={verticalAlignS}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={style.verticalAlign}
            onChange={(_, next) => next && handleStyle({ verticalAlign: next })}
          >
            <ToggleButton value="TOP" sx={{ p: 0.5 }}>
              <VerticalAlignTop fontSize="small" />
            </ToggleButton>
            <ToggleButton value="MIDDLE" sx={{ p: 0.5 }}>
              <VerticalAlignCenter fontSize="small" />
            </ToggleButton>
            <ToggleButton value="BOTTOM" sx={{ p: 0.5 }}>
              <VerticalAlignBottom fontSize="small" />
            </ToggleButton>
          </ToggleButtonGroup>
        </Row>
      </Box>

      <Divider />

      {/* Header */}
      <Box sx={sectionSx}>
        <SectionTitle
          action={
            <Switch
              size="small"
              checked={hasHeader}
              onChange={(e) => onChange(setHasHeader(table, e.target.checked))}
              title={showHeaderS}
            />
          }
        >
          {headerS}
        </SectionTitle>
        {hasHeader && (
          <>
            <Row label={sizeS}>
              <NumberInput
                value={header.fontSize}
                min={1}
                max={200}
                onChange={(fontSize) => handleHeader({ fontSize })}
              />
            </Row>
            <Row label={alignS}>
              <ToggleButton
                size="small"
                value="bold"
                selected={Boolean(header.bold)}
                onChange={() => handleHeader({ bold: !header.bold })}
                sx={{ p: 0.5 }}
                title={boldS}
              >
                <FormatBold fontSize="small" />
              </ToggleButton>
              <AlignToggle
                value={header.align}
                onChange={(align) => handleHeader({ align })}
              />
            </Row>
            <Row label={textColorS}>
              <ColorDot
                value={header.textColor}
                onChange={(textColor) => handleHeader({ textColor })}
                title={textColorS}
              />
            </Row>
            <Row label={backgroundS}>
              <ColorDot
                value={header.fillColor}
                onChange={(fillColor) => handleHeader({ fillColor })}
                title={backgroundS}
                disabled={!header.hasBackground}
              />
              <Switch
                size="small"
                checked={Boolean(header.hasBackground)}
                onChange={(e) =>
                  handleHeader({ hasBackground: e.target.checked })
                }
              />
            </Row>
          </>
        )}
      </Box>

      <Divider />

      {!column && (
        <Typography variant="caption" color="text.secondary">
          {noCellS}
        </Typography>
      )}

      {/* Column of the selected cell */}
      {column && (
        <Box sx={sectionSx}>
          <SectionTitle>
            {`${columnS} ${table.columns.indexOf(column) + 1}`}
          </SectionTitle>
          <Row label={widthS}>
            <NumberInput
              value={column.width}
              min={TABLE_MIN_COLUMN_WIDTH}
              max={TABLE_MAX_COLUMN_WIDTH}
              onChange={(width) => handleColumn({ width })}
            />
          </Row>
          <Row label={alignS}>
            <ToggleButton
              size="small"
              value="bold"
              selected={Boolean(column.bold)}
              onChange={() => handleColumn({ bold: !column.bold })}
              sx={{ p: 0.5 }}
              title={boldS}
            >
              <FormatBold fontSize="small" />
            </ToggleButton>
            <AlignToggle
              value={column.align}
              onChange={(align) => handleColumn({ align })}
            />
          </Row>
          {hasHeader && (
            <TextField
              size="small"
              multiline
              label={noteS}
              value={column.note}
              onChange={(e) => handleColumn({ note: e.target.value })}
              sx={{ mt: 0.5, "& textarea": { fontSize: 13 } }}
            />
          )}
        </Box>
      )}

      {/* Selected cell */}
      {cellStyle && (
        <>
          <Divider />
          <Box sx={sectionSx}>
            <SectionTitle>{cellS}</SectionTitle>
            <Typography variant="caption" color="text.secondary">
              {cellHintS}
            </Typography>
            <Row label={alignS}>
              <ToggleButton
                size="small"
                value="bold"
                selected={Boolean(cellStyle.bold ?? column.bold)}
                onChange={() =>
                  handleCell({ bold: !(cellStyle.bold ?? column.bold) })
                }
                sx={{ p: 0.5 }}
                title={boldS}
              >
                <FormatBold fontSize="small" />
              </ToggleButton>
              <ToggleButton
                size="small"
                value="italic"
                selected={Boolean(cellStyle.italic)}
                onChange={() =>
                  handleCell({ italic: cellStyle.italic ? null : true })
                }
                sx={{ p: 0.5 }}
                title={italicS}
              >
                <FormatItalic fontSize="small" />
              </ToggleButton>
              <AlignToggle
                value={cellStyle.align ?? column.align}
                onChange={(align) => handleCell({ align })}
              />
            </Row>
            <Row label={textColorS}>
              <ColorDot
                value={cellStyle.textColor ?? style.textColor}
                onChange={(textColor) => handleCell({ textColor })}
                title={textColorS}
              />
            </Row>
            <Row label={backgroundS}>
              <ColorDot
                value={cellStyle.fillColor ?? style.fillColor}
                onChange={(fillColor) => handleCell({ fillColor })}
                title={backgroundS}
              />
            </Row>
            <Button
              size="small"
              onClick={handleResetCell}
              disabled={!hasCellStyle}
              sx={{ alignSelf: "flex-start" }}
            >
              {resetCellS}
            </Button>
          </Box>
        </>
      )}
    </Box>
  );
}
