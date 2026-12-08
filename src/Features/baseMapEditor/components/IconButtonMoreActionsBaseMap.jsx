import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setSelectedVersionId } from "../baseMapEditorSlice";
import { setSelectedMainBaseMapId } from "Features/mapEditor/mapEditorSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";

import { IconButton, Menu, MenuItem, Tooltip } from "@mui/material";
import { MoreVert as MoreActionsIcon } from "@mui/icons-material";

import DialogDeleteRessource from "Features/layout/components/DialogDeleteRessource";

import useDeleteBaseMap, {
  countBaseMapAnnotations,
} from "Features/baseMaps/hooks/useDeleteBaseMap";
import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import useRegenerateBaseMapEligibility from "Features/baseMaps/hooks/useRegenerateBaseMapEligibility";
import useOpenRegenerateBaseMap from "Features/baseMaps/hooks/useOpenRegenerateBaseMap";
import { canDuplicateBaseMap } from "Features/baseMaps/services/duplicateBaseMapService";
import db from "App/db/db";

export default function IconButtonMoreActionsBaseMap({
  baseMap,
  onOpenProperties,
  onRename,
  onEditRef,
  onAddVersion,
  onDuplicate,
  ...iconButtonProps
}) {
  const dispatch = useDispatch();

  // strings

  const propertiesS = "Propriétés du fond de plan";
  const renameS = "Renommer";
  const editRefS = "Modifier la référence";
  const addVersionS = "Nouvelle version";
  const duplicateS = "Dupliquer";
  const regenerateS = "Régénérer depuis le PDF";
  const deleteS = "Supprimer le fond de plan";

  // helpers - detail baseMaps have no versions and no 3D placement

  const isDetail = Boolean(baseMap?.isDetail);

  // helpers - orientation

  const isVertical = baseMap?.orientation === "VERTICAL";
  const toggleOrientationS = isVertical
    ? "Passer en horizontal"
    : "Passer en vertical";

  // data

  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const deleteBaseMap = useDeleteBaseMap();
  const regenerateEligibility = useRegenerateBaseMapEligibility(baseMap);
  const openRegenerateBaseMap = useOpenRegenerateBaseMap();

  // state

  const [anchorEl, setAnchorEl] = useState(null);
  const [openDelete, setOpenDelete] = useState(false);
  const [annotationCount, setAnnotationCount] = useState(0);

  // helpers

  const deleteMessage =
    annotationCount > 0
      ? `${annotationCount} annotation(s) sont dessinées sur ce fond de plan et seront également supprimées.`
      : undefined;

  // handlers

  function handleClick(event) {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  }

  function handleClose() {
    setAnchorEl(null);
  }

  function handleOpenProperties() {
    setAnchorEl(null);
    onOpenProperties?.();
  }

  function handleRename() {
    setAnchorEl(null);
    onRename?.();
  }

  function handleEditRef() {
    setAnchorEl(null);
    onEditRef?.();
  }

  function handleAddVersion() {
    setAnchorEl(null);
    onAddVersion?.();
  }

  function handleDuplicate() {
    setAnchorEl(null);
    onDuplicate?.();
  }

  async function handleRegenerate() {
    setAnchorEl(null);
    await openRegenerateBaseMap(baseMap);
  }

  // Same field / update as the Position 3D panels (orientation of the plane
  // in the 3D scene: HORIZONTAL = floor, VERTICAL = wall).
  async function handleToggleOrientation() {
    setAnchorEl(null);
    if (!baseMap?.id) return;
    await db.baseMaps.update(baseMap.id, {
      orientation: isVertical ? "HORIZONTAL" : "VERTICAL",
    });
    dispatch(triggerBaseMapsUpdate());
  }

  async function handleDelete() {
    setAnchorEl(null);
    setAnnotationCount(await countBaseMapAnnotations(baseMap.id));
    setOpenDelete(true);
  }

  async function handleConfirmDelete() {
    setOpenDelete(false);
    await deleteBaseMap(baseMap);
    if (selectedBaseMapId === baseMap.id) {
      dispatch(setSelectedMainBaseMapId(null));
      dispatch(setSelectedVersionId(null));
      dispatch(setSelectedItem({}));
    }
  }

  // render

  return (
    <>
      <IconButton size="small" onClick={handleClick} {...iconButtonProps}>
        <MoreActionsIcon fontSize="inherit" />
      </IconButton>

      <Menu open={Boolean(anchorEl)} anchorEl={anchorEl} onClose={handleClose}>
        {onOpenProperties && (
          <MenuItem onClick={handleOpenProperties}>{propertiesS}</MenuItem>
        )}
        {onRename && <MenuItem onClick={handleRename}>{renameS}</MenuItem>}
        {onEditRef && <MenuItem onClick={handleEditRef}>{editRefS}</MenuItem>}
        {!isDetail && (
          <MenuItem onClick={handleAddVersion}>{addVersionS}</MenuItem>
        )}
        {onDuplicate && canDuplicateBaseMap(baseMap) && (
          <MenuItem onClick={handleDuplicate}>{duplicateS}</MenuItem>
        )}
        {regenerateEligibility.show && (
          <Tooltip title={regenerateEligibility.reason ?? ""} placement="left">
            <span>
              <MenuItem
                onClick={handleRegenerate}
                disabled={regenerateEligibility.disabled}
              >
                {regenerateS}
              </MenuItem>
            </span>
          </Tooltip>
        )}
        {!isDetail && (
          <MenuItem onClick={handleToggleOrientation}>
            {toggleOrientationS}
          </MenuItem>
        )}
        <MenuItem onClick={handleDelete} sx={{ color: "error.main" }}>
          {deleteS}
        </MenuItem>
      </Menu>

      <DialogDeleteRessource
        open={openDelete}
        onClose={() => setOpenDelete(false)}
        onConfirmAsync={handleConfirmDelete}
        message={deleteMessage}
      />
    </>
  );
}
