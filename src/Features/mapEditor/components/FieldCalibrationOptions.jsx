import { useDispatch, useSelector } from "react-redux";

import {
  setCalibrationKeepScale,
  setCalibrationAnchor,
} from "Features/baseMapEditor/baseMapEditorSlice";

import {
  Box,
  Checkbox,
  FormControlLabel,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";

const ANCHOR_OPTIONS = [
  {
    key: "AUTO",
    label: "Auto",
    tooltip: "Pastille la plus à gauche de l'image à recaler",
  },
  { key: "RED", label: "Rouge", tooltip: "Pastille rouge" },
  { key: "GREEN", label: "Verte", tooltip: "Pastille verte" },
];

// Options of a version calibration: keep the scale of both images (the red /
// green targets then only give an anchor point and a rotation) and which
// target is the anchor.
export default function FieldCalibrationOptions({ dense = false }) {
  const dispatch = useDispatch();

  // strings

  const keepScaleS = "Conserver l'échelle";
  const keepScaleTooltipS =
    "Les deux images gardent leur échelle : les pastilles ne servent qu'à fixer un point d'ancrage et une rotation.";
  const anchorS = "Ancrage";

  // data

  const keepScale = useSelector((s) => s.baseMapEditor.calibrationKeepScale);
  const anchor = useSelector((s) => s.baseMapEditor.calibrationAnchor);

  // handlers

  function handleKeepScaleChange(e) {
    dispatch(setCalibrationKeepScale(e.target.checked));
  }

  function handleAnchorChange(e, value) {
    if (value) dispatch(setCalibrationAnchor(value));
  }

  // render

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        flexWrap: dense ? "nowrap" : "wrap",
        gap: 1,
      }}
    >
      <Tooltip title={keepScaleTooltipS}>
        <FormControlLabel
          sx={{ mr: 0, whiteSpace: "nowrap" }}
          control={
            <Checkbox
              size="small"
              checked={keepScale}
              onChange={handleKeepScaleChange}
            />
          }
          label={<Typography variant="body2">{keepScaleS}</Typography>}
        />
      </Tooltip>
      {keepScale && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <Typography variant="caption" color="text.secondary">
            {anchorS}
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={anchor}
            onChange={handleAnchorChange}
          >
            {ANCHOR_OPTIONS.map((option) => (
              <ToggleButton
                key={option.key}
                value={option.key}
                title={option.tooltip}
                sx={{ py: 0, px: 1, textTransform: "none" }}
              >
                {option.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
      )}
    </Box>
  );
}
