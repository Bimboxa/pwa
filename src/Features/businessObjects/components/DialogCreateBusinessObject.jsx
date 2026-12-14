import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setSelectedListingId } from "../businessObjectsSlice";
import {
  setPopperHidden,
  setViewerContentMode,
} from "Features/popperMapListings/popperMapListingsSlice";

import selectSelectedBusinessObjectTypeKey from "../utils/selectSelectedBusinessObjectTypeKey";

import {
  Box,
  DialogTitle,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import ButtonInPanelV2 from "Features/layout/components/ButtonInPanelV2";
import SectionTargetListingInDialogCreateAnnotationTemplate from "Features/annotations/components/SectionTargetListingInDialogCreateAnnotationTemplate";
import FormBusinessObjectFields from "./FormBusinessObjectFields";
import SectionQuickTextBusinessObjects from "./SectionQuickTextBusinessObjects";

import useBusinessObjectType from "../hooks/useBusinessObjectType";
import useBusinessObjectListings from "../hooks/useBusinessObjectListings";
import useBusinessObjectFormState from "../hooks/useBusinessObjectFormState";
import useBusinessObjectsQuickText from "../hooks/useBusinessObjectsQuickText";
import useApplyBusinessObjectsQuickText from "../hooks/useApplyBusinessObjectsQuickText";
import useCreateBusinessObject from "../hooks/useCreateBusinessObject";
import useCreateBusinessObjectListing from "../hooks/useCreateBusinessObjectListing";

import { DEFAULT_BUSINESS_OBJECT_TYPE_KEY } from "../data/businessObjectTypesCatalog";

// Creation dialog of the « Nouvel objet » command of the toolbar (N in the
// business-objects modules) — same layout as the template one
// (DialogCreateAnnotationTemplate):
// - « À ajouter dans » band on top: the listing of the module the object goes
//   to — the selected one, another one to pick, or a new listing created with
//   the object. That listing becomes the selected one;
// - object tab (opens on it): the form of DialogBusinessObjectForm;
// - « Création rapide » tab: several objects at once from a multi-line text
//   (SectionQuickTextBusinessObjects), in a wider dialog.
// The fields and strings follow the type of the selected module.
// parentBusinessObject: level the tree is opened on (treeScopeId) — the new
// object of the form goes under it while its listing stays the target.
export default function DialogCreateBusinessObject({
  open,
  onClose,
  parentBusinessObject,
}) {
  const dispatch = useDispatch();

  // strings

  const targetS = "À ajouter dans";
  const quickTextS = "Création rapide";
  const createS = "Créer";
  const saveS = "Enregistrer";

  // data

  const typeKey =
    useSelector(selectSelectedBusinessObjectTypeKey) ??
    DEFAULT_BUSINESS_OBJECT_TYPE_KEY;
  const type = useBusinessObjectType(typeKey);
  const listings = useBusinessObjectListings({ typeKey }) ?? [];
  const selectedListingId = useSelector(
    (s) => s.businessObjects.selectedListingId
  );
  const leftPanelDocked = useSelector((s) => s.leftPanel.leftPanelDocked);
  const panelContentMode = useSelector(
    (s) => s.popperMapListings.viewerContentMode
  );

  const createBusinessObject = useCreateBusinessObject();
  const createBusinessObjectListing = useCreateBusinessObjectListing();
  const applyQuickText = useApplyBusinessObjectsQuickText();

  const hasColor = Boolean(type.features?.color);
  const defaultListingNameS = type.strings.listLabel;

  // state

  // kind: "OBJECT" | "QUICK_TEXT"
  const [kind, setKind] = useState("OBJECT");
  const isQuickText = kind === "QUICK_TEXT";

  // pickedListingId: undefined = not picked yet (the selected listing, else
  // the first one), null = a new listing is created
  const [pickedListingId, setPickedListingId] = useState();
  const [newListingName, setNewListingName] = useState(defaultListingNameS);

  const defaultListing =
    listings.find((l) => l.id === selectedListingId) ?? listings[0] ?? null;
  const listing =
    pickedListingId === undefined
      ? defaultListing
      : (listings.find((l) => l.id === pickedListingId) ?? null);

  const parent =
    listing && parentBusinessObject?.listingId === listing.id
      ? parentBusinessObject
      : null;

  const form = useBusinessObjectFormState({ type, parentBusinessObject });
  const quickText = useBusinessObjectsQuickText({
    listing,
    enabled: isQuickText,
    hasColor,
  });

  // helpers

  const title = isQuickText
    ? `${type.strings.objectsLabel ?? type.strings.objectLabel} : ${quickTextS.toLowerCase()}`
    : parent
      ? `${type.strings.newChildPrefix} "${parent.label}"`
      : type.strings.newObject;

  const createDisabled = isQuickText
    ? !quickText.ready ||
      !quickText.diff.hasChanges ||
      quickText.diff.errors.length > 0
    : !form.canSubmit;

  // handlers

  function handleKindChange(e, nextKind) {
    // exclusive toggle: a click on the selected button sends null
    if (nextKind) setKind(nextKind);
  }

  // Listing the objects are saved in: without a picked listing, the new one
  // is created first (null when it failed).
  async function resolveTargetListing() {
    if (listing) return listing;
    return (
      (await createBusinessObjectListing({
        name: newListingName.trim() || defaultListingNameS,
        typeKey,
      })) ?? null
    );
  }

  async function handleCreate() {
    if (createDisabled) return;
    const targetListing = await resolveTargetListing();
    if (!targetListing) return;
    if (targetListing.id !== selectedListingId) {
      dispatch(setSelectedListingId(targetListing.id));
    }
    // show the objects panel, where the new objects land
    dispatch(setPopperHidden(false));
    if (leftPanelDocked && panelContentMode !== "OBJECTS") {
      dispatch(setViewerContentMode("OBJECTS"));
    }
    if (isQuickText) {
      await applyQuickText(quickText.diff, { listing: targetListing });
    } else {
      await createBusinessObject({
        listing: targetListing,
        parentId: parent?.id ?? null,
        ...form.getProps(),
      });
    }
    onClose();
  }

  // render

  return (
    <DialogGeneric
      open={open}
      onClose={onClose}
      width={isQuickText ? "720px" : "350px"}
    >
      <DialogTitle>{title}</DialogTitle>
      <SectionTargetListingInDialogCreateAnnotationTemplate
        label={targetS}
        listings={listings}
        listingId={listing?.id ?? null}
        onListingIdChange={setPickedListingId}
        newListingName={newListingName}
        onNewListingNameChange={setNewListingName}
        newListingPlaceholder={defaultListingNameS}
      />
      <Box sx={{ bgcolor: "background.default", width: 1 }}>
        <Box sx={{ px: 1, pt: 1 }}>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={kind}
            onChange={handleKindChange}
            sx={{
              bgcolor: "background.paper",
              "& .MuiToggleButton-root": { py: 0.5, textTransform: "none" },
            }}
          >
            <ToggleButton value="OBJECT">
              {type.strings.objectLabel}
            </ToggleButton>
            <ToggleButton value="QUICK_TEXT">{quickTextS}</ToggleButton>
          </ToggleButtonGroup>
        </Box>
        {isQuickText ? (
          <SectionQuickTextBusinessObjects
            quickText={quickText}
            type={type}
            hasColor={hasColor}
          />
        ) : (
          <Box sx={{ bgcolor: "background.paper", m: 1, p: 1.5, pt: 1 }}>
            <FormBusinessObjectFields form={form} onSubmit={handleCreate} />
          </Box>
        )}
      </Box>

      <ButtonInPanelV2
        onClick={handleCreate}
        label={isQuickText ? saveS : createS}
        variant="contained"
        disabled={createDisabled}
      />
    </DialogGeneric>
  );
}
