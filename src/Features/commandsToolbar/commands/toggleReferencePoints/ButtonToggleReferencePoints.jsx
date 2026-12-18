import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setReferencePointsVisible } from "Features/referencePoints/referencePointsSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";

import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import {
  Box,
  IconButton,
  ListItemText,
  MenuItem,
  MenuList,
  Popover,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import CenterFocusStrongIcon from "@mui/icons-material/CenterFocusStrong";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";

import CommandButton from "../../components/CommandButton";
import { useCommandMenu } from "../../components/CommandMenuContext";

import IconButtonReferencePointLock from "Features/referencePoints/components/IconButtonReferencePointLock";
import IconButtonLocateScaleFigure from "Features/scaleFigure/components/IconButtonLocateScaleFigure";

import useReferencePoints from "Features/referencePoints/hooks/useReferencePoints";
import deleteReferencePointService from "Features/referencePoints/services/deleteReferencePointService";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import { REFERENCE_POINT_FOCUS_DISTANCE_M } from "Features/referencePoints/constants/referencePoints";
import { formatReferencePointCoords } from "Features/referencePoints/utils/referencePointUserCoords";
import {
  buildReferencePointSelectionItem,
  selectSelectedReferencePointId,
} from "Features/referencePoints/utils/referencePointSelection";

// Button of « Points de repère »: the show / hide toggle itself, plus — in
// the toolbar row — a small arrow opening the list of the scope's reference
// points. A row click selects the point (its toolbar shows its name and
// coordinates) and turns the display on; each row also carries the lock of
// the point's position and its bin, a « Localiser le personnage » button
// (the scale figure is brought to the point, when the organisation has one)
// and — in the 3D viewer — a focus button bringing the camera 2 m away from
// the point. Up to four actions per row: compact buttons (ROW_ACTION_SX).
// In a menu (right-click shortcuts) only the toggle is offered.

// Row actions: tighter than the default small IconButton.
const ROW_ACTION_SX = { p: "3px" };
const ROW_ICON_SIZE = 17;
export default function ButtonToggleReferencePoints({
  command,
  ctx,
  state,
  hotkeyLabel,
}) {
  const dispatch = useDispatch();
  const menu = useCommandMenu();
  const isMenu = menu?.variant === "menu";

  // strings

  const listS = "Liste des points de repère";
  const titleS = "Points de repère";
  const emptyS = "Aucun point de repère dans ce plan de repérage";
  const deleteS = "Supprimer";
  const focusS = "Centrer la vue sur le point (caméra à 2 m)";

  // state

  const [rootEl, setRootEl] = useState(null);
  const [open, setOpen] = useState(false);

  // data

  const visible = useSelector((s) => s.referencePoints.visible);
  const selectedId = useSelector(selectSelectedReferencePointId);
  const isThreed = useSelector(selectEffectiveViewerKey) === "THREED";
  // Queried only while the list is open.
  const points = useReferencePoints({ enabled: open });

  // helpers

  const canEdit = !ctx?.readOnly;
  const finalState = state.enabled ? { ...state, active: visible } : state;

  // handlers

  function handleToggle() {
    // A hidden point cannot stay selected.
    if (visible && selectedId) dispatch(setSelectedItem(null));
    dispatch(setReferencePointsVisible(!visible));
  }

  function handleSelect(point) {
    // A selected point must be seen.
    if (!visible) dispatch(setReferencePointsVisible(true));
    dispatch(setSelectedItem(buildReferencePointSelectionItem(point.id)));
    setOpen(false);
  }

  function handleFocus(event, point) {
    event.stopPropagation();
    // A focused point must be seen.
    if (!visible) dispatch(setReferencePointsVisible(true));
    getActiveThreedEditor()?.focusOnPoint?.({
      point,
      distance: REFERENCE_POINT_FOCUS_DISTANCE_M,
    });
    setOpen(false);
  }

  function handleDelete(event, point) {
    event.stopPropagation();
    if (point.id === selectedId) dispatch(setSelectedItem(null));
    deleteReferencePointService(point.id);
  }

  // render

  const button = (
    <CommandButton
      commandKey={command.key}
      label={command.label}
      Icon={command.Icon}
      hotkeyLabel={hotkeyLabel}
      state={finalState}
      onClick={handleToggle}
    />
  );

  if (isMenu) return button;

  return (
    <Box
      ref={setRootEl}
      sx={{ display: "inline-flex", alignItems: "center", flexShrink: 0 }}
    >
      {button}
      <Tooltip title={listS} enterDelay={400}>
        <IconButton
          size="small"
          onClick={() => setOpen(true)}
          sx={{
            p: 0,
            width: 14,
            height: 30,
            borderRadius: "4px",
            color: open ? "secondary.main" : "text.disabled",
            "& .MuiSvgIcon-root": { fontSize: 16 },
          }}
        >
          <ArrowDropDownIcon />
        </IconButton>
      </Tooltip>
      <Popover
        open={open}
        anchorEl={rootEl}
        onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{ paper: { sx: { width: 300 } } }}
      >
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", px: 2, pt: 1.5, pb: 0.5 }}
        >
          {titleS}
        </Typography>
        {points.length === 0 ? (
          <Typography
            variant="body2"
            color="text.disabled"
            sx={{ px: 2, pb: 1.5 }}
          >
            {emptyS}
          </Typography>
        ) : (
          <MenuList
            dense
            disablePadding
            sx={{ maxHeight: 320, overflowY: "auto", pb: 0.5 }}
          >
            {points.map((point) => (
              <MenuItem
                key={point.id}
                selected={point.id === selectedId}
                onClick={() => handleSelect(point)}
                sx={{ opacity: visible ? 1 : 0.6, pr: 1, gap: "2px" }}
              >
                <ListItemText
                  primary={point.name}
                  secondary={formatReferencePointCoords(point)}
                  slotProps={{
                    primary: { variant: "body2", sx: { fontWeight: 600 } },
                    secondary: {
                      variant: "caption",
                      sx: { fontVariantNumeric: "tabular-nums" },
                    },
                  }}
                />
                {isThreed && (
                  <Tooltip title={focusS}>
                    <IconButton
                      size="small"
                      onClick={(e) => handleFocus(e, point)}
                      sx={{ color: "text.disabled", ...ROW_ACTION_SX }}
                    >
                      <CenterFocusStrongIcon sx={{ fontSize: ROW_ICON_SIZE }} />
                    </IconButton>
                  </Tooltip>
                )}
                <IconButtonLocateScaleFigure
                  point={point}
                  iconSize={ROW_ICON_SIZE}
                  sx={ROW_ACTION_SX}
                />
                <IconButtonReferencePointLock
                  point={point}
                  disabled={!canEdit}
                  iconSize={ROW_ICON_SIZE}
                  sx={ROW_ACTION_SX}
                />
                {canEdit && (
                  <Tooltip title={deleteS}>
                    <IconButton
                      size="small"
                      onClick={(e) => handleDelete(e, point)}
                      sx={{ color: "text.disabled", ...ROW_ACTION_SX }}
                    >
                      <DeleteOutlineIcon sx={{ fontSize: ROW_ICON_SIZE }} />
                    </IconButton>
                  </Tooltip>
                )}
              </MenuItem>
            ))}
          </MenuList>
        )}
      </Popover>
    </Box>
  );
}
