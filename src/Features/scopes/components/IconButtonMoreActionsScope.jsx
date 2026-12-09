import { useState } from "react";

import { useDispatch } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import { IconButton, Menu, MenuItem } from "@mui/material";
import { MoreVert as MoreActionsIcon } from "@mui/icons-material";

import DialogDuplicateScope from "./DialogDuplicateScope";

import createKrtoZip from "Features/krtoFile/services/createKrtoZip";
import downloadBlob from "Features/files/utils/downloadBlob";

export default function IconButtonMoreActionsScope({ scope }) {
  const dispatch = useDispatch();

  // strings

  const duplicateS = "Dupliquer";
  const downloadZipS = "Télécharger le zip";
  const downloadingS = "Préparation du zip…";

  // state

  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);
  const [openDuplicate, setOpenDuplicate] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // handlers

  const handleClick = (event) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleDuplicate = () => {
    setAnchorEl(null);
    setOpenDuplicate(true);
  };

  // The zip is the Krto zip (createKrtoZip): the one the « Depuis un zip »
  // configuration loads back as a new Krto, in this project or another one.
  const handleDownloadZip = async () => {
    if (downloading || !scope?.id) return;
    setDownloading(true);
    try {
      const file = await createKrtoZip(scope.id);
      downloadBlob(file, file.name);
      setAnchorEl(null);
    } catch (error) {
      console.error("[IconButtonMoreActionsScope] zip error", error);
      dispatch(
        setToaster({
          message: `Échec du téléchargement : ${error.message || "erreur inconnue"}`,
          severity: "error",
        })
      );
    } finally {
      setDownloading(false);
    }
  };

  // render

  return (
    <>
      <IconButton onClick={handleClick}>
        <MoreActionsIcon />
      </IconButton>

      <Menu open={open} anchorEl={anchorEl} onClose={handleClose}>
        <MenuItem onClick={handleDuplicate}>{duplicateS}</MenuItem>
        <MenuItem onClick={handleDownloadZip} disabled={downloading}>
          {downloading ? downloadingS : downloadZipS}
        </MenuItem>
      </Menu>

      <DialogDuplicateScope
        open={openDuplicate}
        onClose={() => setOpenDuplicate(false)}
        scope={scope}
      />
    </>
  );
}
