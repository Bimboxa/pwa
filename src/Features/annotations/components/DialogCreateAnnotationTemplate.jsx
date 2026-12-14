import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setSelectedListingId } from "Features/listings/listingsSlice";
import {
  setPopperHidden,
  setViewerContentMode,
} from "Features/popperMapListings/popperMapListingsSlice";

import useCreateAnnotationTemplate from "../hooks/useCreateAnnotationTemplate";
import useAnnotationTemplateGroupActions from "../hooks/useAnnotationTemplateGroupActions";
import useAnnotationTemplateTargetListings from "../hooks/useAnnotationTemplateTargetListings";
import useAnnotationTemplatesQuickText from "../hooks/useAnnotationTemplatesQuickText";
import useApplyAnnotationTemplatesQuickText from "../hooks/useApplyAnnotationTemplatesQuickText";
import useCreateAnnotationListing from "Features/listings/hooks/useCreateAnnotationListing";
import useLogAppEvent from "Features/appLog/hooks/useLogAppEvent";

import FormAnnotationTemplateVariantBlock from "./FormAnnotationTemplateVariantBlock";
import SelectorAnnotationTemplateGroup from "./SelectorAnnotationTemplateGroup";
import SectionQuickTextAnnotationTemplates from "./SectionQuickTextAnnotationTemplates";
import SectionTargetListingInDialogCreateAnnotationTemplate from "./SectionTargetListingInDialogCreateAnnotationTemplate";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import DialogGeneric from "Features/layout/components/DialogGeneric";
import ButtonInPanelV2 from "Features/layout/components/ButtonInPanelV2";
import {
  FILL_FIELDS,
  STROKE_FIELDS,
} from "Features/form/utils/styleFieldGroups";

import {
  DialogTitle,
  Box,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import FieldTextV2 from "Features/form/components/FieldTextV2";
import { getDefaultsForShape } from "Features/annotations/constants/drawingShapeConfig";

// "Gabarit" / "Groupe" / "Saisie rapide" toggle at the top (opens on
// "Gabarit"): on "Groupe" the dialog creates an empty template group in the
// listing instead of a template — the form is reduced to the name. On "Saisie
// rapide" it creates / updates several templates at once from a multi-line
// text (SectionQuickTextAnnotationTemplates), in a wider dialog.
// templateDefaults: optional props merged into the initial draft (e.g. the
// isBusinessObjectAnnotation flag of a business-objects listing's templates,
// or the whole draft of « Annotation → Modèle »).
// onCreated: optional, called with the saved template (not for a group).
// withListingPicker (« Nouveau gabarit » command of the toolbar): a « À grouper dans »
// band on top tells where the template goes — `listingId` (the selected
// listing) with a selector to pick another annotation listing of the scope,
// or, without a usable `listingId`, a new listing named « Repérage » by
// default, created with the template. The target listing becomes the
// selected one, so the new template shows in the annotations panel.
// Whatever the caller, a creation brings back the annotations panel when it
// was hidden from the toolbar (popperMapListings.hidden), so the new template
// is seen; from the command, a panel left on its « Fonds de plan » side also
// returns to the annotations.
export default function DialogCreateAnnotationTemplate({
  open,
  onClose,
  listingId: listingIdProp,
  templateDefaults,
  onCreated,
  withListingPicker = false,
}) {
  const dispatch = useDispatch();

  // strings

  const defaultListingNameS = "Repérage";

  const createS = "Créer";
  const saveS = "Enregistrer";
  const quickTextS = "Saisie rapide";
  const templateS = "Gabarit";
  const groupS = "Groupe";
  const groupHelperS = "Un groupe rassemble des gabarits sous un même titre.";

  // data

  const createAnnotationTemplate = useCreateAnnotationTemplate();
  const { createGroup } = useAnnotationTemplateGroupActions();
  const logAppEvent = useLogAppEvent();
  const createAnnotationListing = useCreateAnnotationListing();
  const targetListings = useAnnotationTemplateTargetListings();
  const selectedListingId = useSelector((s) => s.listings.selectedListingId);
  const panelContentMode = useSelector(
    (s) => s.popperMapListings.viewerContentMode
  );

  // state

  const initialAnnotationTemplate = {
    drawingShape: "POLYGON",
    label: "",
    isFromAnnotation: true,
    ...getDefaultsForShape("POLYGON"),
    // color props locked by default: the template imposes them on annotations.
    // The stroke width (STROKE_WIDTH_FIELDS) stays unlocked on purpose.
    overrideFields: [...FILL_FIELDS, ...STROKE_FIELDS],
    ...(templateDefaults ?? {}),
  };

  const [tempAnnotationTemplate, setTempAnnotationTemplate] = useState(
    initialAnnotationTemplate
  );

  // kind: "TEMPLATE" | "GROUP" | "QUICK_TEXT"
  const [kind, setKind] = useState("TEMPLATE");
  const isGroup = kind === "GROUP";
  const isQuickText = kind === "QUICK_TEXT";

  // withListingPicker: the picked listing — null = a new listing is created
  // (`listingIdProp` is not a listing a template can be added to).
  const [pickedListingId, setPickedListingId] = useState(() =>
    targetListings.some((listing) => listing.id === listingIdProp)
      ? listingIdProp
      : null
  );
  const [newListingName, setNewListingName] = useState(defaultListingNameS);
  const listingId = withListingPicker ? pickedListingId : listingIdProp;

  const quickText = useAnnotationTemplatesQuickText({
    listingId,
    enabled: isQuickText,
  });
  const applyQuickText = useApplyAnnotationTemplatesQuickText();

  // helpers

  const title = isGroup
    ? "Nouveau groupe"
    : isQuickText
      ? "Gabarits : saisie rapide"
      : "Nouveau gabarit";

  // A group needs a listing to live in; the quick text also works for the
  // listing created with the templates (withListingPicker).
  const canCreateGroup = Boolean(listingId);
  const showKindToggle = canCreateGroup || withListingPicker;

  const createDisabled = isQuickText
    ? !quickText.ready ||
      !quickText.diff.hasChanges ||
      quickText.diff.errors.length > 0
    : !tempAnnotationTemplate?.label?.trim();

  // "Groupe" row under the label: an existing group of the listing, or a new
  // one (created with the template, which is its first member).
  const groupField = (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold" }} noWrap>
          {groupS}
        </Typography>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <SelectorAnnotationTemplateGroup
            value={tempAnnotationTemplate?.groupLabel}
            onChange={(groupLabel) =>
              handleChange({ ...tempAnnotationTemplate, groupLabel })
            }
            listingId={listingId}
          />
        </Box>
      </Box>
    </WhiteSectionGeneric>
  );

  // handlers

  function handleChange(annotationTemplate) {
    setTempAnnotationTemplate(annotationTemplate);
  }

  function handleKindChange(e, nextKind) {
    // exclusive toggle: a click on the selected button sends null
    if (nextKind) setKind(nextKind);
  }

  function handlePickedListingChange(nextListingId) {
    setPickedListingId(nextListingId);
    // no listing picked (a new one is created): no group to create in it
    if (!nextListingId && isGroup) setKind("TEMPLATE");
    // groups belong to a listing: the picked group does not follow
    setTempAnnotationTemplate((draft) => ({ ...draft, groupLabel: "" }));
  }

  // Listing the template / group is saved in: with the picker and no listing
  // picked, the new listing is created first (null when it failed).
  async function resolveTargetListingId() {
    if (!withListingPicker || listingId) return listingId;
    const listing = await createAnnotationListing({
      name: newListingName.trim() || defaultListingNameS,
    });
    return listing?.id ?? null;
  }

  function handleClose() {
    setTempAnnotationTemplate(null);
    onClose();
  }

  async function handleCreate() {
    const targetListingId = await resolveTargetListingId();
    if (withListingPicker) {
      if (!targetListingId) return;
      if (targetListingId !== selectedListingId) {
        dispatch(setSelectedListingId(targetListingId));
      }
    }
    // show the annotations panel, where the new template / group lands
    dispatch(setPopperHidden(false));
    if (withListingPicker && panelContentMode === "BASE_MAPS") {
      dispatch(setViewerContentMode("ANNOTATIONS"));
    }
    if (isGroup) {
      await createGroup(targetListingId, tempAnnotationTemplate?.label);
      onClose();
      return;
    }
    if (isQuickText) {
      const createdTemplates = await applyQuickText(quickText.diff, {
        listingId: targetListingId,
      });
      createdTemplates.forEach((template) =>
        logAppEvent("ANNOTATION_TEMPLATE_CREATED", { name: template.label })
      );
      onClose();
      return;
    }
    const createdTemplate = await createAnnotationTemplate(
      tempAnnotationTemplate,
      { listingId: targetListingId }
    );
    logAppEvent("ANNOTATION_TEMPLATE_CREATED", {
      name: tempAnnotationTemplate?.label,
    });
    if (createdTemplate) await onCreated?.(createdTemplate);
    onClose();
  }

  return (
    <DialogGeneric
      open={open}
      onClose={onClose}
      width={isQuickText ? "720px" : "350px"}
    >
      <DialogTitle>{title}</DialogTitle>
      {withListingPicker && (
        <SectionTargetListingInDialogCreateAnnotationTemplate
          listings={targetListings}
          listingId={listingId}
          onListingIdChange={handlePickedListingChange}
          newListingName={newListingName}
          onNewListingNameChange={setNewListingName}
          newListingPlaceholder={defaultListingNameS}
        />
      )}
      <Box sx={{ bgcolor: "background.default", width: 1 }}>
        {/* Gabarit / Groupe / Saisie rapide */}
        {showKindToggle && (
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
              <ToggleButton value="TEMPLATE">{templateS}</ToggleButton>
              {canCreateGroup && (
                <ToggleButton value="GROUP">{groupS}</ToggleButton>
              )}
              <ToggleButton value="QUICK_TEXT">{quickTextS}</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        )}
        {isGroup ? (
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              gap: 1,
              width: 1,
              p: 1,
            }}
          >
            <FieldTextV2
              label="Libellé"
              value={tempAnnotationTemplate?.label ?? ""}
              onChange={(label) =>
                handleChange({ ...tempAnnotationTemplate, label })
              }
              options={{
                fullWidth: true,
                placeholder: "Nom du groupe",
                showAsField: true,
                autoFocus: true,
              }}
            />
            <Typography variant="caption" color="text.secondary">
              {groupHelperS}
            </Typography>
          </Box>
        ) : isQuickText ? (
          <SectionQuickTextAnnotationTemplates
            quickText={quickText}
            hasExistingTemplates={quickText.templates.length > 0}
          />
        ) : (
          <FormAnnotationTemplateVariantBlock
            annotationTemplate={tempAnnotationTemplate}
            onChange={handleChange}
            compact
            slotAfterLabel={listingId ? groupField : null}
          />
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
