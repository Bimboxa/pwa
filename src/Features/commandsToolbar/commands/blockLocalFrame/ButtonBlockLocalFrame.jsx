import { useState } from "react";

import { useDispatch } from "react-redux";

import {
  setAxesPlacementModeActive,
  setBlockLocalFrameVisible,
} from "Features/threedEditor/threedEditorSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import {
  Divider,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
} from "@mui/material";
import OpenWithIcon from "@mui/icons-material/OpenWith";
import RadioButtonCheckedIcon from "@mui/icons-material/RadioButtonChecked";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";

import CommandButton from "../../components/CommandButton";

import useBlocks from "Features/blocks/hooks/useBlocks";
import resetBlockLocalFrameService from "Features/blocks/services/resetBlockLocalFrameService";

// Button of « Repère local »: a click opens the menu of the local frame of
// the blocks drawn on the main blocks base map —
// - « Afficher / Masquer le repère local »: the in-scene helpers
//   (ThreedBlockLocalFrames);
// - « Déplacer le repère local »: arms the 2-click frame placement tool on
//   the block (origin, then X axis direction) and shows the frames;
// - « Initialiser le repère local »: back on the bounding box of the block.
// With several blocks on the base map the menu first lists them: the two
// edit entries work on the ticked one (the block of the selected annotation
// by default).
export default function ButtonBlockLocalFrame({
  command,
  ctx,
  state,
  hotkeyLabel,
}) {
  const dispatch = useDispatch();

  // strings

  const showS = "Afficher le repère local";
  const hideS = "Masquer le repère local";
  const moveS = "Déplacer le repère local";
  const resetS = "Initialiser le repère local";
  const resetHintS = "Sur la boîte englobante du bloc";
  const blocksS = "Bloc";
  const noBlockS = "Aucun bloc sur ce fond de plan";
  const readOnlyS = "Lecture seule";
  const resetFailedS = "Le repère local n'a pas pu être initialisé.";

  // state

  const [anchorEl, setAnchorEl] = useState(null);
  const [pickedBlockId, setPickedBlockId] = useState(null);

  // data

  const allBlocks = useBlocks();

  // helpers

  const open = Boolean(anchorEl);
  const visible = Boolean(ctx?.blockLocalFrameVisible);
  const baseMapId = ctx?.baseMap?.id;
  const blocks = (allBlocks ?? []).filter(
    (block) => block.origin?.baseMapId === baseMapId
  );
  const selectedBlockId = ctx?.selectedAnnotations?.find(
    (a) => a?.blockId
  )?.blockId;
  const targetBlock =
    blocks.find((block) => block.id === pickedBlockId) ??
    blocks.find((block) => block.id === selectedBlockId) ??
    blocks[0] ??
    null;
  const canEdit = !ctx?.readOnly && Boolean(targetBlock);
  const editHint = ctx?.readOnly ? readOnlyS : !targetBlock ? noBlockS : null;

  // handlers

  function handleClose() {
    setAnchorEl(null);
  }

  function handleToggleVisible() {
    dispatch(setBlockLocalFrameVisible(!visible));
    handleClose();
  }

  function handleMove() {
    // a moved frame must be seen
    if (!visible) dispatch(setBlockLocalFrameVisible(true));
    dispatch(setAxesPlacementModeActive({ blockId: targetBlock.id }));
    handleClose();
  }

  async function handleReset() {
    handleClose();
    const result = await resetBlockLocalFrameService(targetBlock.id);
    if (!result?.ok) {
      dispatch(setToaster({ message: resetFailedS, severity: "error" }));
      return;
    }
    if (!visible) dispatch(setBlockLocalFrameVisible(true));
    if (result.instancesCount > 0) dispatch(triggerAnnotationsUpdate());
  }

  // render

  return (
    <>
      <CommandButton
        commandKey={command.key}
        label={command.label}
        Icon={command.Icon}
        hotkeyLabel={hotkeyLabel}
        state={state}
        onClick={(event, anchor) => setAnchorEl(anchor)}
      />
      <Menu
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        slotProps={{ list: { dense: true } }}
      >
        <MenuItem onClick={handleToggleVisible}>
          <ListItemIcon>
            {visible ? (
              <VisibilityOffIcon fontSize="small" />
            ) : (
              <VisibilityIcon fontSize="small" />
            )}
          </ListItemIcon>
          <ListItemText primary={visible ? hideS : showS} />
        </MenuItem>
        <Divider />
        {blocks.length > 1 && <ListSubheader>{blocksS}</ListSubheader>}
        {blocks.length > 1 &&
          blocks.map((block) => (
            <MenuItem key={block.id} onClick={() => setPickedBlockId(block.id)}>
              <ListItemIcon>
                {block.id === targetBlock?.id ? (
                  <RadioButtonCheckedIcon fontSize="small" color="secondary" />
                ) : (
                  <RadioButtonUncheckedIcon fontSize="small" />
                )}
              </ListItemIcon>
              <ListItemText primary={block.label} />
            </MenuItem>
          ))}
        {blocks.length > 1 && <Divider />}
        <MenuItem onClick={handleMove} disabled={!canEdit}>
          <ListItemIcon>
            <OpenWithIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary={moveS} secondary={editHint} />
        </MenuItem>
        <MenuItem onClick={handleReset} disabled={!canEdit}>
          <ListItemIcon>
            <RestartAltIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary={resetS} secondary={editHint ?? resetHintS} />
        </MenuItem>
      </Menu>
    </>
  );
}
