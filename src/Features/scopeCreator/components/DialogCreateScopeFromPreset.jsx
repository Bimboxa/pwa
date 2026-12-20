import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { setToaster } from "Features/layout/layoutSlice";
import useIsMobile from "Features/layout/hooks/useIsMobile";
import useIsLandscape from "Features/layout/hooks/useIsLandscape";

import {
  Box,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
  FormControl,
  FormHelperText,
  InputLabel,
  Select,
  MenuItem,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import usePresetScopes from "../hooks/usePresetScopes";
import useKrtoConfigurations from "../hooks/useKrtoConfigurations";
import useCreateScopeFromPreset from "../hooks/useCreateScopeFromPreset";

import MenuKrtoConfigurationsFilter from "./MenuKrtoConfigurationsFilter";
import SectionSelectKrtoConfiguration from "./SectionSelectKrtoConfiguration";

import getDefaultScopeName from "../utils/getDefaultScopeName";
import getDebugAuthFromLocalStorage from "Features/auth/services/getDebugAuthFromLocalStorage";
import { PAGE_BG, AMBER_GLOW } from "Features/dashboard/utils/dashboardStyles";

import db from "App/db/db";

const GENERIC_KEY = "__GENERIC__";

// recap modal loaded on demand: keeps the preview + its lazily resolved
// configuration images out of the selector's initial bundle.
const DialogKrtoRecap = lazy(() => import("./DialogKrtoRecap"));

// Same guard as the 2D hotkeys: never steal keystrokes from a real field.
const isEditableTarget = (el) => {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    el.isContentEditable ||
    // MUI Select: a div[role="combobox"] whose open menu is a listbox
    Boolean(el.closest?.('[role="combobox"],[role="listbox"],[role="menu"]'))
  );
};

export default function DialogCreateScopeFromPreset({
  open,
  onClose,
  projectId,
}) {
  // phone in portrait: header and body stack, the page scrolls
  const isMobile = useIsMobile();
  const isLandscape = useIsLandscape();
  const stacked = isMobile && !isLandscape;

  const dispatch = useDispatch();

  // data

  const appConfig = useAppConfig();
  const presetScopes = usePresetScopes();
  const krtoConfigurations = useKrtoConfigurations();
  const userProfile = useSelector((s) => s.auth.userProfile);

  const project = useLiveQuery(
    () => (projectId ? db.projects.get(projectId) : null),
    [projectId]
  );

  const { createScopeFromPreset, isCreating, progress } =
    useCreateScopeFromPreset({
      projectId,
    });

  // strings

  const scopeS = appConfig?.strings?.scope?.nameSingular ?? "Dossier";
  const title =
    appConfig?.strings?.scope?.new ?? `Nouveau ${scopeS.toLowerCase()}`;
  const pageTitleS = "Partir d'une configuration";
  const pageSubtitleS = `Chaque configuration pré-remplit le ${scopeS} — vous ajusterez ensuite`;
  const searchPlaceholderS = "Rechercher une configuration";
  const genericButtonS =
    appConfig?.strings?.scope?.newEmpty ?? `${scopeS} vide`;
  const configLabelS = "Configuration de départ";
  const genericLabelS = genericButtonS;
  const genericHelperS = "Structure vide, à construire librement";
  const nameLabelS = `Nom du ${scopeS}`;
  const nameHelperS = "Pré-rempli d'après la configuration.";
  const cancelS = "Annuler";
  const createS = "Créer";

  // helpers

  const trigram =
    userProfile?.trigram ?? getDebugAuthFromLocalStorage()?.trigram ?? null;

  function getPrefilledName(presetKey) {
    if (presetKey === GENERIC_KEY) return getDefaultScopeName({ trigram });
    if (krtoConfigurations) {
      return (
        krtoConfigurations.items?.find((c) => c.key === presetKey)?.name ?? ""
      );
    }
    return presetScopes?.find((ps) => ps.key === presetKey)?.name ?? "";
  }

  // state

  const [selectedKey, setSelectedKey] = useState(GENERIC_KEY);
  const [name, setName] = useState(() => getPrefilledName(GENERIC_KEY));
  const [nameEdited, setNameEdited] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  // combined nav filters — one keyword per family (usage AND ouvrage)
  const [activeFilter, setActiveFilter] = useState({
    type: null,
    ouvrage: null,
  });
  // creation options — dpgf: BUSINESS_OBJECTS module (STANDARD business
  // object type) + first "DPGF" listing;
  // quantities: Quantités module (QUANTITY type), no listing seeded;
  // phases: Phasage module (PHASING type) + first phasing;
  // carnetDetail: PORTFOLIO module + DIVERS annotation library (skipped when
  // the configuration already provides a DETAIL template);
  // portfolio: PORTFOLIO module alone;
  // comments: COMMENTS module + first "Infos" listing.
  const [options, setOptions] = useState({
    dpgf: false,
    quantities: false,
    phases: false,
    carnetDetail: false,
    portfolio: false,
    comments: false,
  });
  // extra baseMap listings added via "+ Ajouter" in the recap modal.
  const [extraBaseMapListings, setExtraBaseMapListings] = useState([]);
  // recap-modal adjustments: removed libraries, removed pages
  // (keys "listingName::itemName"), removed configuration / generic baseMap
  // listings (keyed by listing name — a same-named "+ Ajouter" row would
  // still create an empty one) and added empty annotation listings
  // ("+ Nouvelle liste").
  const [excludedLibraryKeys, setExcludedLibraryKeys] = useState([]);
  const [removedPageKeys, setRemovedPageKeys] = useState([]);
  // target dossier chosen per configuration page in the "Fonds de plan à
  // créer" rows ({ "listingName::itemName": folderKey }, see
  // resolveBaseMapPages) — unset or unavailable => declaring dossier.
  const [baseMapPageTargets, setBaseMapPageTargets] = useState({});
  const [removedListingNames, setRemovedListingNames] = useState([]);
  // configuration / generic baseMap listings renamed inline in the recap
  // modal ({ declaredName: typedName }).
  const [renamedListingNames, setRenamedListingNames] = useState({});
  const [extraAnnotationListings, setExtraAnnotationListings] = useState([]);
  // preset libraries added via the "Nouvelle liste" dialog
  const [extraLibraryKeys, setExtraLibraryKeys] = useState([]);
  // visibility eyes of the existing baseMap listings (per-scope
  // baseMapsSettings.disabledListingIds) — null until the recap initializes
  // it from the configuration.
  const [hiddenExistingListingIds, setHiddenExistingListingIds] =
    useState(null);
  // « Krto source » section of the recap (configurations with
  // sourceConfigurationKeys or sourceScope): { scopeId, mode: "LINK" | "COPY",
  // listingIds } (listingIds null = every listing) — null until the recap
  // preselects the most recent suggested scope. `sourceReady`: the source is
  // installed locally with at least one listing ticked.
  const [sourceScope, setSourceScope] = useState(null);
  const [sourceReady, setSourceReady] = useState(false);
  // « Prompt IA » configuration (kind PROMPT_IA): the parsed output of the
  // zip dropped in the recap — null until loaded, reset on configuration
  // switch and when the recap closes (its section holds the files).
  const [promptIaOutput, setPromptIaOutput] = useState(null);

  // helpers

  const selectedConfiguration =
    selectedKey === GENERIC_KEY
      ? null
      : krtoConfigurations?.items?.find((c) => c.key === selectedKey);
  const isPromptIa = selectedConfiguration?.kind === "PROMPT_IA";
  // configurations whose « Krto source » is mandatory (sourceScope.required)
  const sourceRequired =
    !isPromptIa && Boolean(selectedConfiguration?.sourceScope?.required);

  // handlers

  function handleClose() {
    if (isCreating) return;
    onClose();
  }

  function handleConfigChange(e) {
    const key = e.target.value;
    setSelectedKey(key);
    if (!nameEdited) setName(getPrefilledName(key));
  }

  function handleConfigurationSelect(key) {
    const nextKey = key ?? GENERIC_KEY;
    setSelectedKey(nextKey);
    if (!nameEdited) setName(getPrefilledName(nextKey));
    const configuration = krtoConfigurations?.items?.find((c) => c.key === key);
    const optionKeywords = configuration?.keywords?.options ?? [];
    // only the modules declared optional by the configuration are togglable —
    // and only those get prechecked (generic scope: Quantités, Phases,
    // Carnet de détail, Infos available).
    const optionalModules = configuration
      ? (configuration.optionalModules ?? [])
      : ["QUANTITY", "PHASING", "CARNET_DETAIL", "COMMENTS"];
    setOptions({
      dpgf: optionalModules.includes("DPGF") && optionKeywords.includes("DPGF"),
      quantities:
        optionalModules.includes("QUANTITY") &&
        optionKeywords.includes("Quantités"),
      phases:
        optionalModules.includes("PHASING") &&
        optionKeywords.includes("Phases"),
      carnetDetail:
        optionalModules.includes("CARNET_DETAIL") &&
        optionKeywords.includes("Carnet de détail"),
      portfolio:
        optionalModules.includes("PORTFOLIO") &&
        optionKeywords.includes("Portfolio"),
      comments:
        optionalModules.includes("COMMENTS") &&
        optionKeywords.includes("Infos"),
    });
    setExtraBaseMapListings([]);
    setExcludedLibraryKeys([]);
    setRemovedPageKeys([]);
    // keyed by names of the current configuration — reset on switch
    setBaseMapPageTargets({});
    setRemovedListingNames([]);
    setRenamedListingNames({});
    setExtraAnnotationListings([]);
    setExtraLibraryKeys([]);
    setHiddenExistingListingIds(null);
    setSourceScope(null);
    setSourceReady(false);
    setPromptIaOutput(null);
    setRecapOpen(true);
  }

  function handleRecapClose() {
    setRecapOpen(false);
    setPromptIaOutput(null);
  }

  // the AI's scope name fills the field only while the user has not typed
  // a name (same rule as the configuration prefill)
  function handlePromptIaOutputChange(output) {
    setPromptIaOutput(output);
    const suggested = (
      output?.kind === "KRTO"
        ? output.summary?.scope?.name
        : output?.data?.scopes?.[0]?.name
    )?.trim();
    if (suggested && !nameEdited) setName(suggested);
  }

  function handleNameChange(e) {
    const value = e.target.value;
    setName(value);
    // clearing the field re-arms the config-driven prefill
    setNameEdited(value !== "");
  }

  async function handleCreate() {
    if (isCreating || !name.trim() || !projectId) return;
    if (isPromptIa && !promptIaOutput) return;
    const isKrtoZip = isPromptIa && promptIaOutput?.kind === "KRTO";
    if (sourceRequired && !sourceReady) return;
    const key = selectedKey === GENERIC_KEY ? null : selectedKey;
    try {
      await createScopeFromPreset({
        name: name.trim(),
        presetScopeKey: krtoConfigurations ? null : key,
        configurationKey: krtoConfigurations ? key : null,
        options,
        extraBaseMapListings,
        extraAnnotationListings,
        extraLibraryKeys,
        excludedLibraryKeys,
        removedBaseMapItemKeys: removedPageKeys,
        removedBaseMapListingNames: removedListingNames,
        renamedBaseMapListingNames: renamedListingNames,
        baseMapPageTargets,
        hiddenExistingListingIds,
        // a source not installed locally (or with no listing ticked) brings
        // nothing in
        sourceScope: sourceReady ? sourceScope : null,
        // « Depuis un zip »: the dropped zip is either the AI chat's answer
        // or the zip of an existing Krto (see useScopeZipOutput)
        promptIa: isPromptIa && !isKrtoZip ? { output: promptIaOutput } : null,
        krtoZip: isKrtoZip ? { file: promptIaOutput.file } : null,
      });
    } catch (error) {
      console.error("[DialogCreateScopeFromPreset] creation failed", error);
      dispatch(
        setToaster({
          message: "Erreur lors de la création — réessayez.",
          isError: true,
        })
      );
    }
  }

  function handleNameKeyDown(e) {
    if (e.key === "Enter") handleCreate();
  }

  // hotkey — C triggers the creation (recap modal only). Ref keeps a single
  // stable window listener while handleCreate changes every render.
  const handleCreateRef = useRef(handleCreate);
  handleCreateRef.current = handleCreate;

  const hotkeyEnabled = Boolean(open && krtoConfigurations && recapOpen);
  useEffect(() => {
    if (!hotkeyEnabled) return;
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.repeat) return;
      if (isEditableTarget(e.target)) return;
      if (e.key?.toLowerCase() !== "c") return;
      e.preventDefault();
      handleCreateRef.current();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [hotkeyEnabled]);

  // render

  const nameField = (
    <TextField
      label={nameLabelS}
      value={name}
      onChange={handleNameChange}
      onKeyDown={handleNameKeyDown}
      helperText={nameHelperS}
      size="small"
      fullWidth
      autoFocus
      required={Boolean(krtoConfigurations)}
      sx={{ mt: 1 }}
    />
  );

  // full-page variant — dashboard-styled selector page (left nav + card
  // grid); clicking a card opens the recap modal (DialogKrtoRecap) where the
  // Krto is finalized and created.
  if (krtoConfigurations) {
    const subtitleS = project?.name
      ? `${pageSubtitleS} · ${project.name}`
      : pageSubtitleS;

    return (
      <Dialog
        fullScreen
        open={open}
        onClose={handleClose}
        PaperProps={{ sx: { bgcolor: PAGE_BG } }}
      >
        <Box
          sx={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            height: 1,
            overflow: "hidden",
          }}
        >
          {/* warm gradient band + orange glows — same recipe as the dashboard */}
          <Box
            sx={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 340,
              pointerEvents: "none",
              background: (theme) =>
                `linear-gradient(180deg, ${alpha(
                  theme.palette.secondary.main,
                  0.1
                )} 0%, ${alpha(
                  theme.palette.secondary.main,
                  0.03
                )} 70%, ${alpha(theme.palette.secondary.main, 0)} 100%)`,
            }}
          />
          <Box
            sx={{
              position: "absolute",
              top: -120,
              right: -80,
              width: 520,
              height: 520,
              borderRadius: "50%",
              pointerEvents: "none",
              background: (theme) =>
                `radial-gradient(circle, ${alpha(
                  theme.palette.secondary.main,
                  0.14
                )} 0%, ${alpha(theme.palette.secondary.main, 0)} 70%)`,
            }}
          />
          <Box
            sx={{
              position: "absolute",
              top: -60,
              left: "22%",
              width: 380,
              height: 380,
              borderRadius: "50%",
              pointerEvents: "none",
              background: `radial-gradient(circle, ${alpha(
                AMBER_GLOW,
                0.12
              )} 0%, ${alpha(AMBER_GLOW, 0)} 70%)`,
            }}
          />

          {/* header */}
          <Box
            sx={{
              position: "relative",
              display: "flex",
              flexDirection: stacked ? "column" : "row",
              alignItems: stacked ? "stretch" : "flex-start",
              justifyContent: "space-between",
              gap: 2,
              px: isMobile ? 2 : 4,
              pt: isMobile ? 2 : 3,
              pb: 2,
            }}
          >
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 700 }}>
                {pageTitleS}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                {subtitleS}
              </Typography>
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
              <TextField
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={searchPlaceholderS}
                size="small"
                sx={{
                  width: stacked ? "auto" : 300,
                  flex: stacked ? 1 : "none",
                  minWidth: 0,
                  "& .MuiOutlinedInput-root": {
                    borderRadius: 99,
                    bgcolor: "background.paper",
                  },
                }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  ),
                }}
              />
              <Button
                variant="outlined"
                onClick={() => handleConfigurationSelect(null)}
                sx={{
                  borderRadius: 99,
                  bgcolor: "background.paper",
                  whiteSpace: "nowrap",
                }}
              >
                {genericButtonS}
              </Button>
              <IconButton
                onClick={handleClose}
                sx={{
                  border: "1px solid",
                  borderColor: "divider",
                  bgcolor: "background.paper",
                }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            </Box>
          </Box>

          {/* body — left nav + card grid */}
          <Box
            sx={{
              position: "relative",
              display: "flex",
              flexDirection: stacked ? "column" : "row",
              flexGrow: 1,
              minHeight: 0,
              overflowY: stacked ? "auto" : "visible",
              px: isMobile ? 2 : 4,
              pb: 3,
              gap: stacked ? 2 : 3,
            }}
          >
            <MenuKrtoConfigurationsFilter
              items={krtoConfigurations.items}
              activeFilter={activeFilter}
              onChange={setActiveFilter}
            />
            <Box
              sx={{
                flexGrow: 1,
                overflow: stacked ? "visible" : "auto",
                pr: stacked ? 0 : 1,
              }}
            >
              <SectionSelectKrtoConfiguration
                selectedKey={selectedKey === GENERIC_KEY ? null : selectedKey}
                onSelect={handleConfigurationSelect}
                searchText={searchText}
                activeFilter={activeFilter}
              />
            </Box>
          </Box>

          {recapOpen && (
            <Suspense fallback={null}>
              <DialogKrtoRecap
                open={recapOpen}
                onClose={handleRecapClose}
                onCloseAll={handleClose}
                configuration={selectedConfiguration}
                projectId={projectId}
                nameField={nameField}
                options={options}
                onOptionsChange={setOptions}
                extraBaseMapListings={extraBaseMapListings}
                onExtraBaseMapListingsChange={setExtraBaseMapListings}
                excludedLibraryKeys={excludedLibraryKeys}
                onExcludedLibraryKeysChange={setExcludedLibraryKeys}
                removedPageKeys={removedPageKeys}
                onRemovedPageKeysChange={setRemovedPageKeys}
                removedListingNames={removedListingNames}
                onRemovedListingNamesChange={setRemovedListingNames}
                renamedListingNames={renamedListingNames}
                onRenamedListingNamesChange={setRenamedListingNames}
                baseMapPageTargets={baseMapPageTargets}
                onBaseMapPageTargetsChange={setBaseMapPageTargets}
                extraAnnotationListings={extraAnnotationListings}
                onExtraAnnotationListingsChange={setExtraAnnotationListings}
                extraLibraryKeys={extraLibraryKeys}
                onExtraLibraryKeysChange={setExtraLibraryKeys}
                hiddenExistingListingIds={hiddenExistingListingIds}
                onHiddenExistingListingIdsChange={setHiddenExistingListingIds}
                sourceScope={sourceScope}
                onSourceScopeChange={setSourceScope}
                onSourceReadyChange={setSourceReady}
                promptIaOutput={promptIaOutput}
                onPromptIaOutputChange={handlePromptIaOutputChange}
                scopeName={name}
                creationProgress={progress}
                onCreate={handleCreate}
                isCreating={isCreating}
                canCreate={
                  Boolean(name.trim()) &&
                  Boolean(projectId) &&
                  (!isPromptIa || Boolean(promptIaOutput)) &&
                  (!sourceRequired || sourceReady)
                }
              />
            </Suspense>
          )}
        </Box>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent
        sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}
      >
        <FormControl fullWidth size="small" sx={{ mt: 1 }}>
          <InputLabel>{configLabelS}</InputLabel>
          <Select
            value={selectedKey}
            onChange={handleConfigChange}
            label={configLabelS}
            MenuProps={{ PaperProps: { sx: { maxHeight: 300 } } }}
          >
            <MenuItem value={GENERIC_KEY}>{genericLabelS}</MenuItem>
            {presetScopes?.map((ps) => (
              <MenuItem key={ps.key} value={ps.key}>
                {ps.name}
              </MenuItem>
            ))}
          </Select>
          {selectedKey === GENERIC_KEY && (
            <FormHelperText>{genericHelperS}</FormHelperText>
          )}
        </FormControl>
        {nameField}
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} disabled={isCreating}>
          {cancelS}
        </Button>
        <Button
          variant="contained"
          onClick={handleCreate}
          disabled={isCreating || !name.trim() || !projectId}
        >
          {createS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
