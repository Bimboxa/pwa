import { useDispatch, useSelector } from "react-redux";

import { setShowPrintZone } from "Features/baseMaps/baseMapsSlice";

import { ToggleButton, Tooltip } from "@mui/material";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

// « Vue impression » toggle of the 2D editor bottom bar. On: the print zone
// sheet of the main base map is displayed and the px / pt sizes (stroke
// widths, texts) are fixed in the sheet frame (1 px = 1 pt of the page). Off:
// they are fixed on screen whatever the zoom. Same flag as the eye button of
// the base map « Zone d'impression » card.
export default function ToggleButtonPrintView() {
  // strings

  const labelS = "Taille impression";
  const tooltipS =
    "Taille impression : affiche la zone d'impression, les tailles en px / pt suivent la feuille. Désactivée : tailles fixes à l'écran.";

  // data

  const baseMap = useMainBaseMap();
  const enabled = useSelector((s) => s.baseMaps.showPrintZone);

  // helpers

  const hasPrintZone = Boolean(baseMap?.getPrintZone?.()) && !baseMap?.isPhoto;

  // handlers

  const dispatch = useDispatch();

  function handleChange() {
    dispatch(setShowPrintZone(!enabled));
  }

  // render

  if (!hasPrintZone) return null;

  return (
    <Tooltip title={tooltipS} placement="top">
      <ToggleButton
        value="printView"
        size="small"
        selected={enabled}
        onChange={handleChange}
        sx={{
          py: 0.25,
          px: 1,
          textTransform: "none",
          whiteSpace: "nowrap",
          typography: "caption",
        }}
      >
        {labelS}
      </ToggleButton>
    </Tooltip>
  );
}
