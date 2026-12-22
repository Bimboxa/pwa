import { lazy, Suspense, useEffect, useState } from "react";

import {
  Box,
  Checkbox,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import BugReportOutlinedIcon from "@mui/icons-material/BugReportOutlined";
import TuneOutlinedIcon from "@mui/icons-material/TuneOutlined";

const DialogEditBaseMapPdfVectors = lazy(
  () => import("Features/pdfVectors/components/DialogEditBaseMapPdfVectors")
);

// Menu of the vectors of ONE base map, opened by the small arrow next to its
// vectors button (base maps list / edit toolbar: ChipsBaseMapControls; top
// bar selector: BaseMapSelectorInMapEditorV2):
// - the layers of the source file, shown / hidden one by one;
// - « Modifier les vecteurs… » (base maps made of a PDF page): reopens the
//   filters choosing which vectors of the page the base map keeps
//   (DialogEditBaseMapPdfVectors);
// - a small debug button copying the vectors to the clipboard, as text to
//   paste in an AI tool.
// `vectorButton`: descriptor of useBaseMapComponentToggles.getVectorButton
// — { layers, onToggleLayer, onSetAllLayers, edit?: { baseMapId },
// onCopyDebug? }.
export default function MenuBaseMapVectorLayers({
  anchorEl,
  onClose,
  vectorButton,
}) {
  // strings

  const vectorLayersS = "Calques du fichier importé";
  const allLayersS = "Tout afficher";
  const noLayersS = "Tout masquer";
  const editS = "Modifier les vecteurs…";
  const copyDebugS =
    "Debug : copier les vecteurs (calques cochés) dans le presse-papier";
  const copiedS = (count) =>
    `${count.toLocaleString("fr-FR")} vecteurs copiés dans le presse-papier`;
  const copyFailedS = "Copie impossible";

  // state

  const [editOpen, setEditOpen] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(null);

  // helpers

  const layers = vectorButton?.layers ?? [];
  const edit = vectorButton?.edit ?? null;

  // effects

  useEffect(() => {
    if (!copyFeedback) return undefined;
    const timeoutId = setTimeout(() => setCopyFeedback(null), 2500);
    return () => clearTimeout(timeoutId);
  }, [copyFeedback]);

  // handlers

  function handleEdit() {
    onClose();
    setEditOpen(true);
  }

  async function handleCopyDebug() {
    try {
      const count = await vectorButton.onCopyDebug();
      setCopyFeedback(copiedS(count));
    } catch (error) {
      console.warn("[vectorImport] debug copy failed", error);
      setCopyFeedback(copyFailedS);
    }
  }

  // render

  return (
    <>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={onClose}
        onClick={(e) => e.stopPropagation()}
        slotProps={{ paper: { sx: { maxHeight: 420, minWidth: 220 } } }}
      >
        {layers.length > 0 && (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ px: 2, display: "block" }}
          >
            {vectorLayersS}
          </Typography>
        )}
        {layers.length > 0 && (
          <Box sx={{ display: "flex", gap: 1, px: 2, py: 0.5 }}>
            {[
              { label: allLayersS, on: true },
              { label: noLayersS, on: false },
            ].map((action) => (
              <Typography
                key={action.label}
                variant="caption"
                role="button"
                onClick={() => vectorButton.onSetAllLayers?.(action.on)}
                sx={{
                  color: "secondary.main",
                  cursor: "pointer",
                  "&:hover": { textDecoration: "underline" },
                }}
              >
                {action.label}
              </Typography>
            ))}
          </Box>
        )}
        {layers.length > 0 && <Divider />}
        {layers.map((layer) => (
          <MenuItem
            key={layer.name}
            dense
            onClick={() => vectorButton.onToggleLayer?.(layer.name)}
            sx={{ py: 0 }}
          >
            <Checkbox
              size="small"
              checked={layer.on}
              disableRipple
              sx={{ p: 0.5, mr: 0.5 }}
            />
            <ListItemText
              primary={layer.name}
              slotProps={{ primary: { variant: "body2" } }}
            />
            {layer.count != null && (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ ml: 2, fontFamily: "monospace" }}
              >
                {layer.count}
              </Typography>
            )}
          </MenuItem>
        ))}
        {edit && layers.length > 0 && <Divider />}
        {edit && (
          <MenuItem dense onClick={handleEdit}>
            <ListItemIcon sx={{ minWidth: 32 }}>
              <TuneOutlinedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary={editS}
              slotProps={{ primary: { variant: "body2" } }}
            />
          </MenuItem>
        )}
        {/* Debug, bottom of the menu: discreet light grey button */}
        {vectorButton?.onCopyDebug && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 1,
              px: 1,
              pt: 0.5,
            }}
          >
            {copyFeedback && (
              <Typography variant="caption" color="text.disabled">
                {copyFeedback}
              </Typography>
            )}
            <Tooltip title={copyDebugS} disableInteractive>
              <IconButton
                size="small"
                aria-label={copyDebugS}
                onClick={handleCopyDebug}
                sx={{ color: "grey.400" }}
              >
                <BugReportOutlinedIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          </Box>
        )}
      </Menu>
      {editOpen && edit && (
        <Suspense fallback={null}>
          <DialogEditBaseMapPdfVectors
            open
            baseMapId={edit.baseMapId}
            onClose={() => setEditOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
