import { useState } from "react";

import { IconButton, Menu, MenuItem } from "@mui/material";
import { MoreVert as MoreActionsIcon } from "@mui/icons-material";

import { generateKeyBetween } from "fractional-indexing";

import db from "App/db/db";

import DialogDeleteRessource from "Features/layout/components/DialogDeleteRessource";

import DialogExtractBaseMapVersion from "./DialogExtractBaseMapVersion";

import useDeleteBaseMapVersion from "Features/baseMaps/hooks/useDeleteBaseMapVersion";

export default function IconButtonMoreActionsBaseMapVersion({
  baseMap,
  version,
  ...iconButtonProps
}) {
  // strings

  const deleteS = "Supprimer";
  const extractS = "Extraire en fond de plan";

  // data

  const deleteVersion = useDeleteBaseMapVersion();

  // state

  const [anchorEl, setAnchorEl] = useState(null);
  const [openDelete, setOpenDelete] = useState(false);
  // { sortIndex } while the "version -> base map" dialog is open
  const [extractRequest, setExtractRequest] = useState(null);

  // helpers

  const canDelete = (baseMap?.versions?.length ?? 0) > 1;

  // handlers

  function handleClick(event) {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  }

  function handleClose() {
    setAnchorEl(null);
  }

  function handleDelete() {
    setAnchorEl(null);
    setOpenDelete(true);
  }

  // The new base map lands right after the one the version leaves (when the
  // folder is ranked; natural order otherwise).
  async function handleExtract() {
    setAnchorEl(null);
    let sortIndex = null;
    try {
      const siblings = (
        await db.baseMaps.where("listingId").equals(baseMap.listingId).toArray()
      )
        .filter((bm) => !bm.deletedAt && bm.sortIndex)
        .sort((a, b) => (a.sortIndex < b.sortIndex ? -1 : 1));
      const index = siblings.findIndex((bm) => bm.id === baseMap.id);
      if (index !== -1) {
        sortIndex = generateKeyBetween(
          siblings[index].sortIndex,
          siblings[index + 1]?.sortIndex ?? null
        );
      }
    } catch (e) {
      console.error("[IconButtonMoreActionsBaseMapVersion]", e);
    }
    setExtractRequest({ sortIndex });
  }

  async function handleConfirmDelete() {
    setOpenDelete(false);
    await deleteVersion({ baseMapId: baseMap.id, versionId: version.id });
  }

  // render

  return (
    <>
      <IconButton size="small" onClick={handleClick} {...iconButtonProps}>
        <MoreActionsIcon fontSize="inherit" />
      </IconButton>

      <Menu open={Boolean(anchorEl)} anchorEl={anchorEl} onClose={handleClose}>
        <MenuItem onClick={handleExtract} disabled={!canDelete}>
          {extractS}
        </MenuItem>
        <MenuItem onClick={handleDelete} disabled={!canDelete}>
          {deleteS}
        </MenuItem>
      </Menu>

      {extractRequest && (
        <DialogExtractBaseMapVersion
          open
          baseMapId={baseMap.id}
          versionId={version.id}
          sortIndex={extractRequest.sortIndex}
          onClose={() => setExtractRequest(null)}
        />
      )}

      <DialogDeleteRessource
        open={openDelete}
        onClose={() => setOpenDelete(false)}
        onConfirmAsync={handleConfirmDelete}
      />
    </>
  );
}
