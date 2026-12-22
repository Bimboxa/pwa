import { useEffect, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { toggleAnnotationTemplateHidden } from "Features/scopeVisibility/scopeVisibilitySlice";

import { selectHiddenAnnotationTemplateIdSet } from "Features/scopeVisibility/selectors/scopeVisibilitySelectors";
import { selectSelectedItems } from "Features/selection/selectionSlice";

import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputBase,
  List,
  ListItem,
  Tooltip,
  Typography,
} from "@mui/material";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import MyLocation from "@mui/icons-material/MyLocation";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";

import useSelectAnnotationFromPanel from "Features/panelDrawing/hooks/useSelectAnnotationFromPanel";

import ButtonFitWallsToLevelPlanes from "./ButtonFitWallsToLevelPlanes";
import FieldLevelPlaneHeight from "./FieldLevelPlaneHeight";
import FieldLevelPlaneKind from "./FieldLevelPlaneKind";
import useLevelPlaneActions from "../hooks/useLevelPlaneActions";
import useLevelPlanes from "../hooks/useLevelPlanes";
import {
  LEVEL_PLANE_COLOR,
  LEVEL_PLANE_KIND_UNDERSIDE,
  getLevelPlaneHeight,
  getLevelPlaneKind,
  getLevelPlaneSlopePct,
} from "../utils/levelPlanePredicates";

import { LEVEL_PLANES_TEMPLATE_ID } from "Features/annotations/utils/templatelessAnnotations";

// the editors' hotkeys must not fire while typing in the dialog
const stopKeys = (e) => e.stopPropagation();

// One row of the manager: fill · name (edited in place) · kind · height ·
// slope · show on the plan · delete in two clicks.
function RowLevelPlane({
  plane,
  meterByPx,
  readOnly,
  isSelected,
  onSelect,
  actions,
}) {
  // strings

  const selectS = "Sélectionner sur le plan";
  const deleteS = "Supprimer le plan de niveau";
  const confirmS = "Supprimer";

  // state

  const [name, setName] = useState(plane.label ?? "");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setName(plane.label ?? "");
  }, [plane.label]);

  // helpers

  const isUnderside = getLevelPlaneKind(plane) === LEVEL_PLANE_KIND_UNDERSIDE;
  const slopePct = getLevelPlaneSlopePct(plane, meterByPx);
  const slopeS = slopePct ? `${Math.round(slopePct * 100) / 100} %` : "—";

  // handlers

  function handleCommit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(plane.label ?? "");
      return;
    }
    actions.commitLabel(plane, trimmed);
  }

  function handleKeyDown(e) {
    e.stopPropagation();
    if (e.key === "Enter") e.target.blur();
    if (e.key === "Escape") {
      setName(plane.label ?? "");
      // blur after the state reset, so the commit sees the stored name
      const input = e.target;
      setTimeout(() => input.blur(), 0);
    }
  }

  // render

  return (
    <ListItem
      disableGutters
      disablePadding
      divider
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 0.5,
        py: 0.5,
        bgcolor: isSelected ? "action.selected" : "background.paper",
        "&:last-of-type": { borderBottom: 0 },
      }}
    >
      <Box
        sx={{
          width: 12,
          height: 12,
          flexShrink: 0,
          borderRadius: "2px",
          border: "1px solid",
          borderColor: LEVEL_PLANE_COLOR,
          // filled for a surface, hatched for a sous-face
          background: isUnderside
            ? `repeating-linear-gradient(45deg, ${LEVEL_PLANE_COLOR} 0 1px, transparent 1px 3px)`
            : LEVEL_PLANE_COLOR,
        }}
      />
      <InputBase
        value={name}
        readOnly={readOnly}
        onChange={(e) => setName(e.target.value)}
        onBlur={handleCommit}
        onKeyDown={handleKeyDown}
        onKeyUp={stopKeys}
        sx={{
          flex: 1,
          minWidth: 60,
          fontSize: (theme) => theme.typography.body2.fontSize,
        }}
      />
      <FieldLevelPlaneKind
        plane={plane}
        disabled={readOnly}
        onChange={(kind) => actions.commitKind(plane, kind)}
      />
      <FieldLevelPlaneHeight
        label={null}
        width={72}
        readOnly={readOnly}
        value={getLevelPlaneHeight(plane)}
        onCommit={(value) => actions.commitHeight(plane, value)}
      />
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ width: 48, flexShrink: 0, textAlign: "right" }}
      >
        {slopeS}
      </Typography>
      <Tooltip title={selectS}>
        <IconButton size="small" onClick={() => onSelect(plane)}>
          <MyLocation sx={{ fontSize: 18 }} />
        </IconButton>
      </Tooltip>
      {!readOnly &&
        (confirming ? (
          <Button
            size="small"
            color="error"
            onClick={() =>
              actions.deletePlane(plane, { wasSelected: isSelected })
            }
            onBlur={() => setConfirming(false)}
            sx={{ textTransform: "none", minWidth: 0 }}
          >
            {confirmS}
          </Button>
        ) : (
          <Tooltip title={deleteS}>
            <IconButton size="small" onClick={() => setConfirming(true)}>
              <DeleteOutline sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
        ))}
    </ListItem>
  );
}

// « Gestionnaire des plans de niveau »: the level planes of the displayed
// base map (selected scope) — name, kind, height, slope — and the fit of the
// walls on all of them.
export default function DialogManageLevelPlanes({ open, readOnly, onClose }) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Plans de niveau";
  const emptyS =
    "Aucun plan de niveau sur ce fond de plan. Dessinez-en un avec la commande « Dessiner un plan de niveau ».";
  const headS = ["Nom", "Type", "Altimétrie", "Pente"];
  const fitAllS = "Caler tous les murs";
  const fitHelperS =
    "Surface : pied des murs. Sous-face : tête des murs. Seuls les murs visibles dont les sommets sont dans un plan sont calés.";
  const showS = "Afficher les plans de niveau";
  const hideS = "Masquer les plans de niveau";
  const closeS = "Fermer";

  // data

  const { baseMap, levelPlanes } = useLevelPlanes();
  const meterByPx = baseMap?.getMeterByPx?.();
  const actions = useLevelPlaneActions();
  const selectAnnotation = useSelectAnnotationFromPanel();
  const selectedItems = useSelector(selectSelectedItems);
  const isHidden = useSelector((s) =>
    selectHiddenAnnotationTemplateIdSet(s).has(LEVEL_PLANES_TEMPLATE_ID)
  );

  // helpers

  const selectedIds = new Set(
    (selectedItems ?? []).map((item) => item?.nodeId ?? item?.id)
  );

  // handlers

  function handleSelect(plane) {
    selectAnnotation(plane);
    onClose?.();
  }

  // render

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      onKeyDown={stopKeys}
    >
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Box sx={{ flex: 1 }}>{titleS}</Box>
        <Tooltip title={isHidden ? showS : hideS}>
          <IconButton
            size="small"
            onClick={() =>
              dispatch(toggleAnnotationTemplateHidden(LEVEL_PLANES_TEMPLATE_ID))
            }
          >
            {isHidden ? (
              <VisibilityOff fontSize="small" />
            ) : (
              <Visibility fontSize="small" />
            )}
          </IconButton>
        </Tooltip>
      </DialogTitle>
      <DialogContent dividers sx={{ p: 1 }}>
        {levelPlanes.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>
            {emptyS}
          </Typography>
        ) : (
          <>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", px: 0.5, pb: 0.5 }}
            >
              {headS.join(" · ")}
            </Typography>
            <List disablePadding>
              {levelPlanes.map((plane) => (
                <RowLevelPlane
                  key={plane.id}
                  plane={plane}
                  meterByPx={meterByPx}
                  readOnly={readOnly}
                  isSelected={selectedIds.has(plane.id)}
                  onSelect={handleSelect}
                  actions={actions}
                />
              ))}
            </List>
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 2, gap: 1 }}>
        <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
          {fitHelperS}
        </Typography>
        {!readOnly && (
          <ButtonFitWallsToLevelPlanes
            label={fitAllS}
            variant="contained"
            disabled={levelPlanes.length === 0}
          />
        )}
        <Button onClick={onClose} sx={{ textTransform: "none" }}>
          {closeS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
