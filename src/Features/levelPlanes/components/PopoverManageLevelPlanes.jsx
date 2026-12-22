import { useEffect, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  hideAnnotations,
  selectUserHiddenAnnotationIdSet,
  unhideAnnotations,
} from "Features/hiddenAnnotations/hiddenAnnotationsSlice";
import { toggleAnnotationTemplateHidden } from "Features/scopeVisibility/scopeVisibilitySlice";

import { selectHiddenAnnotationTemplateIdSet } from "Features/scopeVisibility/selectors/scopeVisibilitySelectors";
import { selectSelectedItems } from "Features/selection/selectionSlice";

import {
  Box,
  Button,
  IconButton,
  InputBase,
  List,
  ListItem,
  Popover,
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

const MENU_WIDTH = 320;

// the editors' hotkeys must not fire while typing in the menu
const stopKeys = (e) => e.stopPropagation();

// One plane of the manager, on two lines:
//   fill · name (edited in place) · eye (session hide of that plane, as
//   « Masquer l'annotation ») · show on the plan · delete in two clicks
//   kind · height · slope
function RowLevelPlane({
  plane,
  meterByPx,
  readOnly,
  isSelected,
  isHidden,
  allHidden,
  onToggleHidden,
  onSelect,
  actions,
}) {
  // strings

  const showS = "Afficher le plan de niveau";
  const hideS = "Masquer le plan de niveau";
  const selectS = "Sélectionner sur le plan";
  const deleteS = "Supprimer le plan de niveau";
  const confirmS = "Supprimer";
  const slopeLabelS = "Pente";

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
        flexDirection: "column",
        alignItems: "stretch",
        gap: 0.25,
        px: 1.5,
        py: 0.75,
        bgcolor: isSelected ? "action.selected" : "background.paper",
        "&:last-of-type": { borderBottom: 0 },
      }}
    >
      {/* Line 1 - identity + actions */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        <Box
          sx={{
            width: 12,
            height: 12,
            flexShrink: 0,
            borderRadius: "2px",
            border: "1px solid",
            borderColor: LEVEL_PLANE_COLOR,
            // hatched as in the editor: « \ » for a surface, « / » for a
            // sous-face
            background: `repeating-linear-gradient(${
              isUnderside ? -45 : 45
            }deg, ${LEVEL_PLANE_COLOR} 0 1px, transparent 1px 3px)`,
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
            minWidth: 40,
            fontWeight: 600,
            fontSize: (theme) => theme.typography.body2.fontSize,
          }}
        />
        <Tooltip title={isHidden ? showS : hideS}>
          {/* span: a disabled button fires no tooltip event */}
          <span>
            <IconButton
              size="small"
              disabled={allHidden}
              onClick={() => onToggleHidden(plane)}
            >
              {isHidden || allHidden ? (
                <VisibilityOff sx={{ fontSize: 18 }} />
              ) : (
                <Visibility sx={{ fontSize: 18 }} />
              )}
            </IconButton>
          </span>
        </Tooltip>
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
      </Box>

      {/* Line 2 - kind, height, slope */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <FieldLevelPlaneKind
          plane={plane}
          disabled={readOnly}
          onChange={(kind) => actions.commitKind(plane, kind)}
        />
        <FieldLevelPlaneHeight
          label={null}
          width={56}
          readOnly={readOnly}
          value={getLevelPlaneHeight(plane)}
          onCommit={(value) => actions.commitHeight(plane, value)}
        />
        <Tooltip title={slopeLabelS}>
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ flex: 1, textAlign: "right" }}
          >
            {slopeS}
          </Typography>
        </Tooltip>
      </Box>
    </ListItem>
  );
}

// « Gestionnaire des plans de niveau »: menu of the level planes of the
// displayed base map (selected scope) — name, kind, height, slope, eye — and
// the fit of the walls on all of them. Anchored on the command button
// (`anchorEl`), else placed at `anchorPosition` (command run from a menu, the
// button not on screen).
export default function PopoverManageLevelPlanes({
  open,
  anchorEl,
  anchorPosition,
  readOnly,
  onClose,
}) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Plans de niveau";
  const emptyS =
    "Aucun plan de niveau sur ce fond de plan. Dessinez-en un avec la commande « Dessiner un plan de niveau ».";
  const fitAllS = "Caler tous les murs";
  const fitHelperS =
    "Surface : pied des murs. Sous-face : tête des murs. Les murs sont coupés aux changements de niveau.";
  const showS = "Afficher les plans de niveau";
  const hideS = "Masquer les plans de niveau";

  // data

  const { baseMap, levelPlanes } = useLevelPlanes();
  const meterByPx = baseMap?.getMeterByPx?.();
  const actions = useLevelPlaneActions();
  const selectAnnotation = useSelectAnnotationFromPanel();
  const selectedItems = useSelector(selectSelectedItems);
  const isHidden = useSelector((s) =>
    selectHiddenAnnotationTemplateIdSet(s).has(LEVEL_PLANES_TEMPLATE_ID)
  );
  // planes hidden one by one: the session registry of « Masquer
  // l'annotation » (display only, 2D + 3D)
  const hiddenIdSet = useSelector(selectUserHiddenAnnotationIdSet);

  // helpers

  const selectedIds = new Set(
    (selectedItems ?? []).map((item) => item?.nodeId ?? item?.id)
  );

  // handlers

  function handleToggleHidden(plane) {
    dispatch(
      hiddenIdSet?.has(plane.id)
        ? unhideAnnotations([plane.id])
        : hideAnnotations([plane.id])
    );
  }

  function handleSelect(plane) {
    selectAnnotation(plane);
    onClose?.();
  }

  // render

  return (
    <Popover
      open={open}
      onClose={onClose}
      onKeyDown={stopKeys}
      {...(anchorEl
        ? { anchorEl }
        : { anchorReference: "anchorPosition", anchorPosition })}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      transformOrigin={{ vertical: "top", horizontal: "left" }}
      slotProps={{
        paper: {
          sx: {
            width: MENU_WIDTH,
            maxHeight: "70vh",
            display: "flex",
            flexDirection: "column",
          },
        },
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          pl: 1.5,
          pr: 1,
          py: 0.5,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
          {levelPlanes.length > 0
            ? `${titleS} (${levelPlanes.length})`
            : titleS}
        </Typography>
        <Tooltip title={isHidden ? showS : hideS}>
          <IconButton
            size="small"
            onClick={() =>
              dispatch(toggleAnnotationTemplateHidden(LEVEL_PLANES_TEMPLATE_ID))
            }
          >
            {isHidden ? (
              <VisibilityOff sx={{ fontSize: 18 }} />
            ) : (
              <Visibility sx={{ fontSize: 18 }} />
            )}
          </IconButton>
        </Tooltip>
      </Box>

      {levelPlanes.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ p: 1.5 }}>
          {emptyS}
        </Typography>
      ) : (
        <List disablePadding sx={{ overflowY: "auto" }}>
          {levelPlanes.map((plane) => (
            <RowLevelPlane
              key={plane.id}
              plane={plane}
              meterByPx={meterByPx}
              readOnly={readOnly}
              isSelected={selectedIds.has(plane.id)}
              isHidden={Boolean(hiddenIdSet?.has(plane.id))}
              allHidden={isHidden}
              onToggleHidden={handleToggleHidden}
              onSelect={handleSelect}
              actions={actions}
            />
          ))}
        </List>
      )}

      {!readOnly && levelPlanes.length > 0 && (
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            gap: 0.5,
            p: 1.5,
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          <ButtonFitWallsToLevelPlanes
            label={fitAllS}
            variant="contained"
            fullWidth
          />
          <Typography variant="caption" color="text.secondary">
            {fitHelperS}
          </Typography>
        </Box>
      )}
    </Popover>
  );
}
