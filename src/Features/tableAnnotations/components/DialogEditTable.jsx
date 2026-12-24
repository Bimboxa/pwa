import { useEffect, useMemo, useState } from "react";

import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Menu,
  MenuItem,
  Typography,
} from "@mui/material";
import { ArrowDropDown } from "@mui/icons-material";

import TableContent from "./TableContent";
import TableEditorGrid from "./TableEditorGrid";
import TableEditorStylePanel from "./TableEditorStylePanel";

import TABLE_PRESETS from "../constants/tablePresets";
import normalizeTable from "../utils/normalizeTable";

// strings

const defaultTitleS = "Tableau";
const presetsS = "Préréglages";
const previewS = "Aperçu";
const pasteHintS =
  "Astuce : copiez des cellules depuis un tableur et collez-les dans une cellule pour remplir le tableau, avec leur style (gras, italique, alignement, couleurs).";
const cancelS = "Annuler";
const saveS = "Enregistrer";

// Screen px per page pt of the preview.
const PREVIEW_ZOOM = 1.6;

// Table editor: editing grid + live preview on the left, style panel on the
// right. Works on a local draft; `onSave(table)` receives the normalized
// table when the user confirms. Generic — used for a TABLE annotation and
// for the table of an annotation template.
export default function DialogEditTable({
  open,
  table: initialTable,
  title = defaultTitleS,
  onClose,
  onSave,
}) {
  // state

  const [draft, setDraft] = useState(() => normalizeTable(initialTable));
  const [selectedCell, setSelectedCell] = useState(null);
  const [presetsAnchorEl, setPresetsAnchorEl] = useState(null);

  // A new opening starts from the table handed in.
  useEffect(() => {
    if (!open) return;
    setDraft(normalizeTable(initialTable));
    setSelectedCell(null);
  }, [open]);

  // helpers

  const previewTable = useMemo(() => normalizeTable(draft), [draft]);

  // handlers

  function handlePreset(preset) {
    setPresetsAnchorEl(null);
    setSelectedCell(null);
    setDraft(preset.create());
  }

  function handleSave() {
    onSave?.(normalizeTable(draft));
  }

  // The app hotkeys must not see what is typed in the editor.
  function handleKeyDown(e) {
    e.stopPropagation();
  }

  // render

  return (
    <Dialog
      open={Boolean(open)}
      onClose={onClose}
      maxWidth="xl"
      fullWidth
      onKeyDown={handleKeyDown}
      slotProps={{ paper: { sx: { height: "90vh" } } }}
    >
      <DialogTitle
        sx={{ display: "flex", alignItems: "center", gap: 1, py: 1.5 }}
      >
        <Box sx={{ flex: 1 }}>{title}</Box>
        <Button
          size="small"
          endIcon={<ArrowDropDown />}
          onClick={(e) => setPresetsAnchorEl(e.currentTarget)}
        >
          {presetsS}
        </Button>
        <Menu
          anchorEl={presetsAnchorEl}
          open={Boolean(presetsAnchorEl)}
          onClose={() => setPresetsAnchorEl(null)}
        >
          {TABLE_PRESETS.map((preset) => (
            <MenuItem key={preset.key} onClick={() => handlePreset(preset)}>
              {preset.label}
            </MenuItem>
          ))}
        </Menu>
      </DialogTitle>

      <DialogContent
        dividers
        sx={{ display: "flex", p: 0, overflow: "hidden", bgcolor: "#f5f5f5" }}
      >
        {/* Grid + preview */}
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <Box sx={{ flex: 1, minHeight: 0, overflow: "auto", p: 2 }}>
            <TableEditorGrid
              table={draft}
              selectedCell={selectedCell}
              onSelectedCellChange={setSelectedCell}
              onChange={setDraft}
            />
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", mt: 1 }}
            >
              {pasteHintS}
            </Typography>
          </Box>

          <Box
            sx={{
              height: "38%",
              minHeight: 120,
              borderTop: "1px solid",
              borderColor: "divider",
              bgcolor: "white",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ px: 2, pt: 1 }}
            >
              {previewS}
            </Typography>
            <Box sx={{ flex: 1, minHeight: 0, overflow: "auto", p: 2 }}>
              <Box sx={{ zoom: PREVIEW_ZOOM, width: "max-content" }}>
                <TableContent
                  table={previewTable}
                  selectedCell={selectedCell}
                  onCellClick={setSelectedCell}
                />
              </Box>
            </Box>
          </Box>
        </Box>

        {/* Style */}
        <Box
          sx={{
            width: 320,
            flexShrink: 0,
            overflow: "auto",
            p: 2,
            bgcolor: "white",
            borderLeft: "1px solid",
            borderColor: "divider",
          }}
        >
          <TableEditorStylePanel
            table={draft}
            selectedCell={selectedCell}
            onChange={setDraft}
          />
        </Box>
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>{cancelS}</Button>
        <Button variant="contained" onClick={handleSave}>
          {saveS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
