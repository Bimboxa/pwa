import { useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import { MenuItem } from "@mui/material";

import useBusinessObjects from "../hooks/useBusinessObjects";
import useBusinessObjectQties from "../hooks/useBusinessObjectQties";
import useAnnotationGroups from "Features/annotationGroups/hooks/useAnnotationGroups";

import buildBusinessObjectsClipboardTable from "../utils/buildBusinessObjectsClipboardTable";
import getBusinessObjectIdsWithQty from "../utils/getBusinessObjectIdsWithQty";
import getBusinessObjectAnnotationListingSections from "../utils/getBusinessObjectAnnotationListingSections";
import getBusinessObjectTypeOfListing from "../utils/getBusinessObjectTypeOfListing";
import getHoursRatioUnit from "../utils/getHoursRatioUnit";

// ---------------------------------------------------------------------------
// MenuItemCopyBusinessObjectsData — « Copier les données » line of the "..."
// menu of a business-object listing: the rows of the listing (number, label,
// quantity, unit) go to the clipboard as a table, to paste in a spreadsheet.
// The quantities are the ones the tree beside the editors shows (base maps
// whose annotations are displayed — useBusinessObjectQties
// `filterByDisplayedBaseMaps`), and with the « Qté » toggle of the tree on,
// only the rows it shows are copied (rows with a quantity + parents). A
// listing flagged « Ventiler par liste d'annotations » is copied like its
// list display: the rows repeated under each annotation listing. Mounted with the open menu only: the
// quantities are not computed while it is closed.
// ---------------------------------------------------------------------------

export default function MenuItemCopyBusinessObjectsData({
  listing,
  onClose,
  // props injected by the MUI MenuList (focus management)
  ...menuItemProps
}) {
  const dispatch = useDispatch();

  // strings

  const copyS = "Copier les données";
  const copiedS = "Données copiées dans le presse-papier";
  const errorS = "La copie dans le presse-papier a échoué";
  const headers = ["N°", "Désignation", "Quantité", "Unité"];

  // data

  const { value: businessObjects } = useBusinessObjects({
    listingId: listing?.id,
  });
  const type = getBusinessObjectTypeOfListing(listing);
  const splitByAnnotationListing =
    Boolean(type.features?.quantities) &&
    Boolean(listing?.splitByAnnotationListing);
  const {
    qtiesByObjectId,
    qtiesByGroupKeyByObjectId,
    qtiesByAnnotationListingKey,
  } = useBusinessObjectQties({
    listingId: listing?.id,
    filterByDisplayedBaseMaps: true,
    splitByAnnotationListing,
    enabled: Boolean(listing),
  });
  const listingsById = useSelector((s) => s.listings.listingsById);
  const annotationListingSections = useMemo(
    () =>
      splitByAnnotationListing
        ? getBusinessObjectAnnotationListingSections({
            qtiesByAnnotationListingKey,
            listingsById,
          })
        : null,
    [splitByAnnotationListing, qtiesByAnnotationListingKey, listingsById]
  );
  const annotationGroups = useAnnotationGroups({ enabled: Boolean(listing) });
  // « Qté » toggle of the tree: copy what it shows
  const treeQtyOnly = useSelector((s) => s.businessObjects.treeQtyOnly);

  // handlers

  const handleCopy = async () => {
    onClose();
    const getUnit = type.features?.hoursBudget ? getHoursRatioUnit : undefined;
    const qtyOnly = treeQtyOnly && Boolean(type.features?.quantities);
    const { text, html } = buildBusinessObjectsClipboardTable({
      businessObjects,
      qtiesByObjectId,
      qtiesByGroupKeyByObjectId,
      annotationGroups,
      hasAutoNumbering: Boolean(type.features?.autoNumbering),
      getUnit,
      visibleObjectIds: qtyOnly
        ? getBusinessObjectIdsWithQty({
            businessObjects,
            qtiesByObjectId,
            getUnit,
          })
        : null,
      annotationListingSections,
      qtyOnly,
      headers,
    });
    try {
      if (navigator.clipboard.write && window.ClipboardItem) {
        await navigator.clipboard.write([
          new window.ClipboardItem({
            "text/plain": new Blob([text], { type: "text/plain" }),
            "text/html": new Blob([html], { type: "text/html" }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(text);
      }
      dispatch(setToaster({ message: copiedS }));
    } catch (e) {
      console.error("[MenuItemCopyBusinessObjectsData] copy failed", e);
      dispatch(setToaster({ message: errorS, isError: true }));
    }
  };

  // render

  return (
    <MenuItem
      {...menuItemProps}
      onClick={handleCopy}
      disabled={!businessObjects?.length}
    >
      {copyS}
    </MenuItem>
  );
}
