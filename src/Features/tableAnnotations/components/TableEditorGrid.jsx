import { Box, IconButton, InputBase, Tooltip, Typography } from "@mui/material";
import {
  Add,
  ArrowBack,
  ArrowDownward,
  ArrowForward,
  ArrowUpward,
  DeleteOutline,
} from "@mui/icons-material";

import {
  addColumn,
  addRow,
  moveColumn,
  moveRow,
  pasteGrid,
  patchColumn,
  removeColumn,
  removeRow,
  setCellText,
} from "../utils/tableEditOps";
import parseClipboardTable, {
  isMultiCellGrid,
} from "../utils/parseClipboardTable";

// strings

const headerRowS = "En-tête";
const titlePlaceholderS = "Titre";
const moveLeftS = "Déplacer à gauche";
const moveRightS = "Déplacer à droite";
const addColumnS = "Ajouter une colonne à droite";
const removeColumnS = "Supprimer la colonne";
const moveUpS = "Monter";
const moveDownS = "Descendre";
const addRowS = "Ajouter une ligne dessous";
const removeRowS = "Supprimer la ligne";
const addRowEndS = "Ajouter une ligne";

// Editor px per page pt, and the narrowest editable column.
const EDITOR_SCALE = 1.7;
const EDITOR_MIN_COLUMN_WIDTH = 110;
const GUTTER_WIDTH = 116;
const SELECTION_COLOR = "#2196f3";

const iconButtonSx = { p: 0.25 };
const iconSx = { fontSize: 16 };

function ActionButton({ title, onClick, disabled, children }) {
  return (
    <Tooltip title={title} disableInteractive>
      <span>
        <IconButton
          size="small"
          sx={iconButtonSx}
          onClick={onClick}
          disabled={disabled}
          tabIndex={-1}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

// Spreadsheet-like editing grid of a NORMALIZED table: one text field per
// cell (multi-line), row / column actions, multi-cell paste from a
// spreadsheet. The focused cell is the "selected cell" the style panel edits
// (rowId null = a column title).
export default function TableEditorGrid({
  table,
  selectedCell,
  onSelectedCellChange,
  onChange,
}) {
  // helpers

  const { columns, rows, hasHeader } = table;
  const getColumnWidth = (column) =>
    Math.max(EDITOR_MIN_COLUMN_WIDTH, column.width * EDITOR_SCALE);

  const isSelected = (rowId, columnId) =>
    Boolean(selectedCell) &&
    selectedCell.columnId === columnId &&
    (selectedCell.rowId ?? null) === (rowId ?? null);

  const getCellSx = (rowId, columnId) => ({
    border: "1px solid",
    borderColor: isSelected(rowId, columnId) ? SELECTION_COLOR : "divider",
    boxShadow: isSelected(rowId, columnId)
      ? `inset 0 0 0 1px ${SELECTION_COLOR}`
      : "none",
    bgcolor: rowId === null ? "action.hover" : "white",
    p: 0,
    verticalAlign: "top",
  });

  const inputSx = {
    width: 1,
    px: 0.75,
    py: 0.5,
    fontSize: 13,
    lineHeight: 1.3,
    alignItems: "flex-start",
  };

  // handlers

  // rowIndex -1 = the header line.
  function handlePaste(e, rowIndex, columnIndex) {
    const grid = parseClipboardTable(e.clipboardData?.getData("text/plain"));
    if (!isMultiCellGrid(grid)) return;
    e.preventDefault();
    onChange(pasteGrid(table, rowIndex, columnIndex, grid));
  }

  function handleRemoveColumn(columnId) {
    if (selectedCell?.columnId === columnId) onSelectedCellChange(null);
    onChange(removeColumn(table, columnId));
  }

  function handleRemoveRow(rowId) {
    if (selectedCell?.rowId === rowId) onSelectedCellChange(null);
    onChange(removeRow(table, rowId));
  }

  // render

  return (
    <Box sx={{ display: "inline-block", minWidth: "min-content" }}>
      <Box
        component="table"
        sx={{ borderCollapse: "collapse", tableLayout: "fixed" }}
      >
        <colgroup>
          <col style={{ width: GUTTER_WIDTH }} />
          {columns.map((column) => (
            <col key={column.id} style={{ width: getColumnWidth(column) }} />
          ))}
        </colgroup>

        <thead>
          {/* Column actions */}
          <tr>
            <td />
            {columns.map((column, index) => (
              <Box component="td" key={column.id} sx={{ p: 0, pb: 0.25 }}>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ActionButton
                    title={moveLeftS}
                    disabled={index === 0}
                    onClick={() => onChange(moveColumn(table, column.id, -1))}
                  >
                    <ArrowBack sx={iconSx} />
                  </ActionButton>
                  <ActionButton
                    title={moveRightS}
                    disabled={index === columns.length - 1}
                    onClick={() => onChange(moveColumn(table, column.id, 1))}
                  >
                    <ArrowForward sx={iconSx} />
                  </ActionButton>
                  <ActionButton
                    title={addColumnS}
                    onClick={() => onChange(addColumn(table, index + 1))}
                  >
                    <Add sx={iconSx} />
                  </ActionButton>
                  <ActionButton
                    title={removeColumnS}
                    disabled={columns.length <= 1}
                    onClick={() => handleRemoveColumn(column.id)}
                  >
                    <DeleteOutline sx={iconSx} />
                  </ActionButton>
                </Box>
              </Box>
            ))}
          </tr>

          {/* Column titles */}
          {hasHeader && (
            <tr>
              <Box component="td" sx={{ pr: 1, textAlign: "right" }}>
                <Typography variant="caption" color="text.secondary">
                  {headerRowS}
                </Typography>
              </Box>
              {columns.map((column, columnIndex) => (
                <Box
                  component="td"
                  key={column.id}
                  sx={getCellSx(null, column.id)}
                >
                  <InputBase
                    multiline
                    value={column.label}
                    placeholder={titlePlaceholderS}
                    onChange={(e) =>
                      onChange(
                        patchColumn(table, column.id, { label: e.target.value })
                      )
                    }
                    onFocus={() =>
                      onSelectedCellChange({ rowId: null, columnId: column.id })
                    }
                    onPaste={(e) => handlePaste(e, -1, columnIndex)}
                    sx={{ ...inputSx, fontWeight: "bold" }}
                  />
                </Box>
              ))}
            </tr>
          )}
        </thead>

        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={row.id}>
              {/* Row actions */}
              <Box component="td" sx={{ p: 0, pr: 0.5, verticalAlign: "top" }}>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "flex-end",
                  }}
                >
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ mr: 0.5, minWidth: 16, textAlign: "right" }}
                  >
                    {rowIndex + 1}
                  </Typography>
                  <ActionButton
                    title={moveUpS}
                    disabled={rowIndex === 0}
                    onClick={() => onChange(moveRow(table, row.id, -1))}
                  >
                    <ArrowUpward sx={iconSx} />
                  </ActionButton>
                  <ActionButton
                    title={moveDownS}
                    disabled={rowIndex === rows.length - 1}
                    onClick={() => onChange(moveRow(table, row.id, 1))}
                  >
                    <ArrowDownward sx={iconSx} />
                  </ActionButton>
                  <ActionButton
                    title={addRowS}
                    onClick={() => onChange(addRow(table, rowIndex + 1))}
                  >
                    <Add sx={iconSx} />
                  </ActionButton>
                  <ActionButton
                    title={removeRowS}
                    disabled={rows.length <= 1}
                    onClick={() => handleRemoveRow(row.id)}
                  >
                    <DeleteOutline sx={iconSx} />
                  </ActionButton>
                </Box>
              </Box>

              {columns.map((column, columnIndex) => (
                <Box
                  component="td"
                  key={column.id}
                  sx={getCellSx(row.id, column.id)}
                >
                  <InputBase
                    multiline
                    value={row.cells[column.id] ?? ""}
                    onChange={(e) =>
                      onChange(
                        setCellText(table, row.id, column.id, e.target.value)
                      )
                    }
                    onFocus={() =>
                      onSelectedCellChange({
                        rowId: row.id,
                        columnId: column.id,
                      })
                    }
                    onPaste={(e) => handlePaste(e, rowIndex, columnIndex)}
                    sx={{
                      ...inputSx,
                      fontWeight: column.bold ? "bold" : "normal",
                    }}
                  />
                </Box>
              ))}
            </tr>
          ))}
        </tbody>
      </Box>

      <Box sx={{ pl: `${GUTTER_WIDTH}px`, pt: 0.5 }}>
        <IconButton
          size="small"
          onClick={() => onChange(addRow(table))}
          title={addRowEndS}
        >
          <Add fontSize="small" />
        </IconButton>
      </Box>
    </Box>
  );
}
