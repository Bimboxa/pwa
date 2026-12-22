import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  clearSelection,
  setSelectedItem,
} from "Features/selection/selectionSlice";
import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";
import { triggerListingsUpdate } from "Features/listings/listingsSlice";
import {
  setListingPropertiesTab,
  triggerBusinessObjectsUpdate,
} from "../businessObjectsSlice";

import useBusinessObjects from "../hooks/useBusinessObjects";
import useCanEditRecord from "App/hooks/useCanEditRecord";
import db from "App/db/db";

import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  List,
  ListItemButton,
  ListItemText,
  Typography,
  CircularProgress,
  IconButton,
  InputBase,
  MenuItem,
  Tab,
  Tabs,
  TextField,
} from "@mui/material";
import {
  ArrowBack as Back,
  AddLocationAlt,
  Add,
  CloudDownload,
  Delete,
} from "@mui/icons-material";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";
import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
import DialogCreateAnnotationTemplate from "Features/annotations/components/DialogCreateAnnotationTemplate";
import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import useDeleteAnnotationTemplate from "Features/annotations/hooks/useDeleteAnnotationTemplate";

import SectionBusinessObjectListingRankStyles from "./SectionBusinessObjectListingRankStyles";
import useLocationAnnotationTemplates from "../hooks/useLocationAnnotationTemplates";
import useBusinessObjectTypeOfListing from "../hooks/useBusinessObjectTypeOfListing";
import useScopeAnnotationTags from "../hooks/useScopeAnnotationTags";
import useSyncBusinessObjectsTagLinks from "../hooks/useSyncBusinessObjectsTagLinks";
import useSetListingSplitByAnnotationListing from "../hooks/useSetListingSplitByAnnotationListing";
import renumberBusinessObjectsService from "../services/renumberBusinessObjectsService";
import canLocateBusinessObjects from "../utils/canLocateBusinessObjects";
import allowsMultipleLocationAnnotations from "../utils/allowsMultipleLocationAnnotations";
import isBusinessObjectsTreeListing from "../utils/isBusinessObjectsTreeListing";
import { getTagLinks } from "../utils/tagLinks";
import useUpdateListingNotesAppConfig from "Features/notesApp/hooks/useUpdateListingNotesAppConfig";
import { setBooleanSetting } from "Features/notesApp/utils/notesAppListingSettings";
import getBusinessObjectTypeOfListing from "../utils/getBusinessObjectTypeOfListing";
import SectionPlanningAnnotationListings from "./SectionPlanningAnnotationListings";
import SectionLocationTemplateLibraries from "./SectionLocationTemplateLibraries";

import useNotesAppConfig from "Features/notesApp/hooks/useNotesAppConfig";
import useNotesAppScopeLink from "Features/notesApp/hooks/useNotesAppScopeLink";
import useSyncNotesAppListing from "Features/notesApp/hooks/useSyncNotesAppListing";
import { getNotesAppRemoteListingId } from "Features/notesApp/services/syncNotesAppListing";
import SectionNotesAppListingAdvanced from "Features/notesApp/components/SectionNotesAppListingAdvanced";
import PanelNotesAppListingConfig from "Features/notesApp/components/PanelNotesAppListingConfig";
import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import enableScopeModuleService from "Features/scopeConfig/services/enableScopeModuleService";
import BUSINESS_OBJECT_TYPES from "../data/businessObjectTypesCatalog";
import {
  getBusinessObjectsModuleKey,
  isBusinessObjectsModuleKey,
} from "../utils/businessObjectModuleKeys";

// QUANTITY shares the STANDARD fields: converting back and forth is lossless
// (a stored code is only hidden under QUANTITY).
const LISTING_TYPES = BUSINESS_OBJECT_TYPES.filter((type) =>
  [
    "STANDARD",
    "NOMENCLATURE",
    "PINNED_OBJECTS",
    "LOCATIONS",
    "QUANTITY",
  ].includes(type.key)
);

// Right-panel properties of a business-objects listing, reached with the back
// arrow of the object properties panel (selection: {type: "LISTING"}). Name
// edition, the "Renuméroter" action (tree numbering written into the
// objects' code), the
// "Localisation sur les plans" opt-in (listing.canLocateBusinessObjects) with
// its « Plusieurs annotations par plan » sub-option
// (listing.multipleLocationAnnotations, missing = type default) and, when
// the opt-in is on, the location templates: the listing's OWN
// annotationTemplates (« Gabarits spécifiques », created with the same
// "Nouveau gabarit" dialog as the Dessin popper and flagged
// isBusinessObjectAnnotation) and the « Bibliothèques » (annotation listings
// of the scope, listing.locationTemplateListingIds) — drawing one from the
// popper (business-object mode) creates the object's main annotation.
// Turning the option off hides the templates card only: templates and
// existing main annotations are kept. Types with quantities: the « Ventiler
// par liste d'annotations » option (listing.splitByAnnotationListing — the
// tree repeats its rows under each annotation listing feeding them). When the org has the Krnet
// integration the panel gets two tabs: "Général" (the cards above) and
// "Avancé" (the listing configuration synced with Krnet: fields, state
// models, codification, object preview — SectionNotesAppListingAdvanced);
// the sub-views that tab opens replace the whole panel until closed. A
// Krnet-linked listing gets a pull icon button in the header ("Récupérer"):
// every object of the remote list with notes, links, positions, shapes and
// the list configuration are fetched (useSyncNotesAppListing) — pull only.
export default function PanelBusinessObjectListingProperties({ listing }) {
  const dispatch = useDispatch();

  // strings

  const tabGeneralS = "Général";
  const tabAdvancedS = "Avancé";
  const nameS = "Nom de la liste";
  const typeS = "Type de liste";
  const numberingS = "Codes";
  const renumberS = "Renuméroter";
  const numberingCaptionS =
    "Écrit la numérotation de l'arborescence (1, 1.1, 1.2…) dans le code des ouvrages. Les codes existants sont remplacés.";
  const treeModeS = "Mode arbre (hiérarchie)";
  const splitByAnnotationListingS = "Ventiler par liste d'annotations";
  const splitByAnnotationListingCaptionS =
    "L'arborescence commence par une ligne par liste d'annotations liée, puis reprend les lignes sous chacune avec leurs quantités dans cette liste (affichage en liste).";
  const tagLinksS = "Relier depuis les tags";
  const tagLinksSyncS = "Mettre à jour les liens";
  const tagLinksCaptionS =
    "Relie par gabarit, pour chaque quantité configurée par tag, les gabarits du scope portant ses tags et leur applique la formule du tag. Aucun lien existant n'est retiré.";
  const canLocateS = "Localisation sur les plans";
  const canLocateCaptionS =
    "Les ouvrages peuvent être localisés sur les plans : dessiner un gabarit de localisation crée l'annotation principale de l'ouvrage. Les localisations existantes sont conservées.";
  const multipleS = "Plusieurs annotations par plan";
  const multipleCaptionS =
    "Chaque dessin de localisation ajoute une annotation principale sur le plan. Décoché : la nouvelle annotation remplace la précédente sur ce plan.";
  const locationS = "Gabarits de localisation";
  const locationCaptionS =
    "Les ouvrages sont localisés sur les plans avec ces gabarits : l'annotation dessinée devient l'annotation principale de l'ouvrage et porte son nom. Le dessin libre (outil D) localise aussi, sans gabarit.";
  const ownTemplatesS = "Gabarits spécifiques";
  const locationEmptyS = "Aucun gabarit spécifique.";
  const newTemplateS = "Nouveau gabarit";
  const deleteTemplateS = "Supprimer le gabarit";
  const cancelS = "Annuler";
  const deleteS = "Supprimer";

  // data

  // In a business-objects module this panel IS the module's default (the
  // empty selection re-arms the listing): no back arrow there. It only shows
  // where the listing was drilled into (scope module).
  const isModuleRoot = useSelector((s) =>
    isBusinessObjectsModuleKey(s.viewers.selectedViewerKey)
  );
  const { value: businessObjects } = useBusinessObjects({
    listingId: listing?.id,
  });
  const { guardEditRecord } = useCanEditRecord();
  const appConfig = useAppConfig();
  const notesAppConfig = useNotesAppConfig();
  const notesAppEnabled = notesAppConfig?.enabled === true;
  const notesAppName = notesAppConfig?.name ?? "Krnet";
  const configView = useSelector((s) => s.notesApp.listingConfigView);
  const propertiesTab = useSelector(
    (s) => s.businessObjects.listingPropertiesTab
  );

  const locationTemplates = useLocationAnnotationTemplates({ listing });
  const spriteImage = useAnnotationSpriteImage();
  const { deleteAnnotationTemplate, getAnnotationCount } =
    useDeleteAnnotationTemplate();

  // data — per-listing pull from Krnet (header icon button): the listing
  // must be mapped on a Krnet list and the scope linked to a Krnet project.
  // Pull only: nothing is sent to Krnet.
  const { link: notesAppLink, scope: notesAppScope } = useNotesAppScopeLink();
  const { syncListing, syncing: pulling } = useSyncNotesAppListing();
  const canPull =
    notesAppEnabled &&
    Boolean(notesAppLink?.projectId) &&
    Boolean(getNotesAppRemoteListingId({ listing, scope: notesAppScope }));
  const pullTitleS = `Récupérer les données de cette liste depuis ${notesAppName} (aucun envoi vers ${notesAppName})`;

  // state

  const [nameValue, setNameValue] = useState(null);
  const [openCreateTemplate, setOpenCreateTemplate] = useState(false);
  // {template, annotationCount} while the delete confirmation is open
  const [deleteTarget, setDeleteTarget] = useState(null);

  // helpers

  const isEditingName = nameValue !== null;
  const displayName = isEditingName ? nameValue : listing?.name || "";
  const listingType = useBusinessObjectTypeOfListing(listing);
  const titleS = listingType.strings.listLabel;
  // codes card / location opt-in: types carrying them only
  const hasCode = Boolean(listingType.features.code);
  const hasLocate = Boolean(listingType.features.locate);
  // "Relier depuis les tags": quantity-carrying types only (no templates
  // query for the others)
  const hasQuantities = Boolean(listingType.features.quantities);
  const hasHoursBudget = Boolean(listingType.features.hoursBudget);
  const scopeTags = useScopeAnnotationTags({
    annotationTemplates: hasQuantities ? undefined : [],
  });
  const syncTagLinks = useSyncBusinessObjectsTagLinks();
  const setSplitByAnnotationListing = useSetListingSplitByAnnotationListing();
  const [syncingTagLinks, setSyncingTagLinks] = useState(false);
  const tagLinkedObjectIds = (businessObjects ?? [])
    .filter((o) => getTagLinks(o).length > 0)
    .map((o) => o.id);
  const tagLinksCountS =
    tagLinkedObjectIds.length === 0
      ? "Aucune ligne configurée par tag"
      : `${tagLinkedObjectIds.length} ligne${
          tagLinkedObjectIds.length > 1 ? "s" : ""
        } configurée${tagLinkedObjectIds.length > 1 ? "s" : ""} par tag`;
  // Krnet "Mode arbre": tree (sub-objects, level navigation) or flat list
  const isTree = isBusinessObjectsTreeListing(listing);
  const updateNotesAppConfig = useUpdateListingNotesAppConfig(listing);
  const treeModeCaptionS = isTree
    ? `Les ${listingType.strings.objectsLabel.toLowerCase()} s'organisent en arborescence : sous-éléments, navigation par niveau. Décochez pour une liste simple, sans hiérarchie (réglage partagé avec Krnet).`
    : `Liste simple, sans hiérarchie. Cochez pour organiser les ${listingType.strings.objectsLabel.toLowerCase()} en arborescence : sous-éléments, navigation par niveau (réglage partagé avec Krnet).`;

  const objectsCount = businessObjects?.length ?? 0;
  const canLocate =
    Boolean(getBusinessObjectTypeOfListing(listing).features.locate) &&
    canLocateBusinessObjects(listing);
  const isMultiple = allowsMultipleLocationAnnotations(listing);
  // PLANNING listings only (type feature): the drawing lists feeding the
  // planning.
  const showAnnotationListings = Boolean(
    getBusinessObjectTypeOfListing(listing).features?.annotationListings
  );
  // stale stack of another listing = closed
  const configViewOpen =
    notesAppEnabled &&
    configView.listingId === listing?.id &&
    configView.stack.length > 0;
  const countS = `${objectsCount} ${listingType.strings.objectLabel.toLowerCase()}${
    objectsCount > 1 ? "s" : ""
  }`;
  // the Avancé tab only exists with the integration: a stale "ADVANCED"
  // falls back to Général
  const effectiveTab =
    notesAppEnabled && propertiesTab === "ADVANCED" ? "ADVANCED" : "GENERAL";

  // handlers

  function handleBack() {
    // Back from the listing properties empties the selection: the module's
    // default panel, like the baseMap group properties panel.
    dispatch(clearSelection());
    dispatch(setSelectedMenuItemKey("SELECTION_PROPERTIES"));
  }

  async function handlePull() {
    if (pulling || !listing) return;
    await syncListing(listing);
  }

  // handlers — location templates

  function handleOpenCreateTemplate() {
    if (!listing?.id || !guardEditRecord(listing)) return;
    setOpenCreateTemplate(true);
  }

  // Template row → its properties panel (label, colors, shape…), like the
  // "Gabarits" rows of the generic listing panel.
  function handleSelectTemplate(template) {
    dispatch(setSelectedItem({ id: template.id, type: "ANNOTATION_TEMPLATE" }));
    dispatch(setSelectedMenuItemKey("SELECTION_PROPERTIES"));
  }

  async function handleAskDeleteTemplate(e, template) {
    e.stopPropagation();
    if (!guardEditRecord(listing)) return;
    const annotationCount = await getAnnotationCount(template.id);
    setDeleteTarget({ template, annotationCount });
  }

  async function handleConfirmDeleteTemplate() {
    if (!deleteTarget) return;
    await deleteAnnotationTemplate(deleteTarget.template.id);
    setDeleteTarget(null);
  }

  async function handleRenumber() {
    if (!listing?.id || !guardEditRecord(listing)) return;
    await renumberBusinessObjectsService({ listingId: listing.id });
    dispatch(triggerBusinessObjectsUpdate());
  }

  async function handleTypeChange(e) {
    const businessObjectType = e.target.value;
    if (
      !listing?.id ||
      businessObjectType === listingType.key ||
      !LISTING_TYPES.some((type) => type.key === businessObjectType) ||
      !guardEditRecord(listing)
    )
      return;

    await enableScopeModuleService({
      scopeId: listing.scopeId,
      projectId: listing.projectId,
      moduleKey: getBusinessObjectsModuleKey(businessObjectType),
      appConfig,
    });
    await db.listings.update(listing.id, { businessObjectType });
    dispatch(triggerListingsUpdate());
  }

  function handleToggleTreeMode(e) {
    updateNotesAppConfig.updateSettings((s) =>
      setBooleanSetting(s, "treeMode", e.target.checked)
    );
  }

  function handleToggleSplitByAnnotationListing(e) {
    setSplitByAnnotationListing(listing, e.target.checked);
  }

  // "Style par rang": row style per tree rank (null = default display)
  async function handleRankStylesChange(rankStyles) {
    if (!listing?.id || !guardEditRecord(listing)) return;
    await db.listings.update(listing.id, { rankStyles });
    dispatch(triggerListingsUpdate());
  }

  async function handleSyncTagLinks() {
    setSyncingTagLinks(true);
    await syncTagLinks({
      businessObjectIds: tagLinkedObjectIds,
      annotationTemplates: scopeTags.annotationTemplates,
      hasHoursBudget,
    });
    setSyncingTagLinks(false);
  }

  async function handleToggleCanLocate(e) {
    if (!listing?.id || !guardEditRecord(listing)) return;
    await db.listings.update(listing.id, {
      canLocateBusinessObjects: e.target.checked,
    });
    dispatch(triggerListingsUpdate());
  }

  async function handleToggleMultiple(e) {
    if (!listing?.id || !guardEditRecord(listing)) return;
    await db.listings.update(listing.id, {
      multipleLocationAnnotations: e.target.checked,
    });
    dispatch(triggerListingsUpdate());
  }

  // handlers - name

  function handleNameFocus() {
    setNameValue(listing?.name || "");
  }

  async function handleNameBlur() {
    if (nameValue !== null && listing?.id && guardEditRecord(listing)) {
      await db.listings.update(listing.id, { name: nameValue });
      // the name is part of the Krnet configuration: stamp the local edit
      // so the sync conflict rule and the push selection see it
      if (listing.notesApp) {
        await db.listings.update(listing.id, {
          notesApp: {
            ...listing.notesApp,
            localUpdatedAt: new Date().toISOString(),
          },
        });
      }
    }
    setNameValue(null);
  }

  function handleNameKeyDown(e) {
    if (e.key === "Enter") {
      e.target.blur();
    } else if (e.key === "Escape") {
      setNameValue(null);
    }
  }

  // render

  // useListingById spreads an undefined record into a truthy `{entityModel}`
  // object, and reads are not filtered on deletedAt: guard on both.
  if (!listing?.id || listing.deletedAt) return null;

  if (configViewOpen) {
    return <PanelNotesAppListingConfig listing={listing} />;
  }

  return (
    <BoxFlexVStretch>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          p: 0.5,
          pl: 1,
        }}
      >
        {!isModuleRoot && (
          <IconButton onClick={handleBack}>
            <Back />
          </IconButton>
        )}
        <Box sx={{ ml: 1, flexGrow: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary">
            {titleS}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: "bold" }}>
            {listing.name || titleS}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {countS}
          </Typography>
        </Box>
        {canPull &&
          (pulling ? (
            <CircularProgress size={18} sx={{ mx: 1 }} />
          ) : (
            <IconButton
              size="small"
              onClick={handlePull}
              title={pullTitleS}
              sx={{ flexShrink: 0, mr: 0.5 }}
            >
              <CloudDownload />
            </IconButton>
          ))}
      </Box>

      {notesAppEnabled && (
        <Tabs
          value={effectiveTab}
          onChange={(_e, v) => dispatch(setListingPropertiesTab(v))}
          variant="fullWidth"
          sx={{
            minHeight: 36,
            borderBottom: "1px solid",
            borderColor: "divider",
            "& .MuiTab-root": { minHeight: 36 },
          }}
        >
          <Tab value="GENERAL" label={tabGeneralS} />
          <Tab value="ADVANCED" label={tabAdvancedS} />
        </Tabs>
      )}

      {effectiveTab === "ADVANCED" && (
        <SectionNotesAppListingAdvanced listing={listing} />
      )}

      {effectiveTab === "GENERAL" && (
        <BoxFlexVStretch sx={{ overflow: "auto", gap: 1, p: 1.5 }}>
          <WhiteSectionGeneric>
            <Box sx={{ p: 1 }}>
              <Typography variant="caption" color="text.secondary">
                {nameS}
              </Typography>
              <InputBase
                value={displayName}
                onChange={(e) => setNameValue(e.target.value)}
                onFocus={handleNameFocus}
                onBlur={handleNameBlur}
                onKeyDown={handleNameKeyDown}
                fullWidth
                sx={{ fontSize: "0.875rem" }}
              />
              <TextField
                select
                fullWidth
                size="small"
                label={typeS}
                value={listingType.key}
                onChange={handleTypeChange}
                sx={{ mt: 2 }}
              >
                {!LISTING_TYPES.some(
                  (type) => type.key === listingType.key
                ) && (
                  <MenuItem value={listingType.key} disabled>
                    {listingType.defaultLabel}
                  </MenuItem>
                )}
                {LISTING_TYPES.map((type) => (
                  <MenuItem key={type.key} value={type.key}>
                    {type.defaultLabel}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
          </WhiteSectionGeneric>

          {hasCode && (
            <WhiteSectionGeneric>
              <Box sx={{ p: 1 }}>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Typography variant="body2">{numberingS}</Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={handleRenumber}
                    disabled={Boolean(listing.notesApp) || objectsCount === 0}
                  >
                    {renumberS}
                  </Button>
                </Box>
                <Typography
                  variant="caption"
                  sx={{ display: "block", color: "text.secondary", mt: 0.5 }}
                >
                  {numberingCaptionS}
                </Typography>
              </Box>
            </WhiteSectionGeneric>
          )}

          <WhiteSectionGeneric>
            <Box sx={{ p: 1 }}>
              <FormControlLabel
                control={
                  <Checkbox
                    size="small"
                    checked={isTree}
                    onChange={handleToggleTreeMode}
                  />
                }
                label={<Typography variant="body2">{treeModeS}</Typography>}
                sx={{ ml: 0 }}
              />
              <Typography
                variant="caption"
                sx={{ display: "block", color: "text.secondary" }}
              >
                {treeModeCaptionS}
              </Typography>
            </Box>
          </WhiteSectionGeneric>

          {isTree && (
            <SectionBusinessObjectListingRankStyles
              listing={listing}
              onChange={handleRankStylesChange}
            />
          )}

          {hasQuantities && (
            <WhiteSectionGeneric>
              <Box sx={{ p: 1 }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={Boolean(listing.splitByAnnotationListing)}
                      onChange={handleToggleSplitByAnnotationListing}
                    />
                  }
                  label={
                    <Typography variant="body2">
                      {splitByAnnotationListingS}
                    </Typography>
                  }
                  sx={{ ml: 0 }}
                />
                <Typography
                  variant="caption"
                  sx={{ display: "block", color: "text.secondary" }}
                >
                  {splitByAnnotationListingCaptionS}
                </Typography>
              </Box>
            </WhiteSectionGeneric>
          )}

          {hasQuantities && (
            <WhiteSectionGeneric>
              <Box sx={{ p: 1 }}>
                <WhiteSectionTitle>{tagLinksS}</WhiteSectionTitle>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    mt: 0.5,
                  }}
                >
                  <Typography
                    variant="body2"
                    noWrap
                    sx={{ flex: 1, minWidth: 0 }}
                  >
                    {tagLinksCountS}
                  </Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    color="inherit"
                    disabled={
                      tagLinkedObjectIds.length === 0 || syncingTagLinks
                    }
                    onClick={handleSyncTagLinks}
                    sx={{ flexShrink: 0, textTransform: "none" }}
                  >
                    {tagLinksSyncS}
                  </Button>
                </Box>
                <Typography
                  variant="caption"
                  sx={{ display: "block", mt: 0.5, color: "text.secondary" }}
                >
                  {tagLinksCaptionS}
                </Typography>
              </Box>
            </WhiteSectionGeneric>
          )}

          {hasLocate && (
            <WhiteSectionGeneric>
              <Box sx={{ p: 1 }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={canLocate}
                      onChange={handleToggleCanLocate}
                    />
                  }
                  label={<Typography variant="body2">{canLocateS}</Typography>}
                  sx={{ ml: 0 }}
                />
                <Typography
                  variant="caption"
                  sx={{ display: "block", color: "text.secondary" }}
                >
                  {canLocateCaptionS}
                </Typography>
                {canLocate && (
                  <Box sx={{ mt: 1, ml: 2 }}>
                    <FormControlLabel
                      control={
                        <Checkbox
                          size="small"
                          checked={isMultiple}
                          onChange={handleToggleMultiple}
                        />
                      }
                      label={
                        <Typography variant="body2">{multipleS}</Typography>
                      }
                      sx={{ ml: 0 }}
                    />
                    <Typography
                      variant="caption"
                      sx={{ display: "block", color: "text.secondary" }}
                    >
                      {multipleCaptionS}
                    </Typography>
                  </Box>
                )}
              </Box>
            </WhiteSectionGeneric>
          )}

          {showAnnotationListings && <SectionPlanningAnnotationListings />}

          {canLocate && (
            <WhiteSectionGeneric>
              <Box
                sx={{ p: 1, display: "flex", flexDirection: "column", gap: 1 }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  <AddLocationAlt
                    sx={{ fontSize: 16, color: "text.secondary" }}
                  />
                  <Typography variant="body2">{locationS}</Typography>
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {locationCaptionS}
                </Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  {ownTemplatesS}
                </Typography>
                {locationTemplates.length === 0 ? (
                  <Typography variant="caption" color="text.disabled">
                    {locationEmptyS}
                  </Typography>
                ) : (
                  <List dense disablePadding sx={{ mx: -1 }}>
                    {locationTemplates.map((template) => (
                      <ListItemButton
                        key={template.id}
                        onClick={() => handleSelectTemplate(template)}
                        sx={{
                          py: 0.25,
                          "&:hover .location-template-delete": {
                            visibility: "visible",
                          },
                        }}
                      >
                        <Box
                          sx={{ mr: 1, display: "flex", alignItems: "center" }}
                        >
                          <AnnotationTemplateIcon
                            template={template}
                            size={20}
                            spriteImage={spriteImage}
                          />
                        </Box>
                        <ListItemText
                          primary={template.label || "Sans nom"}
                          slotProps={{
                            primary: { variant: "body2", noWrap: true },
                          }}
                        />
                        <IconButton
                          className="location-template-delete"
                          size="small"
                          title={deleteTemplateS}
                          onClick={(e) => handleAskDeleteTemplate(e, template)}
                          sx={{ visibility: "hidden" }}
                        >
                          <Delete sx={{ fontSize: 16 }} />
                        </IconButton>
                      </ListItemButton>
                    ))}
                  </List>
                )}
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<Add />}
                  onClick={handleOpenCreateTemplate}
                >
                  {newTemplateS}
                </Button>
                <SectionLocationTemplateLibraries listing={listing} />
              </Box>
            </WhiteSectionGeneric>
          )}
        </BoxFlexVStretch>
      )}

      {canLocate && openCreateTemplate && (
        <DialogCreateAnnotationTemplate
          open
          listingId={listing.id}
          templateDefaults={{ isBusinessObjectAnnotation: true }}
          onClose={() => setOpenCreateTemplate(false)}
        />
      )}

      {deleteTarget && (
        <Dialog
          open
          onClose={() => setDeleteTarget(null)}
          maxWidth="xs"
          fullWidth
        >
          <DialogTitle>
            {`Supprimer le gabarit "${deleteTarget.template.label || "Sans nom"}" ?`}
          </DialogTitle>
          <DialogContent>
            <Typography variant="body2" color="text.secondary">
              {deleteTarget.annotationCount > 0
                ? `${deleteTarget.annotationCount} annotation${
                    deleteTarget.annotationCount > 1 ? "s" : ""
                  } de localisation dessinée${
                    deleteTarget.annotationCount > 1 ? "s" : ""
                  } avec ce gabarit ${
                    deleteTarget.annotationCount > 1
                      ? "seront supprimées"
                      : "sera supprimée"
                  }.`
                : "Aucune annotation n'utilise ce gabarit."}
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDeleteTarget(null)}>{cancelS}</Button>
            <Button
              variant="contained"
              color="error"
              onClick={handleConfirmDeleteTemplate}
            >
              {deleteS}
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </BoxFlexVStretch>
  );
}
