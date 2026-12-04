import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setReferencePointsVisible } from "Features/referencePoints/referencePointsSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";

import {
  Box,
  Divider,
  IconButton,
  ListItemText,
  MenuItem,
  MenuList,
  Popover,
  Switch,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";

import CommandButton from "../../components/CommandButton";
import { useCommandMenu } from "../../components/CommandMenuContext";

import useReferencePoints from "Features/referencePoints/hooks/useReferencePoints";
import deleteReferencePointService from "Features/referencePoints/services/deleteReferencePointService";
import { formatReferencePointCoords } from "Features/referencePoints/utils/referencePointUserCoords";
import {
  buildReferencePointSelectionItem,
  selectSelectedReferencePointId,
} from "Features/referencePoints/utils/referencePointSelection";

// Button of « Point de repère »: the placement toggle itself, plus — in the
// toolbar row — a small arrow opening the list of the scope's reference
// points with the « Afficher » switch (off: the points are neither drawn nor
// snappable). A row click selects the point (its toolbar shows its name and
// coordinates). In a menu (right-click shortcuts) only the toggle is offered.
export default function ButtonReferencePoints({
  command,
  ctx,
  deps,
  state,
  hotkeyLabel,
}) {
  const dispatch = useDispatch();
  const menu = useCommandMenu();
  const isMenu = menu?.variant === "menu";

  // strings

  const listS = "Points de repère";
  const showS = "Afficher les points de repère";
  const emptyS = "Aucun point de repère dans ce plan de repérage";
  const deleteS = "Supprimer";

  // state

  const [rootEl, setRootEl] = useState(null);
  const [open, setOpen] = useState(false);

  // data

  const visible = useSelector((s) => s.referencePoints.visible);
  const selectedId = useSelector(selectSelectedReferencePointId);
  // Queried only while the list is open.
  const points = useReferencePoints({ enabled: open });

  // helpers

  const canEdit = !ctx?.readOnly;

  // handlers

  function handleClick() {
    command.run(ctx, deps);
  }

  function handleVisibleChange() {
    dispatch(setReferencePointsVisible(!visible));
  }

  function handleSelect(point) {
    // A selected point must be seen.
    if (!visible) dispatch(setReferencePointsVisible(true));
    dispatch(setSelectedItem(buildReferencePointSelectionItem(point.id)));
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
      state={state}
      onClick={handleClick}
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
            color: open || visible ? "secondary.main" : "text.disabled",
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
        slotProps={{ paper: { sx: { width: 280 } } }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            px: 2,
            py: 1,
          }}
        >
          <Typography variant="body2">{showS}</Typography>
          <Switch
            size="small"
            checked={visible}
            onChange={handleVisibleChange}
          />
        </Box>
        <Divider />
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", px: 2, pt: 1, pb: 0.5 }}
        >
          {listS}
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
                sx={{ opacity: visible ? 1 : 0.6 }}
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
                {canEdit && (
                  <Tooltip title={deleteS}>
                    <IconButton
                      size="small"
                      onClick={(e) => handleDelete(e, point)}
                      sx={{ color: "text.disabled" }}
                    >
                      <DeleteOutlineIcon sx={{ fontSize: 18 }} />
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
