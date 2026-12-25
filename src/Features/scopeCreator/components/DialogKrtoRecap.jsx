import { useEffect, useState } from "react";

import {
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  IconButton,
  MenuItem,
  Select,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import InsertDriveFileOutlinedIcon from "@mui/icons-material/InsertDriveFileOutlined";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";

import useScopeWording from "Features/scopes/hooks/useScopeWording";
import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useIsMobile from "Features/layout/hooks/useIsMobile";
import useIsLandscape from "Features/layout/hooks/useIsLandscape";
import useDataImageUrl from "Features/appConfig/hooks/useDataImageUrl";
import useProjectBaseMapListings from "Features/baseMaps/hooks/useProjectBaseMapListings";
import useSourceScopeTemplateLibraries from "../hooks/useSourceScopeTemplateLibraries";

import usePluginLibraries from "Features/plugins/hooks/usePluginLibraries";

import SectionKrtoPreview from "./SectionKrtoPreview";
import SectionKrtoSource from "./SectionKrtoSource";
import SectionPromptIaRequest from "./SectionPromptIaRequest";
import SectionPromptIaResult from "./SectionPromptIaResult";
import DialogCreateListing from "Features/listings/components/DialogCreateListing";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import InputBaseBand from "Features/layout/components/InputBaseBand";
import hatchedIllustrationSx from "../utils/hatchedIllustrationSx";
import getPageLabel from "../utils/getPageLabel";
import isVoidKrtoConfiguration from "../utils/isVoidKrtoConfiguration";
import resolveCarnetDetailLibraryKeys from "../services/resolveCarnetDetailLibraryKeys";
import resolveBaseMapPages, {
  matchExistingListing,
} from "../utils/resolveBaseMapPages";
import { GENERIC_BASE_MAP_LISTING_NAME } from "../utils/genericBaseMapListing";

/*
 * Recap modal of the Krto about to be created. Left column: the form (name +
 * the configuration tags as read-only chips), the baseMap listings (the
 * project's — toggled with an eye — then the new ones — renamed inline and
 * removable), the configuration pages to create — each
 * with a target dossier select — the
 * optional modules and the create button. Right: the annotation templates
 * panel and the configuration's illustration (loaded lazily).
 *
 * Void configuration (`isVoid` tag, or the built-in "vide" card — see
 * utils/isVoidKrtoConfiguration): a narrow dialog with the name and the
 * optional modules only. The project's dossiers are all hidden for the
 * scope, which gets its own dossier (resolved by useCreateScopeFromPreset).
 */
export default function DialogKrtoRecap({
  open,
  onClose,
  // closes the whole creator (recap + configurations page)
  onCloseAll,
  configuration,
  projectId,
  nameField,
  options,
  onOptionsChange,
  extraBaseMapListings,
  onExtraBaseMapListingsChange,
  excludedLibraryKeys,
  onExcludedLibraryKeysChange,
  removedPageKeys,
  onRemovedPageKeysChange,
  removedListingNames,
  onRemovedListingNamesChange,
  renamedListingNames,
  onRenamedListingNamesChange,
  baseMapPageTargets,
  onBaseMapPageTargetsChange,
  extraAnnotationListings,
  onExtraAnnotationListingsChange,
  extraLibraryKeys,
  onExtraLibraryKeysChange,
  hiddenExistingListingIds,
  onHiddenExistingListingIdsChange,
  sourceScope,
  onSourceScopeChange,
  onSourceReadyChange,
  // Prompt IA configuration (configuration.kind === "PROMPT_IA"): the parsed
  // output of the zip dropped in the recap (null until loaded), the Krto
  // name (zip title) and the import progress while creating.
  promptIaOutput,
  onPromptIaOutputChange,
  scopeName,
  creationProgress,
  onCreate,
  isCreating,
  canCreate,
}) {
  // phone: full screen; in portrait, the form alone
  const isMobile = useIsMobile();
  const isLandscape = useIsLandscape();
  const stacked = isMobile && !isLandscape;

  // state — "Nouvelle liste" dialog (deferred mode)

  const [createListingOpen, setCreateListingOpen] = useState(false);

  // strings

  const scopeW = useScopeWording();
  const overlineS = "Configuration initiale";
  const changeConfigS = "Changer de configuration";
  const closeS = "Fermer";
  const modulesS = "Modules";
  const dpgfS = "DPGF";
  const dpgfCaptionS =
    "Active le module Ouvrages avec une première liste « DPGF ».";
  const quantitiesS = "Quantités";
  const quantitiesCaptionS = "Active le module Quantités.";
  const phasesS = "Phases";
  const phasesCaptionS =
    "Active le module Phasage avec un premier phasage — les phases des travaux.";
  const carnetDetailS = "Carnet de détail";
  const carnetDetailCaptionS =
    "Folios de détails liés aux repères — active le module Carnet de plans et l'outil Ressources.";
  const portfolioS = "Carnet de plans";
  const portfolioCaptionS =
    "Active le module Carnet de plans (portfolio de pages).";
  const commentsS = "Infos";
  const commentsCaptionS = `Active le module Infos avec une première liste — des infos qui guident la lecture ${scopeW.ofThe}.`;
  const baseMapsS = "Fonds de plan";
  const addS = "Ajouter un dossier";
  const createdSectionS = "Nouveaux dossiers";
  const projectSectionS = "Dossiers existants";
  const pagesSectionS = "Fonds de plan à créer";
  const noFolderS = "Aucun dossier";
  const newListingPlaceholderS = "Nom du dossier";
  const createS = scopeW.createAction;
  const hotkeyTooltipS = "Appuyez sur C pour créer";
  const noProjectS = "Sélectionnez d'abord un projet dans le tableau de bord.";
  const promptIaHelperS =
    "Listes et gabarits renvoyés par l'IA — ajustables après création.";
  const krtoZipHelperS =
    "Listes et gabarits contenus dans le zip — repris tels quels.";
  const promptIaEmptyS = "Déposez un zip pour prévisualiser les gabarits.";

  // data

  const appConfig = useAppConfig();
  const existingBaseMapListings = useProjectBaseMapListings({
    projectId,
    includeDisabled: true,
  });

  // the configuration's illustration — resolved only once the recap is open
  const { url: recapImageUrl, loading: recapImageLoading } = useDataImageUrl({
    orgaCode: appConfig?.orgaCode,
    relativePath: configuration?.recapImagePath,
    enabled: open,
  });

  // helpers — title

  const scopeS = appConfig?.strings?.scope?.nameSingular ?? "Dossier";
  const titleS =
    configuration?.name ??
    appConfig?.strings?.scope?.newEmpty ??
    `${scopeS} vide`;
  // helpers — « Krto source »: shown for configurations declaring
  // sourceConfigurationKeys (suggested scopes) or `sourceScope.enabled`;
  // `sourceScope.required` moves it first and gates the creation.

  const sourceConfigurationKeys = configuration?.sourceConfigurationKeys ?? [];
  const sourceRequired = Boolean(configuration?.sourceScope?.required);
  const hasSourceSection =
    sourceConfigurationKeys.length > 0 ||
    Boolean(configuration?.sourceScope?.enabled) ||
    sourceRequired;
  // templates of the ticked source listings, previewed in the right panel
  const sourceLibraries = useSourceScopeTemplateLibraries(
    hasSourceSection ? sourceScope : null
  );
  const sourceS = appConfig?.strings?.scope?.source ?? `${scopeS} source`;

  // helpers — configuration tags (ouvrage + usage keyword families)

  const tags = [
    ...new Set([
      ...(configuration?.keywords?.ouvrage ?? []),
      ...(configuration?.keywords?.type ?? []),
    ]),
  ];

  // modules togglable at creation — the ones the configuration declares
  // optional (generic scope: Quantités, Phases, Carnet de détail, Infos)
  const optionalModules = configuration
    ? (configuration.optionalModules ?? [])
    : ["QUANTITY", "PHASING", "CARNET_DETAIL", "COMMENTS"];

  // Prompt IA configuration: the base maps / source sections give way to the
  // dropped-zip card (left), the illustration to the request card (right:
  // description, attachments, zip for the chat), the templates panel
  // previews the AI's answer.
  const isPromptIa = configuration?.kind === "PROMPT_IA";
  // …and the dropped zip may be the zip of an existing Krto instead of the
  // AI chat's answer: it is loaded as is, with its own configuration — the
  // module options of the card do not apply.
  const isKrtoZip = isPromptIa && promptIaOutput?.kind === "KRTO";

  // void configuration: simplified recap (name + modules)
  const isVoid = !isPromptIa && isVoidKrtoConfiguration(configuration);

  // helpers — annotation libraries (+ the Carnet de détail option's library,
  // DIVERS, unless the configuration already provides a DETAIL template)

  const libraryKeys = [
    ...(configuration?.annotations?.libraryKeys ?? []),
    ...resolveCarnetDetailLibraryKeys({
      carnetDetail: options?.carnetDetail,
      configuration,
      appConfig,
    }),
    ...(extraLibraryKeys ?? []),
  ];
  const libraries = [...new Set(libraryKeys)]
    .filter((key) => !(excludedLibraryKeys ?? []).includes(key))
    .map((key) => {
      const presetListing = appConfig?.presetListingsObject?.[key];
      return {
        key,
        name: presetListing?.name ?? key,
        templates: presetListing?.annotationTemplatesLibrary ?? [],
      };
    });
  // Prompt IA: the listings / templates returned by the AI (raw parsed
  // templates: AnnotationTemplateIcon falls back on their `type`)
  const promptIaLibraries = isKrtoZip
    ? (promptIaOutput.summary?.libraries ?? [])
    : (promptIaOutput?.data?.scopes ?? [])
        .flatMap((s) => s.listings ?? [])
        .map((l) => ({
          key: l.id,
          name: l.name,
          templates: l.annotationTemplates ?? [],
        }));
  const previewLibraries = isPromptIa ? promptIaLibraries : libraries;
  // Listings brought by the plugins the configuration enables
  // (Features/plugins): created by the plugin itself at first opening.
  const pluginLibraries = usePluginLibraries(
    configuration?.scopeConfig?.enabledPluginModuleKeys
  );

  // helpers — baseMap listings: existing project listings (visibility eyes,
  // per-scope baseMapsSettings.disabledListingIds) vs new listings declared
  // by the configuration (removable by name) or added by the user.

  const existingListings = existingBaseMapListings ?? [];

  // generic ("vide") scope: the project listings are hidden by default (see
  // the eyes init below), so the generic dossier is always proposed
  const configListingRows = configuration?.baseMaps?.listings?.length
    ? configuration.baseMaps.listings
    : isVoid
      ? [{ name: GENERIC_BASE_MAP_LISTING_NAME, items: [] }]
      : [];

  // disableExistingListings (always on for a void configuration): the
  // configuration brings its own dossiers, never matched with a project
  // listing of the same name
  const neverReuseExisting =
    isVoid || Boolean(configuration?.baseMaps?.disableExistingListings);
  function findExistingListing(listingConfig) {
    if (neverReuseExisting) return null;
    return matchExistingListing(listingConfig, existingListings);
  }

  const _removedListingNames = removedListingNames ?? [];
  const _renamedListingNames = renamedListingNames ?? {};

  const extraListings = extraBaseMapListings ?? [];

  // visibility eyes init — the configuration's disableExistingListings flag
  // (always on for a void configuration, whose recap shows no eyes: the
  // creation hook then hides every project listing) hides the existing
  // listings it does not reuse; the user then toggles.
  // Reads the unfiltered configListingRows on purpose (removed dossiers are
  // unmatched by construction, so they never count as reused).
  useEffect(() => {
    if (!open || isPromptIa) return;
    if (hiddenExistingListingIds != null) return;
    const reusedIds = existingListings
      .filter((l) =>
        configListingRows.find((c) => findExistingListing(c) === l)
      )
      .map((l) => l.id);
    const hideExisting = neverReuseExisting;
    const initial = hideExisting
      ? existingListings
          .filter((l) => !reusedIds.includes(l.id))
          .map((l) => l.id)
      : [];
    onHiddenExistingListingIdsChange(initial);
  }, [
    open,
    hiddenExistingListingIds,
    configuration?.key,
    existingListings.length,
  ]);

  // pages (configuration baseMap items) to create and the dossiers they can
  // land in — shared resolution with useCreateScopeFromPreset
  const { folders, pages } = resolveBaseMapPages({
    listingConfigs: configListingRows,
    existingListings,
    removedListingNames: _removedListingNames,
    removedPageKeys,
    extraBaseMapListings: extraListings,
    hiddenExistingListingIds,
    pageTargets: baseMapPageTargets,
    renamedListingNames: _renamedListingNames,
    disableExistingListings: neverReuseExisting,
  });
  // declared dossiers that will be created (not matched, not removed, not a
  // dropped fallback) — renamed inline, keyed by their declared name
  const newListingRows = folders.filter((f) => f.kind === "new" && f.declared);
  const folderOptions = [
    ...folders.filter((f) => f.kind === "new"),
    ...folders.filter((f) => f.kind === "existing"),
  ];

  // handlers

  function handleToggleListingVisibility(listingId) {
    const current = hiddenExistingListingIds ?? [];
    const next = current.includes(listingId)
      ? current.filter((id) => id !== listingId)
      : [...current, listingId];
    onHiddenExistingListingIdsChange(next);
  }

  function handleRemoveNewListing(originalName) {
    onRemovedListingNamesChange([..._removedListingNames, originalName]);
  }

  function handleRenameNewListing(originalName, value) {
    onRenamedListingNamesChange({
      ..._renamedListingNames,
      [originalName]: value,
    });
  }

  function handleRemovePage(pageKey) {
    onRemovedPageKeysChange([...(removedPageKeys ?? []), pageKey]);
  }

  function handlePageTargetChange(pageKey, targetKey) {
    onBaseMapPageTargetsChange({
      ...(baseMapPageTargets ?? {}),
      [pageKey]: targetKey,
    });
  }

  function handleAddListing() {
    onExtraBaseMapListingsChange([...extraListings, { name: "" }]);
  }

  function handleExtraListingNameChange(index, value) {
    const next = extraListings.map((l, i) =>
      i === index ? { ...l, name: value } : l
    );
    onExtraBaseMapListingsChange(next);
  }

  function handleRemoveExtraListing(index) {
    onExtraBaseMapListingsChange(extraListings.filter((l, i) => i !== index));
  }

  // render

  // sub-section caption, with an optional action node right after the label
  function renderSubSectionTitle(label, { mt = 0, action = null } = {}) {
    return (
      <Box
        sx={{ display: "flex", alignItems: "center", gap: 0.5, mt, mb: 0.5 }}
      >
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
            textTransform: "uppercase",
            letterSpacing: "0.1em",
          }}
        >
          {label}
        </Typography>
        {action}
      </Box>
    );
  }

  // a page to create: name + format, the target dossier select, removable
  function renderPageRow(page) {
    return (
      <Box
        key={page.pageKey}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          py: 0.25,
        }}
      >
        {page.type === "PDF_PAGE" ? (
          <PictureAsPdfOutlinedIcon
            sx={{ fontSize: 14, color: "text.secondary", flexShrink: 0 }}
          />
        ) : (
          <InsertDriveFileOutlinedIcon
            sx={{ fontSize: 14, color: "text.secondary", flexShrink: 0 }}
          />
        )}
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="body2" noWrap>
            {page.name}
          </Typography>
          <Typography
            variant="caption"
            noWrap
            sx={{ display: "block", color: "text.secondary" }}
          >
            {getPageLabel(page)}
          </Typography>
        </Box>
        <Select
          size="small"
          variant="standard"
          disableUnderline
          displayEmpty
          value={page.targetKey ?? ""}
          onChange={(e) => handlePageTargetChange(page.pageKey, e.target.value)}
          disabled={folderOptions.length === 0}
          renderValue={(value) => {
            const folder = folderOptions.find((f) => f.targetKey === value);
            return (
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  minWidth: 0,
                }}
              >
                <FolderOutlinedIcon
                  sx={{ fontSize: 14, color: "text.secondary", flexShrink: 0 }}
                />
                <Typography variant="body2" noWrap sx={{ fontSize: 13 }}>
                  {folder?.name ?? noFolderS}
                </Typography>
              </Box>
            );
          }}
          sx={{ minWidth: 120, maxWidth: 150, fontSize: 13, flexShrink: 0 }}
        >
          {folderOptions.map((folder) => (
            <MenuItem
              key={folder.targetKey}
              value={folder.targetKey}
              dense
              sx={{ gap: 0.75 }}
            >
              <FolderOutlinedIcon
                sx={{ fontSize: 14, color: "text.secondary", flexShrink: 0 }}
              />
              <Typography variant="body2" noWrap>
                {folder.name}
              </Typography>
            </MenuItem>
          ))}
        </Select>
        <IconButton
          size="small"
          onClick={() => handleRemovePage(page.pageKey)}
          sx={{ color: "text.secondary", p: 0.25 }}
        >
          <CloseIcon sx={{ fontSize: 14 }} />
        </IconButton>
      </Box>
    );
  }

  function renderModuleRow({ key, label, caption }) {
    const checked = Boolean(options?.[key]);
    return (
      <Box key={key} sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
        <Checkbox
          size="small"
          color="secondary"
          checked={checked}
          onChange={() => onOptionsChange({ ...options, [key]: !checked })}
          sx={{ p: 0.5 }}
        />
        <Typography variant="body2" sx={{ flexGrow: 1 }}>
          {label}
        </Typography>
        <Tooltip title={caption}>
          <IconButton size="small" sx={{ color: "text.secondary" }}>
            <InfoOutlinedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      </Box>
    );
  }

  const sectionCardSx = {
    border: "1px solid",
    borderColor: "divider",
    borderRadius: 2,
    bgcolor: "background.paper",
    p: 1.5,
  };

  // "+" next to the "Nouveaux dossiers" caption — always reachable, even
  // when no new dossier is listed yet
  const addListingButton = (
    <Tooltip title={addS}>
      <IconButton
        size="small"
        onClick={handleAddListing}
        sx={{ p: 0.25, color: "secondary.main" }}
      >
        <AddIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Tooltip>
  );

  // "Fonds de plan" section — the project's dossiers (visibility eye), the
  // new dossiers (renamed inline, removable), then the pages to create with
  // their target dossier.
  const baseMapsSectionNode = (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
      <Typography variant="body1" sx={{ fontWeight: 700 }}>
        {baseMapsS}
      </Typography>

      <Box sx={sectionCardSx}>
        {existingListings.length > 0 && renderSubSectionTitle(projectSectionS)}
        {existingListings.map((listing) => {
          const hidden = (hiddenExistingListingIds ?? []).includes(listing.id);
          return (
            <Box
              key={listing.id}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                py: 0.25,
              }}
            >
              <FolderOutlinedIcon
                sx={{ fontSize: 16, color: "text.secondary", flexShrink: 0 }}
              />
              <Typography
                variant="body2"
                noWrap
                sx={{
                  flexGrow: 1,
                  color: hidden ? "text.disabled" : "text.primary",
                }}
              >
                {listing.name}
              </Typography>
              <IconButton
                size="small"
                onClick={() => handleToggleListingVisibility(listing.id)}
                sx={{
                  p: 0.25,
                  color: hidden ? "text.disabled" : "secondary.main",
                }}
              >
                {hidden ? (
                  <VisibilityOffOutlinedIcon sx={{ fontSize: 16 }} />
                ) : (
                  <VisibilityOutlinedIcon sx={{ fontSize: 16 }} />
                )}
              </IconButton>
            </Box>
          );
        })}

        {renderSubSectionTitle(createdSectionS, {
          mt: existingListings.length > 0 ? 1 : 0,
          action: addListingButton,
        })}
        {newListingRows.map((row) => (
          <Box
            key={row.originalName}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.75,
              py: 0.25,
            }}
          >
            <FolderOutlinedIcon
              sx={{ fontSize: 16, color: "text.secondary", flexShrink: 0 }}
            />
            <InputBaseBand
              value={_renamedListingNames[row.originalName] ?? row.originalName}
              onChange={(e) =>
                handleRenameNewListing(row.originalName, e.target.value)
              }
              placeholder={newListingPlaceholderS}
              fullWidth
            />
            <IconButton
              size="small"
              onClick={() => handleRemoveNewListing(row.originalName)}
              sx={{ color: "text.secondary", p: 0.25 }}
            >
              <CloseIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Box>
        ))}
        {extraListings.map((listing, index) => (
          <Box
            key={index}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.75,
              py: 0.25,
            }}
          >
            <FolderOutlinedIcon
              sx={{ fontSize: 16, color: "text.secondary", flexShrink: 0 }}
            />
            <InputBaseBand
              value={listing.name}
              onChange={(e) =>
                handleExtraListingNameChange(index, e.target.value)
              }
              placeholder={newListingPlaceholderS}
              autoFocus={index === extraListings.length - 1}
              fullWidth
            />
            <IconButton
              size="small"
              onClick={() => handleRemoveExtraListing(index)}
              sx={{ color: "text.secondary", p: 0.25 }}
            >
              <CloseIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Box>
        ))}

        {pages.length > 0 && renderSubSectionTitle(pagesSectionS, { mt: 1 })}
        {pages.map((page) => renderPageRow(page))}
      </Box>
    </Box>
  );

  // « Krto source » card — scope select (installed or to download), its
  // listings and the exclusive link / copy options
  const sourceSectionNode = hasSourceSection ? (
    <SectionKrtoSource
      open={open}
      projectId={projectId}
      sourceConfigurationKeys={sourceConfigurationKeys}
      required={sourceRequired}
      disabled={isCreating}
      sourceScope={sourceScope}
      onSourceScopeChange={onSourceScopeChange}
      onReadyChange={onSourceReadyChange}
      sectionCardSx={sectionCardSx}
    />
  ) : null;

  // "Modules" card
  const modulesSectionNode =
    optionalModules.length > 0 && !isKrtoZip ? (
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <Typography variant="body1" sx={{ fontWeight: 700 }}>
          {modulesS}
        </Typography>
        <Box sx={sectionCardSx}>
          {optionalModules.includes("DPGF") &&
            renderModuleRow({
              key: "dpgf",
              label: dpgfS,
              caption: dpgfCaptionS,
            })}
          {optionalModules.includes("QUANTITY") &&
            renderModuleRow({
              key: "quantities",
              label: quantitiesS,
              caption: quantitiesCaptionS,
            })}
          {optionalModules.includes("PHASING") &&
            renderModuleRow({
              key: "phases",
              label: phasesS,
              caption: phasesCaptionS,
            })}
          {optionalModules.includes("CARNET_DETAIL") &&
            renderModuleRow({
              key: "carnetDetail",
              label: carnetDetailS,
              caption: carnetDetailCaptionS,
            })}
          {optionalModules.includes("PORTFOLIO") &&
            renderModuleRow({
              key: "portfolio",
              label: portfolioS,
              caption: portfolioCaptionS,
            })}
          {optionalModules.includes("COMMENTS") &&
            renderModuleRow({
              key: "comments",
              label: commentsS,
              caption: commentsCaptionS,
            })}
        </Box>
      </Box>
    ) : null;

  // quits the creator without going back through the configurations page
  const closeButton = onCloseAll ? (
    <IconButton
      onClick={onCloseAll}
      disabled={isCreating}
      aria-label={closeS}
      sx={{ flexShrink: 0, border: "1px solid", borderColor: "divider" }}
    >
      <CloseIcon fontSize="small" />
    </IconButton>
  ) : null;

  return (
    <Dialog
      open={open}
      onClose={isCreating ? undefined : onClose}
      maxWidth={isVoid ? "sm" : "lg"}
      fullWidth
      fullScreen={isMobile}
      PaperProps={{
        sx: isMobile
          ? undefined
          : { borderRadius: 4, ...(!isVoid && { height: "85vh" }) },
      }}
    >
      {/* header */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          flexWrap: stacked ? "wrap" : "nowrap",
          gap: stacked ? 1 : 2,
          px: stacked ? 2 : 3,
          py: 2,
          borderBottom: (theme) => `1px solid ${theme.palette.divider}`,
        }}
      >
        <Box
          sx={{
            width: 56,
            height: 56,
            flexShrink: 0,
            borderRadius: 2,
            border: "1px solid",
            borderColor: "divider",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            ...(!configuration?.imageUrl && hatchedIllustrationSx),
          }}
        >
          {configuration?.imageUrl && (
            <Box
              component="img"
              src={configuration.imageUrl}
              alt={titleS}
              sx={{ width: 1, height: 1, objectFit: "contain" }}
            />
          )}
        </Box>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography
            variant="overline"
            sx={{ color: "text.secondary", lineHeight: 1.5 }}
          >
            {overlineS}
          </Typography>
          <Typography variant="h5" sx={{ fontWeight: 700 }} noWrap>
            {titleS}
          </Typography>
        </Box>
        {/* portrait phone: the close button stays on the title row, the
            "change configuration" button wraps below */}
        {stacked && closeButton}
        <Button
          variant="outlined"
          onClick={onClose}
          disabled={isCreating}
          sx={{ borderRadius: 99, whiteSpace: "nowrap" }}
        >
          {changeConfigS}
        </Button>
        {!stacked && closeButton}
      </Box>

      {/* body */}
      <Box
        sx={{
          display: "flex",
          flexGrow: 1,
          minHeight: 0,
          ...(isCreating && { pointerEvents: "none", opacity: 0.6 }),
        }}
      >
        {/* left — form on a "background" surface, with the create band */}
        <Box
          sx={{
            width: stacked || isVoid ? 1 : 400,
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            bgcolor: "background.default",
            ...(!isVoid && {
              borderRight: (theme) => `1px solid ${theme.palette.divider}`,
            }),
          }}
        >
          <Box
            sx={{
              flexGrow: 1,
              overflow: "auto",
              p: 2.5,
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <WhiteSectionGeneric>
              <Box
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 1.5,
                  p: 1,
                }}
              >
                {nameField}

                {tags.length > 0 && (
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                    {tags.map((tag) => (
                      <Chip
                        key={tag}
                        label={tag}
                        size="small"
                        sx={{
                          height: 20,
                          fontSize: 11,
                          fontWeight: 600,
                          color: "text.secondary",
                          bgcolor: (theme) =>
                            alpha(theme.palette.text.primary, 0.06),
                          border: "1px solid",
                          borderColor: "divider",
                          "& .MuiChip-label": { px: 0.9 },
                        }}
                      />
                    ))}
                  </Box>
                )}
              </Box>
            </WhiteSectionGeneric>

            {isPromptIa ? (
              <SectionPromptIaResult
                scopeName={scopeName}
                disabled={isCreating}
                onOutputChange={onPromptIaOutputChange}
              />
            ) : isVoid ? null : (
              <>
                {sourceSectionNode}

                {baseMapsSectionNode}
              </>
            )}

            {modulesSectionNode}
          </Box>

          {/* create band — pinned under the scrolling column */}
          <Box
            sx={{
              flexShrink: 0,
              px: 2.5,
              pb: 2.5,
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              flexWrap: isMobile ? "wrap" : "nowrap",
              gap: 1.5,
            }}
          >
            {!canCreate && !isCreating && !projectId && (
              <Typography variant="caption" sx={{ color: "warning.main" }}>
                {noProjectS}
              </Typography>
            )}
            {/* phone: the button spans the whole width, without the hotkey */}
            <Tooltip title={isMobile ? "" : hotkeyTooltipS}>
              <span style={{ display: "flex", flex: isMobile ? 1 : "none" }}>
                <Button
                  variant="contained"
                  color="secondary"
                  size={isMobile ? "large" : "medium"}
                  fullWidth={isMobile}
                  onClick={onCreate}
                  disabled={isCreating || !canCreate}
                  sx={{ borderRadius: 99, whiteSpace: "nowrap", flexShrink: 0 }}
                  startIcon={
                    isCreating ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : null
                  }
                >
                  {isCreating && creationProgress?.total > 0
                    ? `Création… (${creationProgress.done}/${creationProgress.total})`
                    : createS}
                  {/* in-button hotkey chip, same style as ButtonSaveScope's Ctrl+S */}
                  {!isCreating && !isMobile && (
                    <Typography
                      variant="caption"
                      sx={{
                        ml: 1,
                        fontSize: "0.6rem",
                        lineHeight: 1,
                        px: 0.5,
                        py: 0.25,
                        border: "1px solid currentColor",
                        borderRadius: 0.5,
                        opacity: 0.7,
                        whiteSpace: "nowrap",
                      }}
                    >
                      C
                    </Typography>
                  )}
                </Button>
              </span>
            </Tooltip>
          </Box>
        </Box>

        {/* right — templates panel + configuration illustration (left out
            on a phone in portrait: the form takes the whole width) */}
        {!stacked && !isVoid && (
          <SectionKrtoPreview
            libraries={previewLibraries}
            sourceLibraries={hasSourceSection ? sourceLibraries : undefined}
            sourceLabel={sourceS}
            pluginLibraries={pluginLibraries}
            pluginLabel="Plugin"
            readOnly={isPromptIa}
            helper={
              isKrtoZip
                ? krtoZipHelperS
                : isPromptIa
                  ? promptIaHelperS
                  : undefined
            }
            emptyLabel={isPromptIa ? promptIaEmptyS : undefined}
            sideNode={
              isPromptIa ? (
                <SectionPromptIaRequest
                  projectId={projectId}
                  scopeName={scopeName}
                  disabled={isCreating}
                />
              ) : null
            }
            onRemoveLibrary={(key) =>
              onExcludedLibraryKeysChange([...(excludedLibraryKeys ?? []), key])
            }
            extraAnnotationListings={extraAnnotationListings}
            onExtraAnnotationListingsChange={onExtraAnnotationListingsChange}
            onAddListingClick={() => setCreateListingOpen(true)}
            imageUrl={recapImageUrl}
            imageLoading={recapImageLoading}
            imageAlt={titleS}
            code={configuration?.code ?? null}
          />
        )}

        {/* "Nouvelle liste" — the app's add-listing dialog in deferred mode:
            choices land in the pre-creation state instead of the db. */}
        {createListingOpen && (
          <DialogCreateListing
            open={createListingOpen}
            onClose={() => setCreateListingOpen(false)}
            onCreateEmpty={(listingName, { avatarString } = {}) =>
              onExtraAnnotationListingsChange([
                ...(extraAnnotationListings ?? []),
                { name: listingName, ...(avatarString && { avatarString }) },
              ])
            }
            onAddPresets={(presetKeys) =>
              onExtraLibraryKeysChange([
                ...new Set([...(extraLibraryKeys ?? []), ...presetKeys]),
              ])
            }
          />
        )}
      </Box>
    </Dialog>
  );
}
