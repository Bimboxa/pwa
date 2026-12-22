import { useState } from "react";
import { useDispatch } from "react-redux";

import {
  setSelectedListingId,
  triggerBusinessObjectsUpdate,
} from "../businessObjectsSlice";

import { setToaster } from "Features/layout/layoutSlice";

import {
  Menu,
  MenuItem,
  Divider,
  ListItemIcon,
  ListItemText,
} from "@mui/material";
import { Check } from "@mui/icons-material";

import db from "App/db/db";

import useFavoriteBusinessObjectListings from "../hooks/useFavoriteBusinessObjectListings";
import useDeleteBusinessObjectListing from "../hooks/useDeleteBusinessObjectListing";
import useSetListingSplitByAnnotationListing from "../hooks/useSetListingSplitByAnnotationListing";
import renumberBusinessObjectsService from "../services/renumberBusinessObjectsService";
import getBusinessObjectTypeOfListing from "../utils/getBusinessObjectTypeOfListing";

import DialogRenameBusinessObjectListing from "./DialogRenameBusinessObjectListing";
import MenuItemCopyBusinessObjectsData from "./MenuItemCopyBusinessObjectsData";

// ---------------------------------------------------------------------------
// MenuMoreActionsBusinessObjectListing — "..." menu of a business-object
// listing (active listing band and selected row of the listings panel):
// Renuméroter (types with a `code`, not on Krnet-linked listings whose codes
// come from the remote list), Renommer, Ajouter aux / Retirer des favoris
// (the list and its rows kept as a reusable favorite, see
// useFavoriteBusinessObjectListings), Copier les données (the rows as a table
// in the clipboard, MenuItemCopyBusinessObjectsData), Ventiler par liste
// d'annotations (types with quantities, checkable:
// listing.splitByAnnotationListing), Supprimer. One menu per host section,
// anchored on the clicked button; `listing` is the listing it acts on.
// ---------------------------------------------------------------------------

export default function MenuMoreActionsBusinessObjectListing({
  anchorEl,
  onClose,
  listing,
}) {
  const dispatch = useDispatch();

  // strings

  const renumberS = "Renuméroter";
  const renameS = "Renommer";
  const deleteS = "Supprimer";
  const addFavoriteS = "Ajouter aux favoris";
  const removeFavoriteS = "Retirer des favoris";
  const favoriteAddedS = "Liste ajoutée à vos favoris";
  const splitByAnnotationListingS = "Ventiler par liste d'annotations";

  // data

  const deleteBusinessObjectListing = useDeleteBusinessObjectListing();
  const { isFavorite, addFavorite, removeFavorite } =
    useFavoriteBusinessObjectListings();
  const setSplitByAnnotationListing = useSetListingSplitByAnnotationListing();

  // state

  // Listing being renamed, kept HERE: closing the menu makes the host drop
  // its `listing` prop, which must not unmount the dialog it just opened.
  const [renamedListing, setRenamedListing] = useState(null);

  // helpers

  // "Renuméroter" writes the `code` field: types without it (QUANTITY, whose
  // numbering is computed at display time) do not offer it.
  const type = getBusinessObjectTypeOfListing(listing);
  const hasCode = Boolean(type.features?.code);
  const hasQuantities = Boolean(type.features?.quantities);
  const splitByAnnotationListing = Boolean(listing?.splitByAnnotationListing);
  const isFavoriteListing = Boolean(listing) && isFavorite(listing.id);

  // handlers

  // the favorite is a snapshot of the rows at the time it is added
  const handleToggleFavorite = async () => {
    onClose();
    if (!listing) return;
    if (isFavoriteListing) {
      removeFavorite(listing.id);
      return;
    }
    const businessObjects = await db.businessObjects
      .where("listingId")
      .equals(listing.id)
      .toArray();
    addFavorite({ listing, businessObjects });
    dispatch(setToaster({ message: favoriteAddedS }));
  };

  const handleToggleSplitByAnnotationListing = () => {
    onClose();
    setSplitByAnnotationListing(listing, !splitByAnnotationListing);
  };

  const handleRename = () => {
    setRenamedListing(listing);
    onClose();
  };

  const handleDelete = async () => {
    onClose();
    if (!listing) return;
    await deleteBusinessObjectListing(listing);
    dispatch(setSelectedListingId(null));
  };

  // writes the tree numbering (1, 1.1, 1.2...) into the objects' `code`
  const handleRenumber = async () => {
    onClose();
    if (!listing) return;
    await renumberBusinessObjectsService({ listingId: listing.id });
    dispatch(triggerBusinessObjectsUpdate());
  };

  // render

  return (
    <>
      <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={onClose}>
        {hasCode && (
          <MenuItem
            onClick={handleRenumber}
            disabled={Boolean(listing?.notesApp)}
          >
            {renumberS}
          </MenuItem>
        )}
        {hasCode && <Divider />}
        <MenuItem onClick={handleRename}>{renameS}</MenuItem>
        <MenuItem onClick={handleToggleFavorite}>
          {isFavoriteListing ? removeFavoriteS : addFavoriteS}
        </MenuItem>
        <MenuItemCopyBusinessObjectsData listing={listing} onClose={onClose} />
        {hasQuantities && <Divider />}
        {hasQuantities && (
          <MenuItem onClick={handleToggleSplitByAnnotationListing}>
            {splitByAnnotationListing && (
              <ListItemIcon>
                <Check fontSize="small" />
              </ListItemIcon>
            )}
            <ListItemText inset={!splitByAnnotationListing}>
              {splitByAnnotationListingS}
            </ListItemText>
          </MenuItem>
        )}
        {hasQuantities && <Divider />}
        <MenuItem onClick={handleDelete} sx={{ color: "error.main" }}>
          {deleteS}
        </MenuItem>
      </Menu>

      {renamedListing && (
        <DialogRenameBusinessObjectListing
          open
          listing={renamedListing}
          onClose={() => setRenamedListing(null)}
        />
      )}
    </>
  );
}
