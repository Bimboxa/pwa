import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setVisibleAreaOnly } from "Features/smartDetect/smartDetectSlice";

import {
  Menu,
  MenuItem,
  Divider,
  ListItemIcon,
  ListItemText,
} from "@mui/material";
import DeleteSweep from "@mui/icons-material/DeleteSweep";
import CheckBox from "@mui/icons-material/CheckBox";
import CheckBoxOutlineBlank from "@mui/icons-material/CheckBoxOutlineBlank";

import DialogDeleteUnusedAnnotationTemplates from "Features/annotations/components/DialogDeleteUnusedAnnotationTemplates";

// ---------------------------------------------------------------------------
// MenuMoreActionsListings — "..." menu of the "Listes d'annotations" header
// (BandActiveListing): the commands on the listings of the scope as a whole,
// as opposed to MenuMoreActionsActiveListing (commands of one listing).
// - "Détection sur partie visible de l'image": option of the auto detection
//   (smartDetect.visibleAreaOnly), a checkable item — the menu stays open;
// - "Supprimer les gabarits non utilisés": cleanup over every listing of the
//   scope (confirm dialog; the listings left empty are removed too).
// The dialog outlives the menu, which closes on the click.
// ---------------------------------------------------------------------------

export default function MenuMoreActionsListings({ anchorEl, onClose }) {
  const dispatch = useDispatch();

  // strings

  const visibleAreaOnlyS = "Détection sur partie visible de l'image";
  const deleteUnusedTemplatesS = "Supprimer les gabarits non utilisés";

  // data

  const visibleAreaOnly = useSelector((s) => s.smartDetect.visibleAreaOnly);

  // state

  const [openDeleteUnused, setOpenDeleteUnused] = useState(false);

  // handlers

  function handleToggleVisibleAreaOnly() {
    dispatch(setVisibleAreaOnly(!visibleAreaOnly));
  }

  function handleDeleteUnused() {
    onClose?.();
    setOpenDeleteUnused(true);
  }

  // render

  return (
    <>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={onClose}
        // Inside the popper the surroundings may be a drag handle.
        onMouseDown={(e) => e.stopPropagation()}
      >
        <MenuItem dense onClick={handleToggleVisibleAreaOnly}>
          <ListItemIcon>
            {visibleAreaOnly ? (
              <CheckBox fontSize="small" />
            ) : (
              <CheckBoxOutlineBlank fontSize="small" />
            )}
          </ListItemIcon>
          <ListItemText>{visibleAreaOnlyS}</ListItemText>
        </MenuItem>
        <Divider />
        <MenuItem dense onClick={handleDeleteUnused}>
          <ListItemIcon>
            <DeleteSweep fontSize="small" />
          </ListItemIcon>
          <ListItemText>{deleteUnusedTemplatesS}</ListItemText>
        </MenuItem>
      </Menu>

      {openDeleteUnused && (
        <DialogDeleteUnusedAnnotationTemplates
          open={openDeleteUnused}
          onClose={() => setOpenDeleteUnused(false)}
        />
      )}
    </>
  );
}
