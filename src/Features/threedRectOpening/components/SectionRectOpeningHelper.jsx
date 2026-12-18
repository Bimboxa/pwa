import { useDispatch, useSelector } from "react-redux";

import {
  RECT_OPENING_ANCHORS,
  cancelRectOpeningEdit,
  commitRectOpeningEdit,
  selectRectOpening,
  setRectOpeningEditText,
  setRectOpeningParams,
  startRectOpeningEdit,
} from "../rectOpeningSlice";

import {
  Box,
  InputBase,
  Paper,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import SectionTransformToolHelper from "Features/annotationTransform/components/SectionTransformToolHelper";
import KeyChip from "Features/annotations/components/KeyChip";
import BadgeSpaceCommit from "Features/smartDetect/components/BadgeSpaceCommit";
import RowNormalAxisToggle from "Features/threedDrawing/components/RowNormalAxisToggle";

import IconRectOpeningAnchor from "./IconRectOpeningAnchor";

const SHORTCUTS = [
  { key: "Clic", label: "Creuser l'ouverture" },
  { key: "Entrée", label: "Valider la valeur saisie" },
  { key: "Esc", label: "Quitter" },
];

const DIMENSIONS = [
  { field: "width", keyCap: "L", label: "Largeur" },
  { field: "height", keyCap: "H", label: "Hauteur" },
  { field: "depth", keyCap: "P", label: "Profondeur" },
];

const ANCHOR_LABELS = {
  CENTER: "Centre",
  BOTTOM_LEFT: "Bas gauche",
  BOTTOM_RIGHT: "Bas droit",
  TOP_RIGHT: "Haut droit",
  TOP_LEFT: "Haut gauche",
};

const NORMAL_AXIS_TITLES = {
  AUTO: "Dans le plan de la face sous la souris",
  X: "Ouverture verticale, percée selon l'axe X",
  Y: "Ouverture verticale, percée selon l'axe Y",
  Z: "Ouverture à plat, percée selon l'axe Z",
};

const ROW_SX = {
  display: "flex",
  alignItems: "center",
  gap: 1,
  minHeight: 36,
};

const formatLength = (value) =>
  String(Math.round(value * 1000) / 1000).replace(".", ",");

// ---------------------------------------------------------------------------
// SectionRectOpeningHelper — drawing-helper body of « Ouverture
// rectangulaire » (3D editor, see rectOpeningSlice): the dimensions (L / H /
// P then a value, typed in the 3D view or here), the quarter turn (R), the
// plane of the opening (N), the anchor held by the cursor (A — a rectangle
// with a red dot) and the « Espace » badge. The keys are handled by
// RectOpeningOverlayThreed; the 3D preview follows every change.
// ---------------------------------------------------------------------------

export default function SectionRectOpeningHelper() {
  const dispatch = useDispatch();

  // strings

  const hintS =
    "Placez l'ouverture sur une face, puis cliquez ou appuyez sur Espace pour creuser";
  const unitS = "m";
  const rotatedS = "Tourner de 90°";
  const anchorS = "Point d'accroche";
  const commitS = "Creuser l'ouverture";

  // data

  const state = useSelector(selectRectOpening);
  const { rotated, anchor, normalAxis, editing } = state;

  // handlers

  // The 3D key handler ignores a focused control's keys: a control gives the
  // keyboard back to the 3D view once used (Space then carves there).
  function handleFieldKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      dispatch(cancelRectOpeningEdit());
      e.currentTarget.blur();
    }
  }

  function handleFieldBlur(field) {
    return () => {
      if (editing?.field === field) dispatch(commitRectOpeningEdit());
    };
  }

  function handleRotatedChange(e) {
    dispatch(setRectOpeningParams({ rotated: e.target.checked }));
    e.currentTarget?.blur?.();
  }

  function handleAnchorChange(e, value) {
    if (value === null || value === undefined) return;
    dispatch(setRectOpeningParams({ anchor: value }));
    e.currentTarget?.blur?.();
  }

  // render

  return (
    <SectionTransformToolHelper hint={hintS} shortcuts={SHORTCUTS}>
      <Paper
        variant="outlined"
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
        {DIMENSIONS.map(({ field, keyCap, label }) => {
          const isEditing = editing?.field === field;
          return (
            <Box key={field} sx={ROW_SX}>
              <KeyChip filled={isEditing} color="#00aa00">
                {keyCap}
              </KeyChip>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ flex: 1 }}
              >
                {label}
              </Typography>
              <InputBase
                value={isEditing ? editing.text : formatLength(state[field])}
                placeholder={formatLength(state[field])}
                onFocus={() => dispatch(startRectOpeningEdit(field))}
                onChange={(e) =>
                  dispatch(setRectOpeningEditText(e.target.value))
                }
                onBlur={handleFieldBlur(field)}
                onKeyDown={handleFieldKeyDown}
                inputProps={{
                  "aria-label": label,
                  inputMode: "decimal",
                  style: { textAlign: "right" },
                }}
                sx={{
                  width: 88,
                  px: 0.75,
                  fontSize: "0.875rem",
                  borderRadius: 1,
                  border: "1px solid",
                  borderColor: isEditing ? "#00aa00" : "divider",
                  boxShadow: isEditing ? "0 0 0 1px #00aa00" : "none",
                }}
              />
              <Typography variant="body2" color="text.secondary">
                {unitS}
              </Typography>
            </Box>
          );
        })}
        <Box sx={ROW_SX}>
          <KeyChip>R</KeyChip>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
            {rotatedS}
          </Typography>
          <Switch
            size="small"
            checked={Boolean(rotated)}
            onChange={handleRotatedChange}
            inputProps={{ "aria-label": rotatedS }}
          />
        </Box>
        <RowNormalAxisToggle
          value={normalAxis}
          onChange={(axis) =>
            dispatch(setRectOpeningParams({ normalAxis: axis }))
          }
          titles={NORMAL_AXIS_TITLES}
        />
        <Box sx={ROW_SX}>
          <KeyChip>A</KeyChip>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
            {anchorS}
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={anchor}
            onChange={handleAnchorChange}
          >
            {RECT_OPENING_ANCHORS.map((key) => (
              <ToggleButton
                key={key}
                value={key}
                title={ANCHOR_LABELS[key]}
                aria-label={ANCHOR_LABELS[key]}
                sx={{ px: 0.5, py: 0.25 }}
              >
                <IconRectOpeningAnchor anchor={key} />
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
        <Box sx={ROW_SX}>
          <Typography variant="body2" sx={{ flex: 1 }}>
            {commitS}
          </Typography>
          <BadgeSpaceCommit active={!editing} />
        </Box>
      </Paper>
    </SectionTransformToolHelper>
  );
}
