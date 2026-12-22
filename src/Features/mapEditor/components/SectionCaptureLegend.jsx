import { useMemo } from "react";

import { useSelector, useDispatch } from "react-redux";

import { setImageModeLegendOverlay } from "../mapEditorSlice";

import {
  Box,
  Typography,
  ToggleButton,
  ToggleButtonGroup,
  IconButton,
} from "@mui/material";
import { FormatSize, Visibility, VisibilityOff } from "@mui/icons-material";

import FieldCheck from "Features/form/components/FieldCheck";
import SectionLegendManualQties from "Features/legend/components/SectionLegendManualQties";

const LABEL_SX = {
  fontWeight: 600,
  color: "text.secondary",
  lineHeight: 1.2,
};

// Capture legend controls (visibility / font size / quantities), driving the
// shared imageModeLegendOverlay state read by ImageModeOverlay. Used by
// PanelCaptureMode ("Export rapide") and by the POV frame properties panel.
export default function SectionCaptureLegend() {
  const dispatch = useDispatch();

  // data

  const overlay = useSelector((s) => s.mapEditor.imageModeLegendOverlay);
  const allQtyRows = useSelector((s) => s.mapEditor.imageModeLegendQtyRows);
  // The mirror also carries the templates hidden in the legend (for the
  // capture legend editor): this section only edits the visible rows.
  const rowHiddenById = overlay?.rowHiddenById;
  const qtyRows = useMemo(
    () =>
      (allQtyRows ?? []).filter(
        (row) => !row.hiddenInLegend && !rowHiddenById?.[row.id]
      ),
    [allQtyRows, rowHiddenById]
  );

  // helpers

  const showQty = overlay?.showQty ?? true;
  const legendVisible = overlay?.visible ?? true;
  const fontSize = overlay?.fontSize || 12;
  const hardCodedQtiesById = overlay?.hardCodedQtiesById ?? {};

  // handlers

  function handleFontSizeChange(_, value) {
    if (!value) return;
    dispatch(
      setImageModeLegendOverlay({ ...overlay, fontSize: Number(value) })
    );
  }

  function handleToggleShowQty(checked) {
    dispatch(
      setImageModeLegendOverlay({ ...overlay, showQty: Boolean(checked) })
    );
  }

  function handleToggleLegendVisible() {
    dispatch(
      setImageModeLegendOverlay({ ...overlay, visible: !legendVisible })
    );
  }

  function handleHardCodedQtyChange(templateId, value) {
    const next = { ...hardCodedQtiesById };
    if (value == null) delete next[templateId];
    else next[templateId] = value;
    dispatch(
      setImageModeLegendOverlay({ ...overlay, hardCodedQtiesById: next })
    );
  }

  // render

  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Typography variant="overline" sx={LABEL_SX}>
          Légende
        </Typography>
        <IconButton
          size="small"
          onClick={handleToggleLegendVisible}
          title={legendVisible ? "Masquer la légende" : "Afficher la légende"}
        >
          {legendVisible ? (
            <Visibility fontSize="small" />
          ) : (
            <VisibilityOff fontSize="small" />
          )}
        </IconButton>
      </Box>

      {legendVisible && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mt: 0.5 }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
            }}
          >
            <Typography variant="caption" color="text.secondary">
              Taille (pt)
            </Typography>
            <ToggleButtonGroup
              value={String(fontSize)}
              exclusive
              onChange={handleFontSizeChange}
              size="small"
            >
              <ToggleButton value="10" title="10 pt">
                <FormatSize sx={{ fontSize: 14 }} />
              </ToggleButton>
              <ToggleButton value="12" title="12 pt">
                <FormatSize sx={{ fontSize: 18 }} />
              </ToggleButton>
              <ToggleButton value="14" title="14 pt">
                <FormatSize sx={{ fontSize: 22 }} />
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>

          <FieldCheck
            value={showQty}
            onChange={handleToggleShowQty}
            label="Afficher les quantités"
            options={{ type: "switch", showAsInline: true }}
          />

          {showQty && (
            <Box sx={{ mt: 1.5 }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 600, display: "block", mb: 0.5 }}
              >
                Quantités manuelles
              </Typography>
              <SectionLegendManualQties
                rows={qtyRows}
                hardCodedQtiesById={hardCodedQtiesById}
                onChange={handleHardCodedQtyChange}
              />
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}
