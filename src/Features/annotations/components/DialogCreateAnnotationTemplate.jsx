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
import useAnnotationTemplates from "../hooks/useAnnotationTemplates";
import useAnnotationTemplateGroups from "../hooks/useAnnotationTemplateGroups";
import useAnnotationTemplatesQuickText from "../hooks/useAnnotationTemplatesQuickText";
import useApplyAnnotationTemplatesQuickText from "../hooks/useApplyAnnotationTemplatesQuickText";
import useAnnotationTemplatesLibraries from "../hooks/useAnnotationTemplatesLibraries";
import useCreateAnnotationTemplatesFromLibrary from "../hooks/useCreateAnnotationTemplatesFromLibrary";
import useCreateAnnotationListing from "Features/listings/hooks/useCreateAnnotationListing";
import useLogAppEvent from "Features/appLog/hooks/useLogAppEvent";

import FormAnnotationTemplateVariantBlock from "./FormAnnotationTemplateVariantBlock";
import SelectorAnnotationTemplateGroup from "./SelectorAnnotationTemplateGroup";
import SectionQuickTextAnnotationTemplates from "./SectionQuickTextAnnotationTemplates";
import SectionLibraryAnnotationTemplates from "./SectionLibraryAnnotationTemplates";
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
import { getDefaultsForShape } from "Features/annotations/constants/drawingShapeConfig";

import normalizeGroupLabel from "../utils/normalizeGroupLabel";

// "Gabarit" / "Saisie rapide" / "Bibliothèque" toggle at the top (opens on
// `initialKind`, "Gabarit" by default). On "Saisie rapide" the dialog creates
// / updates several templates at once from a multi-line text
// (SectionQuickTextAnnotationTemplates), in a wider dialog. On "Bibliothèque"
// templates of the org's libraries and of the favorite listings are ticked
// one by one (SectionLibraryAnnotationTemplates) and appended to the listing,
// with their groups.
// Empty group: on "Gabarit", a new group picked in the "Groupe" row while the
// label is left empty turns the button into « Créer le groupe » — the group
// is added to the listing without any template.
// initialKind: "TEMPLATE" (default) | "QUICK_TEXT" — the tab the dialog opens
// on (« Nouveau gabarit » opens on the quick text from its N hotkey).
// templateDefaults: optional props merged into the initial draft (e.g. the
// isBusinessObjectAnnotation flag of a business-objects listing's templates,
// or the whole draft of « Annotation → Modèle »).
// onCreated: optional, called with the saved template (not for a group, nor
// for templates added from a library).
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
  initialKind = "TEMPLATE",
}) {
  const dispatch = useDispatch();

  // strings

  const defaultListingNameS = "Repérage";

  const createS = "Créer";
  const createGroupS = "Créer le groupe";
  const saveS = "Enregistrer";
  const quickTextS = "Saisie rapide";
  const libraryS = "Bibliothèque";
  const addS = "Ajouter";
  const templateS = "Gabarit";
  const groupS = "Groupe";

  // data

  const createAnnotationTemplate = useCreateAnnotationTemplate();
  const { createGroup } = useAnnotationTemplateGroupActions();
  const logAppEvent = useLogAppEvent();
  const createAnnotationListing = useCreateAnnotationListing();
  const targetListings = useAnnotationTemplateTargetListings();
  const selectedListingId = useSelector((s) => s.listings.selectedListingId);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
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

  // kind: "TEMPLATE" | "QUICK_TEXT" | "LIBRARY"
  const [kind, setKind] = useState(
    initialKind === "QUICK_TEXT" ? "QUICK_TEXT" : "TEMPLATE"
  );
  const isQuickText = kind === "QUICK_TEXT";
  const isLibrary = kind === "LIBRARY";

  // "Bibliothèque": shown library + ticked library templates (ids)
  const [libraryKey, setLibraryKey] = useState(null);
  const [librarySelection, setLibrarySelection] = useState([]);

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

  const libraries = useAnnotationTemplatesLibraries();
  const createAnnotationTemplatesFromLibrary =
    useCreateAnnotationTemplatesFromLibrary();

  // groups of the target listing: its templates' groups + its empty groups
  const listingTemplates = useAnnotationTemplates(
    listingId ? { filterByListingId: listingId } : undefined
  );
  const listingGroups = useAnnotationTemplateGroups(listingId);

  // helpers

  const title = isQuickText
    ? "Gabarits : saisie rapide"
    : isLibrary
      ? "Gabarits : bibliothèque"
      : "Nouveau gabarit";

  // The quick text and the library need a listing, or the one created with
  // the templates (withListingPicker).
  const showKindToggle = Boolean(listingId) || withListingPicker;

  // Empty group: only a new group is filled in (no template label) — the
  // button creates the group alone. A group needs a listing to live in.
  const hasLabel = Boolean(tempAnnotationTemplate?.label?.trim());
  const groupKey = normalizeGroupLabel(tempAnnotationTemplate?.groupLabel);
  const isNewGroup =
    Boolean(listingId) &&
    Boolean(groupKey) &&
    ![
      ...(listingTemplates ?? []).map((template) => template?.groupLabel),
      ...(listingGroups ?? []).map((group) => group?.label),
    ].some((label) => normalizeGroupLabel(label) === groupKey);
  const isGroupOnly = !isQuickText && !isLibrary && !hasLabel && isNewGroup;

  // in the libraries' order (by name), then in each library's own order
  const selectedLibraryTemplates = libraries
    .flatMap((library) => library.templates)
    .filter((template) => librarySelection.includes(template.id));

  const createDisabled = isLibrary
    ? selectedLibraryTemplates.length === 0
    : isQuickText
      ? !quickText.ready ||
        !quickText.diff.hasChanges ||
        quickText.diff.errors.length > 0
      : !hasLabel && !isGroupOnly;

  const createLabel = isLibrary
    ? `${addS} (${selectedLibraryTemplates.length})`
    : isQuickText
      ? saveS
      : isGroupOnly
        ? createGroupS
        : createS;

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
    if (isGroupOnly) {
      await createGroup(targetListingId, tempAnnotationTemplate?.groupLabel);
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
    if (isLibrary) {
      // appended after the listing's templates, in the libraries' order
      const lastOrderIndex = (listingTemplates ?? [])
        .filter((template) => template?.listingId === targetListingId)
        .map((template) => template?.orderIndex)
        .filter(Boolean)
        .sort()
        .at(-1);
      // the ids of the list are only selection keys: the hook mints its own
      const templates = selectedLibraryTemplates;
      await createAnnotationTemplatesFromLibrary(templates, {
        listingId: targetListingId,
        projectId,
        afterOrderIndex: lastOrderIndex ?? null,
      });
      templates.forEach((template) =>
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
      width={isQuickText ? "790px" : isLibrary ? "420px" : "350px"}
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
        {/* Gabarit / Saisie rapide / Bibliothèque */}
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
              <ToggleButton value="QUICK_TEXT">{quickTextS}</ToggleButton>
              <ToggleButton value="LIBRARY">{libraryS}</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        )}
        {isLibrary ? (
          <SectionLibraryAnnotationTemplates
            libraries={libraries}
            libraryKey={libraryKey}
            onLibraryKeyChange={setLibraryKey}
            selection={librarySelection}
            onSelectionChange={setLibrarySelection}
          />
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
        label={createLabel}
        variant="contained"
        disabled={createDisabled}
      />
    </DialogGeneric>
  );
}
