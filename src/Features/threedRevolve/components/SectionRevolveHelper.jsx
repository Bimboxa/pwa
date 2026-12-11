import { useSyncExternalStore } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  REVOLVE_ANGLE_MODES,
  REVOLVE_AXIS_MODES,
  getRevolveAngleDeg,
  selectRevolve,
  setRevolveAngleMode,
  setRevolveAxisMode,
  setRevolveCustomAngleText,
} from "../revolveSlice";

import {
  Box,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import SectionTransformToolHelper from "Features/annotationTransform/components/SectionTransformToolHelper";
import KeyChip from "Features/annotations/components/KeyChip";
import FieldNumberCompact from "Features/threedMesh/components/FieldNumberCompact";

import {
  getRevolveSession,
  subscribeRevolveSession,
} from "../services/revolveSessionStore";

const SHORTCUTS = [
  { key: "X Y Z", label: "Direction de l'axe" },
  { key: "A", label: "Autre direction (2e clic)" },
  { key: "R", label: "Angle : 90° / 180° / 360° / autre" },
  { key: "Clic", label: "Valider" },
  { key: "Espace", label: "Valider" },
  { key: "Esc", label: "Étape précédente / Quitter" },
];

const AXIS_LABELS = { X: "X", Y: "Y", Z: "Z", OTHER: "Autre" };
const AXIS_TITLES = {
  X: "Axe parallèle à X",
  Y: "Axe parallèle à Y",
  Z: "Axe parallèle à Z (vertical)",
  OTHER: "Direction donnée par un 2e clic",
};
const ANGLE_LABELS = { 90: "90°", 180: "180°", 360: "360°", OTHER: "Autre" };

const ROW_SX = {
  display: "flex",
  alignItems: "center",
  gap: 1,
  minHeight: 36,
};
const TOGGLE_SX = { textTransform: "none", px: 1, py: 0.25 };

// ---------------------------------------------------------------------------
// SectionRevolveHelper — drawing-helper body of the « Révolution » command
// (3D editor, see revolveSlice): the step to do, the axis direction (X / Y /
// Z keys, A = « Autre »), the sweep angle (R cycles it; « Autre » = typed
// value) and the shortcuts. The keys are handled by RevolveOverlayThreed; the
// 3D candidate follows every change.
// ---------------------------------------------------------------------------

export default function SectionRevolveHelper() {
  const dispatch = useDispatch();

  // strings

  const pivotHintS = "Cliquez un point de l'axe de révolution";
  const dirHintS = "Cliquez un 2e point pour donner la direction de l'axe";
  const angleHintS = "Saisissez l'angle de rotation";
  const validateHintS =
    "Cliquez ou appuyez sur Espace / Entrée pour créer la surface";
  const axisS = "Axe";
  const angleS = "Angle";
  const customAngleS = "Angle de rotation";

  // data

  const revolve = useSelector(selectRevolve);
  const { axisMode, angleMode, customAngleText } = revolve;
  const { pivot, dirPoint } = useSyncExternalStore(
    subscribeRevolveSession,
    getRevolveSession
  );

  // helpers

  const hint = !pivot
    ? pivotHintS
    : axisMode === "OTHER" && !dirPoint
      ? dirHintS
      : !getRevolveAngleDeg(revolve)
        ? angleHintS
        : validateHintS;

  // handlers

  // The 3D key handler ignores a focused control's keys: a toggle gives the
  // keyboard back to the 3D view (Space then validates there).
  function handleAxisChange(e, value) {
    if (!value) return;
    dispatch(setRevolveAxisMode(value));
    e.currentTarget?.blur?.();
  }

  function handleAngleChange(e, value) {
    if (!value) return;
    dispatch(setRevolveAngleMode(value));
    e.currentTarget?.blur?.();
  }

  function handleCustomAngleText(text) {
    dispatch(setRevolveCustomAngleText(text));
  }

  // Enter in the field gives the keyboard back to the 3D view.
  function handleKeyDownCapture(e) {
    if (e.target?.tagName !== "INPUT") return;
    if (e.key === "Enter") {
      e.preventDefault();
      e.target.blur();
    }
  }

  // render

  return (
    <SectionTransformToolHelper hint={hint} shortcuts={SHORTCUTS}>
      <Paper
        variant="outlined"
        onKeyDownCapture={handleKeyDownCapture}
        sx={{
          px: 1,
          py: 0.75,
          borderRadius: 1,
          bgcolor: "background.paper",
          display: "flex",
          flexDirection: "column",
          gap: 0.5,
          minWidth: 320,
        }}
      >
        <Box sx={ROW_SX}>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
            {axisS}
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={axisMode}
            onChange={handleAxisChange}
          >
            {REVOLVE_AXIS_MODES.map((mode) => (
              <ToggleButton
                key={mode}
                value={mode}
                title={AXIS_TITLES[mode]}
                aria-label={AXIS_TITLES[mode]}
                sx={TOGGLE_SX}
              >
                {AXIS_LABELS[mode]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
        <Box sx={ROW_SX}>
          <KeyChip>R</KeyChip>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
            {angleS}
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={angleMode}
            onChange={handleAngleChange}
          >
            {REVOLVE_ANGLE_MODES.map((mode) => (
              <ToggleButton key={mode} value={mode} sx={TOGGLE_SX}>
                {ANGLE_LABELS[mode]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
        {angleMode === "OTHER" && (
          <Box sx={ROW_SX}>
            <FieldNumberCompact
              label={customAngleS}
              value={customAngleText}
              onChangeText={handleCustomAngleText}
              unit="°"
            />
          </Box>
        )}
      </Paper>
    </SectionTransformToolHelper>
  );
}
