import { lazy, Suspense, useState, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";

import {
  setSelectedBaseMapsListingId,
  setSelectedMainBaseMapId,
  setNewBaseMapListingName,
} from "../mapEditorSlice";
import {
  setOpenBaseMapCreator,
  setPdfFile,
} from "Features/baseMapCreator/baseMapCreatorSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";

import useProjectBaseMapListings from "Features/baseMaps/hooks/useProjectBaseMapListings";
import useDefaultBaseMapsListingProps from "Features/baseMaps/hooks/useDefaultBaseMapsListingProps";
import useCreateBaseMapFromImage from "Features/baseMaps/hooks/useCreateBaseMapFromImage";
import useEnsureBaseMapListing from "Features/baseMaps/hooks/useEnsureBaseMapListing";
import useOpenBaseMapCreatorFromResource from "Features/baseMapCreator/hooks/useOpenBaseMapCreatorFromResource";
import useCreateResourcesFromFiles from "Features/resources/hooks/useCreateResourcesFromFiles";
import useIsMobile from "Features/layout/hooks/useIsMobile";

import {
  Box,
  Typography,
  TextField,
  Button,
  Paper,
  Divider,
  Collapse,
} from "@mui/material";
import {
  CropLandscape as LandscapeIcon,
  Close as CloseIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
} from "@mui/icons-material";
import { alpha } from "@mui/material/styles";

import ContainerFilesSelectorV2 from "Features/files/components/ContainerFilesSelectorV2";
import SelectorBaseMapListingChipsRow from "Features/baseMaps/components/SelectorBaseMapListingChipsRow";
import CardCreateBaseMapOption from "Features/baseMaps/components/CardCreateBaseMapOption";
import CardCreateBaseMapFromFavorites from "Features/baseMapFavorites/components/CardCreateBaseMapFromFavorites";
import {
  IllustrationDwg,
  IllustrationPdf,
  IllustrationImage,
  IllustrationBlankPage,
  IllustrationCamera,
  IllustrationPhoto,
  IllustrationImportFile,
  IllustrationOrthophoto,
  IllustrationReperagePlan,
  IllustrationReconstruction3d,
  IllustrationSatellite,
  IllustrationScene3d,
} from "Features/baseMaps/components/IllustrationsCreateBaseMap";
import DialogCreateBaseMapFromImage from "Features/baseMaps/components/DialogCreateBaseMapFromImage";
import DialogCreateBlankBaseMap from "Features/baseMaps/components/DialogCreateBlankBaseMap";
import DialogCreateBaseMapFromSatellite from "Features/satelliteMap/components/DialogCreateBaseMapFromSatellite";
import DialogCreateBaseMapFromScene3d from "Features/scene3d/components/DialogCreateBaseMapFromScene3d";
import DialogSelectPdfResource from "Features/resources/components/DialogSelectPdfResource";

import useResources from "Features/resources/hooks/useResources";
import isLocalScanResource from "Features/localScans/utils/isLocalScanResource";

import BASE_MAP_SOURCE_CATALOG from "Features/baseMaps/data/baseMapSourceCatalog";
import { ORTHOPHOTOS_TOOL_KEY } from "Features/orthophotos/constants/orthophotosTool";
import { RECONSTRUCTION_3D_TOOL_KEY } from "Features/reconstruction3d/constants/reconstruction3dTool";
import db from "App/db/db";

import testIsPdf from "Features/pdf/utils/testIsPdf";
import testIsImage from "Features/files/utils/testIsImage";
import testIsDwg from "Features/files/utils/testIsDwg";
import getBlankBaseMapGeometry from "Features/baseMaps/utils/getBlankBaseMapGeometry";
import {
  takePendingBaseMapDropFiles,
  takePendingBaseMapDropOptions,
} from "Features/mapEditor/services/pendingBaseMapDropFiles";
import setBaseMapPositionService from "Features/referencePoints/services/setBaseMapPositionService";
import loadBaseMapShareZip, {
  BASE_MAP_SHARE_ERROR,
} from "Features/baseMapShare/services/loadBaseMapShareZip";

// files taken by the drop zone: every file-based source, DWG excepted (not
// supported yet)
const DROP_FILE_SOURCES = BASE_MAP_SOURCE_CATALOG.filter(
  (source) => source.fileBased && source.key !== "DWG"
);
const DROP_ACCEPT = [
  ...new Set(DROP_FILE_SOURCES.flatMap((source) => source.extensions)),
].join(",");
const DROP_FORMATS = DROP_FILE_SOURCES.flatMap((source) => source.formats);
const SCENE_3D_FILE_REGEX = /\.(ply|laz|las|glb)$/i;
const REPERAGE_PLAN_FILE_REGEX = /\.zip$/i;

const DialogCreateBaseMapFromDxf = lazy(
  () => import("Features/dxf/components/DialogCreateBaseMapFromDxf")
);
const DialogCreateBaseMapFromSvg = lazy(
  () => import("Features/svg/components/DialogCreateBaseMapFromSvg")
);

export default function SectionCreateBaseMapFullscreen({
  onClose,
  showClose,
  onCreated,
  listing: listingProp,
}) {
  const dispatch = useDispatch();

  // strings

  const dropTitleS = "Glisser-déposer un plan ici";
  const dropSubtitleSuffixS = "le format est reconnu automatiquement";
  const storeInS = "Ranger dans";
  const newListingLabelS = "Nouveau dossier";
  const newListingHelperS = "Le dossier sera créé avec le premier fond de plan";
  const orCreateFromS = "OU CRÉER DEPUIS";
  const otherMethodsS = "Autres méthodes";
  const closeS = "Fermer";
  const mobileTitleS = "Nouveau fond de plan";

  const photoTitleS = "Prendre une photo";
  const photoSubtitleS = "Plan papier, croquis ou vue du chantier";
  const photoActionS = "Appareil photo";
  const photoGalleryS = "Photothèque";
  const photoSourceTitleS = "Photo";
  const photoSourceSubtitleS = "Redressement et mise à l'échelle";
  const photoSourceErrorS =
    "La photo d'origine n'a pas pu être ajoutée aux ressources.";
  const importTitleS = "Importer un fichier";
  const importActionS = "Parcourir";
  const filesS = "Fichiers";

  const dwgTitleS = "Fichier DWG";
  const dwgSubtitleS = "Calques et échelle conservés";
  const pdfTitleS = "PDF";
  const pdfSubtitleS = "Choix de la page et cadrage";
  const imageTitleS = "Image";
  const imageSubtitleS = "JPG, PNG ou capture";
  const blankTitleS = "Page blanche";
  const blankSubtitleS = "Format à l'échelle";
  const reperagePlanTitleS = "Plan de repérage";
  const reperagePlanSubtitleS = "Fond de plan et ses annotations (.zip)";
  const reperagePlanLoadingS = "Chargement…";
  const reperagePlanNoScopeS =
    "Ouvrez un plan de repérage avant de charger ce fichier.";
  const reperagePlanInvalidS =
    "Ce fichier ne contient pas de fond de plan avec ses annotations.";
  const reperagePlanErrorS = "Le fichier n'a pas pu être chargé.";
  const orthophotoTitleS = "Orthophoto";
  const orthophotoSubtitleS = "Assemblage de photos vues de dessus";
  const orthophotoNameS = "Orthophoto";
  const orthophotoCreateS = "Créer";
  const reconstructionTitleS = "Reconstruction 3D";
  const reconstructionSubtitleS = "Modèle 3D à partir de photos ou d'une vidéo";
  const reconstructionNameS = "Reconstruction 3D";
  const satelliteTitleS = "Image satellite";
  const satelliteSubtitleS = "Extrait géoréférencé";
  const scene3dTitleS = "Scène 3D";
  const scene3dSubtitleS =
    "Maillage, nuage de points (PLY, LAZ) ou maquette (GLB)";
  const scanResourcesTitleS = "Choisir un scan 3D des ressources";
  const noScanResourceS = "Aucun scan 3D dans les ressources du projet.";

  const computerS = "Ordinateur";
  const resourcesS = "Ressources";
  const a3S = "A3";
  const otherS = "Autre…";
  const chooseZoneS = "Choisir une zone";
  const soonS = "Prochainement";

  const dwgSoonS = "Le format DWG arrive prochainement";
  const unsupportedS = "Format non pris en charge";
  const blankA3NameS = "Page blanche A3";

  // refs

  const pdfInputRef = useRef();
  const imageInputRef = useRef();
  const photoInputRef = useRef();
  const cameraInputRef = useRef();
  const importInputRef = useRef();
  const dxfInputRef = useRef();
  const svgInputRef = useRef();
  const reperagePlanInputRef = useRef();
  const syncedListingPropRef = useRef(false);
  // world position asked for the base map created from a dropped model
  // (pendingBaseMapDropFiles options)
  const pendingDropPositionRef = useRef(null);

  // state

  const [imageFile, setImageFile] = useState(null);
  // « Photo » source: rectification + scale chained in the dialog, the photo
  // as shot kept in the resources
  const [imageIsPhoto, setImageIsPhoto] = useState(false);
  const [dxfFile, setDxfFile] = useState(null);
  const [svgFile, setSvgFile] = useState(null);
  const [openBlank, setOpenBlank] = useState(false);
  const [openSatellite, setOpenSatellite] = useState(false);
  const [openScene3d, setOpenScene3d] = useState(false);
  // scan of the Ressources opened in the « Scène 3D » dialog (point cloud)
  const [scene3dResource, setScene3dResource] = useState(null);
  // files dropped on the main drop zone, handed to the « Scène 3D » dialog
  const [scene3dFiles, setScene3dFiles] = useState(null);
  const [openScanResource, setOpenScanResource] = useState(false);
  const [openPdfResource, setOpenPdfResource] = useState(false);
  const [openOtherMethods, setOpenOtherMethods] = useState(false);
  const [loadingReperagePlan, setLoadingReperagePlan] = useState(false);

  // data

  const isMobile = useIsMobile();
  const listings = useProjectBaseMapListings();
  const defaultListingName =
    useDefaultBaseMapsListingProps().name ?? "Fonds de plan";
  const createBaseMapFromImage = useCreateBaseMapFromImage();
  const ensureBaseMapListing = useEnsureBaseMapListing();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const openBaseMapCreatorFromResource = useOpenBaseMapCreatorFromResource();
  const createResourcesFromFiles = useCreateResourcesFromFiles();
  // « Ressources » of the Scène 3D card: only with a scan 3D resource
  const hasScanResources = useResources().some(isLocalScanResource);

  const selectedViewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const selectedBaseMapsListingId = useSelector(
    (s) => s.mapEditor.selectedBaseMapsListingId
  );
  // name of the folder to create with the first base map (no listing yet)
  const newListingName = useSelector((s) => s.mapEditor.newBaseMapListingName);

  // helpers

  const dropSubtitleS = `${DROP_FORMATS.join(" · ")} — ${dropSubtitleSuffixS}`;

  // phone: no drag & drop, the files come from the device
  const deviceS = isMobile ? filesS : computerS;
  const importSubtitleS = DROP_FORMATS.join(" · ");

  // option cards: wrapping row on desktop, 2-column grid on a phone
  const cardsSx = isMobile
    ? {
        width: 1,
        display: "grid",
        gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
        columnGap: 2,
        rowGap: 3,
      }
    : {
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: 3,
        maxWidth: 1000,
      };

  // resolved target listing for the new baseMap
  const listing =
    listings?.find((l) => l.id === selectedBaseMapsListingId) ??
    listingProp ??
    listings?.[0];

  // no base map folder in the project yet: the creation services create one
  // (useEnsureBaseMapListing) named after the text field below
  const hasNoListing =
    Array.isArray(listings) && listings.length === 0 && !listingProp;

  // effects

  // Keep the global selection (topBar chips + PDF creator, which both read
  // s.mapEditor.selectedBaseMapsListingId) aligned with the panel's target
  // listing: one-shot sync on the explicit listing prop, then heal a
  // null/stale global selection.
  useEffect(() => {
    if (!syncedListingPropRef.current && listingProp?.id) {
      syncedListingPropRef.current = true;
      if (listingProp.id !== selectedBaseMapsListingId) {
        dispatch(setSelectedBaseMapsListingId(listingProp.id));
      }
      return;
    }
    if (listing?.id && listing.id !== selectedBaseMapsListingId) {
      dispatch(setSelectedBaseMapsListingId(listing.id));
    }
  }, [listingProp?.id, listing?.id, selectedBaseMapsListingId]);

  // Files dropped on an editor without base map (3D scene) before the section
  // opened: handled like a drop on the section's own drop zone.
  useEffect(() => {
    const pendingFiles = takePendingBaseMapDropFiles();
    pendingDropPositionRef.current =
      takePendingBaseMapDropOptions()?.position ?? null;
    if (pendingFiles?.length) handleDropZoneFiles(pendingFiles);
  }, []);

  // handlers

  function handlePdfFile(file) {
    // ButtonCreateBaseMaps closes the section itself once the baseMaps are
    // created, so don't call onClose here.
    dispatch(setPdfFile(file));
    dispatch(setOpenBaseMapCreator(true));
  }

  async function handlePdfResourceSelect(resource) {
    // same as handlePdfFile: the creator dialog takes over and closes the
    // section itself once the baseMaps are created.
    const ok = await openBaseMapCreatorFromResource(resource);
    if (ok) setOpenPdfResource(false);
    return ok;
  }

  function handleImageFile(file, { isPhoto = false } = {}) {
    setImageIsPhoto(isPhoto);
    setImageFile(file);
  }

  function handleDropZoneFiles(files) {
    const droppedFiles = (files ?? []).filter(Boolean);
    // 3D scene: the whole drop goes to the dialog (a mesh .ply comes with
    // its texture images)
    if (droppedFiles.some((f) => SCENE_3D_FILE_REGEX.test(f.name))) {
      setScene3dResource(null);
      setScene3dFiles(droppedFiles);
      setOpenScene3d(true);
      return;
    }
    const file = droppedFiles[0];
    if (!file) return;
    if (REPERAGE_PLAN_FILE_REGEX.test(file.name)) {
      handleReperagePlanFile(file);
    } else if (/\.dxf$/i.test(file.name)) {
      setDxfFile(file);
    } else if (/\.svg$/i.test(file.name)) {
      // before the image test: an SVG is a vector import, not a picture
      setSvgFile(file);
    } else if (testIsPdf(file)) {
      handlePdfFile(file);
    } else if (testIsImage(file)) {
      handleImageFile(file);
    } else if (testIsDwg(file)) {
      dispatch(setToaster({ message: dwgSoonS, severity: "info" }));
    } else {
      dispatch(setToaster({ message: unsupportedS, severity: "warning" }));
    }
  }

  // « Plan de repérage » file: a base map with its annotations (zip written
  // by the Export tool). The base map lands in the target folder, its
  // annotations in the opened scope, and it becomes the displayed base map.
  async function handleReperagePlanFile(file) {
    if (loadingReperagePlan) return;
    if (!projectId || !scopeId) {
      dispatch(setToaster({ message: reperagePlanNoScopeS, severity: "info" }));
      return;
    }
    setLoadingReperagePlan(true);
    try {
      const targetListing = await ensureBaseMapListing({ listing });
      const { baseMapId } = await loadBaseMapShareZip(file, {
        projectId,
        scopeId,
        baseMapsListingId: targetListing?.id,
      });
      const baseMap = baseMapId ? await db.baseMaps.get(baseMapId) : null;
      if (!baseMap) throw new Error("Base map not imported");
      if (baseMap.listingId) {
        dispatch(setSelectedBaseMapsListingId(baseMap.listingId));
      }
      dispatch(setSelectedMainBaseMapId(baseMap.id));
      dispatch(triggerBaseMapsUpdate());
      onCreated?.(baseMap);
      onClose?.();
    } catch (error) {
      console.error("[SectionCreateBaseMapFullscreen] plan file", error);
      const isInvalid = error?.code === BASE_MAP_SHARE_ERROR.INVALID_FILE;
      dispatch(
        setToaster({
          message: isInvalid ? reperagePlanInvalidS : reperagePlanErrorS,
          severity: isInvalid ? "warning" : "error",
        })
      );
    } finally {
      setLoadingReperagePlan(false);
    }
  }

  function handleReperagePlanInputChange(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handleReperagePlanFile(file);
  }

  function handlePdfInputChange(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handlePdfFile(file);
  }

  function handleImageInputChange(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handleImageFile(file);
  }

  function handlePhotoInputChange(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handleImageFile(file, { isPhoto: true });
  }

  // « Photo » source: the photo as shot becomes a project resource (like
  // the PDF of a PDF base map), referenced by the base map's createdFrom.
  // A failure (file too large…) must not block the base map creation.
  async function createPhotoSource({ quad }) {
    try {
      const [resource] = await createResourcesFromFiles([imageFile], {
        visibility: "PROJECT",
        props: { kind: "PHOTO_SOURCE" },
      });
      if (!resource) return null;
      return {
        type: "PHOTO",
        resourceId: resource.id,
        photoFileName: resource.name,
        quad,
      };
    } catch (error) {
      console.error("[SectionCreateBaseMapFullscreen] photo source", error);
      dispatch(
        setToaster({
          message:
            error?.code === "FILE_TOO_LARGE"
              ? error.message
              : photoSourceErrorS,
          severity: "warning",
        })
      );
      return null;
    }
  }

  function handleImportInputChange(e) {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length > 0) handleDropZoneFiles(files);
  }

  function handleListingSelect(listingId) {
    dispatch(setSelectedBaseMapsListingId(listingId));
  }

  function handleNewListingNameChange(e) {
    dispatch(setNewBaseMapListingName(e.target.value));
  }

  async function handleCreateBlankA3() {
    const { pixelWidth, pixelHeight, meterByPx } = getBlankBaseMapGeometry({
      format: "paysage",
      size: "A3",
      scale: 50,
    });

    const entity = await createBaseMapFromImage({
      whitePage: { width: pixelWidth, height: pixelHeight },
      name: blankA3NameS,
      listing,
      meterByPx,
      orientation: "HORIZONTAL",
    });

    onCreated?.(entity);
    onClose?.();
  }

  // Empty 3D reconstruction: a white page flagged `isReconstruction3d`, with
  // no scale — the photos / the video are added (and the model loaded) from
  // the Reconstruction 3D tool, opened right away in the Fonds de plan
  // module.
  async function handleCreateReconstruction3d() {
    const { pixelWidth, pixelHeight } = getBlankBaseMapGeometry({
      format: "paysage",
      size: "A3",
      scale: 50,
    });

    const entity = await createBaseMapFromImage({
      whitePage: { width: pixelWidth, height: pixelHeight },
      name: reconstructionNameS,
      listing,
      orientation: "HORIZONTAL",
    });
    if (entity?.id) {
      await db.baseMaps.update(entity.id, { isReconstruction3d: true });
      dispatch(triggerBaseMapsUpdate());
      if (selectedViewerKey === "BASE_MAPS") {
        dispatch(setSelectedMenuItemKey(RECONSTRUCTION_3D_TOOL_KEY));
      }
    }

    onCreated?.(entity);
    onClose?.();
  }

  // Empty orthomosaic: a white page flagged `isOrthophoto`, with no scale —
  // the photos are added (and the mosaic generated) from the Orthophotos
  // tool, opened right away in the Fonds de plan module.
  async function handleCreateOrthophoto() {
    const { pixelWidth, pixelHeight } = getBlankBaseMapGeometry({
      format: "paysage",
      size: "A3",
      scale: 50,
    });

    const entity = await createBaseMapFromImage({
      whitePage: { width: pixelWidth, height: pixelHeight },
      name: orthophotoNameS,
      listing,
      orientation: "HORIZONTAL",
    });
    if (entity?.id) {
      await db.baseMaps.update(entity.id, { isOrthophoto: true });
      dispatch(triggerBaseMapsUpdate());
      if (selectedViewerKey === "BASE_MAPS") {
        dispatch(setSelectedMenuItemKey(ORTHOPHOTOS_TOOL_KEY));
      }
    }

    onCreated?.(entity);
    onClose?.();
  }

  function handleToggleOtherMethods() {
    setOpenOtherMethods((open) => !open);
  }

  // image flow: name, orientation and optional scale come from the dialog
  // (file: the rectified photo, when the dialog's « Redresser » was used)
  async function handleCreateFromImage({
    name,
    orientation,
    meterByPx,
    file,
    quad,
  }) {
    const createdFrom = imageIsPhoto ? await createPhotoSource({ quad }) : null;

    const _entity = await createBaseMapFromImage({
      file: file ?? imageFile,
      name,
      listing,
      meterByPx,
      orientation,
      ...(imageIsPhoto && { source: "photo" }),
      ...(createdFrom && { createdFrom }),
    });

    // clean
    setImageFile(null);

    // notify parent (portfolio editor)
    onCreated?.(_entity);
    if (onClose) onClose();
  }

  function handleFavoriteCreated(entity) {
    onCreated?.(entity);
    onClose?.();
  }

  function handleSatelliteCreated(entity) {
    setOpenSatellite(false);
    onCreated?.(entity);
    onClose?.();
  }

  async function handleScene3dCreated(entity) {
    // Model dropped on the 3D scene with a reference point picked: the base
    // map lands on it (its centre, at the altitude of the point).
    const position = pendingDropPositionRef.current;
    pendingDropPositionRef.current = null;
    if (position && entity?.id) {
      await setBaseMapPositionService({
        baseMapId: entity.id,
        position,
        dispatch,
      });
    }
    setOpenScene3d(false);
    setScene3dResource(null);
    setScene3dFiles(null);
    onCreated?.(entity);
    onClose?.();
  }

  function handleScene3dClose() {
    pendingDropPositionRef.current = null;
    setOpenScene3d(false);
    setScene3dResource(null);
    setScene3dFiles(null);
  }

  function handleScanResourceSelect(resource) {
    setScene3dResource(resource);
    setOpenScanResource(false);
    setOpenScene3d(true);
    return true;
  }

  // render

  return (
    <>
      <Box
        sx={{
          width: 1,
          height: 1,
          position: "relative",
          bgcolor: "background.default",
          backgroundImage:
            "radial-gradient(circle, rgba(120,120,140,0.18) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
        }}
      >
        {showClose && !isMobile && (
          <Box sx={{ position: "absolute", top: 0, right: 0, p: 2, zIndex: 2 }}>
            <Button
              variant="outlined"
              color="secondary"
              endIcon={<CloseIcon />}
              onClick={onClose}
            >
              {closeS}
            </Button>
          </Box>
        )}

        <Box
          sx={{
            width: 1,
            height: 1,
            overflow: "auto",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <Box
            sx={{
              m: "auto",
              width: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 2.5,
              py: isMobile ? 2 : 5,
              px: 2,
            }}
          >
            {/* Phone header: title + close button, in the flow */}

            {isMobile && (
              <Box
                sx={{
                  width: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 1,
                }}
              >
                <Typography variant="h6" sx={{ fontWeight: 600 }}>
                  {mobileTitleS}
                </Typography>
                {showClose && (
                  <Button
                    variant="outlined"
                    color="secondary"
                    size="small"
                    endIcon={<CloseIcon />}
                    onClick={onClose}
                    sx={{ flexShrink: 0 }}
                  >
                    {closeS}
                  </Button>
                )}
              </Box>
            )}

            {/* Main drop zone (desktop) */}

            {!isMobile && (
              <Paper
                elevation={3}
                sx={{ width: 1, maxWidth: 560, borderRadius: "12px", p: 2 }}
              >
                <ContainerFilesSelectorV2
                  callToActionLabel={dropTitleS}
                  subLabel={dropSubtitleS}
                  accept={DROP_ACCEPT}
                  onFilesChange={handleDropZoneFiles}
                  sxDropZone={{
                    minHeight: 220,
                    borderColor: (theme) =>
                      alpha(theme.palette.secondary.main, 0.5),
                  }}
                />
              </Paper>
            )}

            {/* Destination listing */}

            {listings?.length > 0 && (
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexWrap: "wrap",
                  gap: 1,
                  px: 2,
                }}
              >
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {storeInS}
                </Typography>
                <SelectorBaseMapListingChipsRow
                  listings={listings}
                  selectedListingId={listing?.id}
                  onSelect={handleListingSelect}
                />
              </Box>
            )}

            {/* No folder yet: name of the one created with the base map */}

            {hasNoListing && (
              <Box
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 0.5,
                  px: 2,
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    gap: 1,
                  }}
                >
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    {storeInS}
                  </Typography>
                  <TextField
                    size="small"
                    label={newListingLabelS}
                    placeholder={defaultListingName}
                    value={newListingName ?? defaultListingName}
                    onChange={handleNewListingNameChange}
                    sx={{ minWidth: 260 }}
                  />
                </Box>
                <Typography variant="caption" sx={{ color: "text.disabled" }}>
                  {newListingHelperS}
                </Typography>
              </Box>
            )}

            {/* Other creation options: main methods, then the collapsible
                « Autres méthodes » sub-section */}

            {!isMobile && (
              <Divider sx={{ width: 1, maxWidth: 720, my: 1 }}>
                <Typography
                  variant="overline"
                  sx={{ color: "text.disabled", letterSpacing: 1 }}
                >
                  {orCreateFromS}
                </Typography>
              </Divider>
            )}

            <Box sx={cardsSx}>
              {/* Phone only: camera shot, then the file import standing in
                  for the drop zone */}
              {isMobile && (
                <CardCreateBaseMapOption
                  fullWidth
                  title={photoTitleS}
                  subtitle={photoSubtitleS}
                  illustration={<IllustrationCamera />}
                  actions={
                    <>
                      <Button
                        variant="contained"
                        color="secondary"
                        size="small"
                        onClick={() => cameraInputRef.current?.click()}
                      >
                        {photoActionS}
                      </Button>
                      <Button
                        variant="outlined"
                        color="inherit"
                        size="small"
                        onClick={() => photoInputRef.current?.click()}
                      >
                        {photoGalleryS}
                      </Button>
                    </>
                  }
                />
              )}
              {isMobile && (
                <CardCreateBaseMapOption
                  fullWidth
                  title={importTitleS}
                  subtitle={importSubtitleS}
                  illustration={<IllustrationImportFile />}
                  actions={
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      onClick={() => importInputRef.current?.click()}
                    >
                      {importActionS}
                    </Button>
                  }
                />
              )}
              <CardCreateBaseMapOption
                fullWidth={isMobile}
                title={pdfTitleS}
                subtitle={pdfSubtitleS}
                illustration={<IllustrationPdf />}
                actions={
                  <>
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      onClick={() => pdfInputRef.current?.click()}
                    >
                      {deviceS}
                    </Button>
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      onClick={() => setOpenPdfResource(true)}
                    >
                      {resourcesS}
                    </Button>
                  </>
                }
              />
              <CardCreateBaseMapOption
                fullWidth={isMobile}
                title={imageTitleS}
                subtitle={imageSubtitleS}
                illustration={<IllustrationImage />}
                actions={
                  <Button
                    variant="outlined"
                    color="inherit"
                    size="small"
                    onClick={() => imageInputRef.current?.click()}
                  >
                    {deviceS}
                  </Button>
                }
              />
              {/* Desktop: photo from a file (the phone has its camera card) */}
              {!isMobile && (
                <CardCreateBaseMapOption
                  title={photoSourceTitleS}
                  subtitle={photoSourceSubtitleS}
                  illustration={<IllustrationPhoto />}
                  actions={
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      onClick={() => photoInputRef.current?.click()}
                    >
                      {deviceS}
                    </Button>
                  }
                />
              )}
              <CardCreateBaseMapOption
                fullWidth={isMobile}
                title={blankTitleS}
                subtitle={blankSubtitleS}
                illustration={<IllustrationBlankPage />}
                actions={
                  <>
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      startIcon={<LandscapeIcon />}
                      onClick={handleCreateBlankA3}
                    >
                      {a3S}
                    </Button>
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      onClick={() => setOpenBlank(true)}
                    >
                      {otherS}
                    </Button>
                  </>
                }
              />
              <CardCreateBaseMapOption
                fullWidth={isMobile}
                title={reperagePlanTitleS}
                subtitle={reperagePlanSubtitleS}
                illustration={<IllustrationReperagePlan />}
                actions={
                  <Button
                    variant="outlined"
                    color="inherit"
                    size="small"
                    disabled={loadingReperagePlan}
                    onClick={() => reperagePlanInputRef.current?.click()}
                  >
                    {loadingReperagePlan ? reperagePlanLoadingS : deviceS}
                  </Button>
                }
              />
              {/* Favorite base maps of the device (none: no card) */}
              <CardCreateBaseMapFromFavorites
                fullWidth={isMobile}
                listing={listing}
                onCreated={handleFavoriteCreated}
              />
              <CardCreateBaseMapOption
                fullWidth={isMobile}
                title={satelliteTitleS}
                subtitle={satelliteSubtitleS}
                illustration={<IllustrationSatellite />}
                actions={
                  <Button
                    variant="outlined"
                    color="inherit"
                    size="small"
                    onClick={() => setOpenSatellite(true)}
                  >
                    {chooseZoneS}
                  </Button>
                }
              />
            </Box>

            {/* Complementary methods */}

            <Box
              onClick={handleToggleOtherMethods}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                cursor: "pointer",
                color: "text.secondary",
                userSelect: "none",
                "&:hover": { color: "text.primary" },
              }}
            >
              <Typography variant="overline" sx={{ letterSpacing: 1 }}>
                {otherMethodsS}
              </Typography>
              {openOtherMethods ? (
                <ExpandLessIcon fontSize="small" />
              ) : (
                <ExpandMoreIcon fontSize="small" />
              )}
            </Box>

            <Collapse in={openOtherMethods} unmountOnExit sx={{ width: 1 }}>
              <Box sx={{ ...cardsSx, mx: "auto" }}>
                <CardCreateBaseMapOption
                  fullWidth={isMobile}
                  title={orthophotoTitleS}
                  subtitle={orthophotoSubtitleS}
                  illustration={<IllustrationOrthophoto />}
                  actions={
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      onClick={handleCreateOrthophoto}
                    >
                      {orthophotoCreateS}
                    </Button>
                  }
                />
                <CardCreateBaseMapOption
                  fullWidth={isMobile}
                  title={reconstructionTitleS}
                  subtitle={reconstructionSubtitleS}
                  illustration={<IllustrationReconstruction3d />}
                  actions={
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      onClick={handleCreateReconstruction3d}
                    >
                      {orthophotoCreateS}
                    </Button>
                  }
                />
                <CardCreateBaseMapOption
                  fullWidth={isMobile}
                  title={scene3dTitleS}
                  subtitle={scene3dSubtitleS}
                  illustration={<IllustrationScene3d />}
                  actions={
                    <>
                      <Button
                        variant="outlined"
                        color="inherit"
                        size="small"
                        onClick={() => setOpenScene3d(true)}
                      >
                        {deviceS}
                      </Button>
                      {hasScanResources && (
                        <Button
                          variant="outlined"
                          color="inherit"
                          size="small"
                          onClick={() => setOpenScanResource(true)}
                        >
                          {resourcesS}
                        </Button>
                      )}
                    </>
                  }
                />
                <CardCreateBaseMapOption
                  fullWidth={isMobile}
                  title="Fichier DXF"
                  subtitle="Calques et annotations 2D"
                  illustration={<IllustrationDwg />}
                  actions={
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      onClick={() => dxfInputRef.current?.click()}
                    >
                      {deviceS}
                    </Button>
                  }
                />
                <CardCreateBaseMapOption
                  fullWidth={isMobile}
                  title="Fichier SVG"
                  subtitle="Calques et annotations 2D"
                  illustration={<IllustrationDwg />}
                  actions={
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      onClick={() => svgInputRef.current?.click()}
                    >
                      {deviceS}
                    </Button>
                  }
                />
                <CardCreateBaseMapOption
                  fullWidth={isMobile}
                  title={dwgTitleS}
                  subtitle={dwgSubtitleS}
                  illustration={<IllustrationDwg />}
                  badge={soonS}
                  disabled
                  actions={
                    <Button
                      variant="outlined"
                      color="inherit"
                      size="small"
                      disabled
                    >
                      {deviceS}
                    </Button>
                  }
                />
              </Box>
            </Collapse>
          </Box>
        </Box>

        {/* Hidden per-card file inputs */}

        <input
          ref={dxfInputRef}
          type="file"
          accept=".dxf"
          style={{ display: "none" }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) setDxfFile(file);
          }}
        />

        <input
          ref={svgInputRef}
          type="file"
          accept=".svg"
          style={{ display: "none" }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) setSvgFile(file);
          }}
        />

        <input
          ref={reperagePlanInputRef}
          type="file"
          accept=".zip"
          style={{ display: "none" }}
          onChange={handleReperagePlanInputChange}
        />

        <input
          ref={pdfInputRef}
          type="file"
          accept=".pdf"
          style={{ display: "none" }}
          onChange={handlePdfInputChange}
        />
        <input
          ref={imageInputRef}
          type="file"
          accept=".png,.jpg,.jpeg"
          style={{ display: "none" }}
          onChange={handleImageInputChange}
        />
        {/* « Photo » source: a photo file, then the photo flow */}
        <input
          ref={photoInputRef}
          type="file"
          accept=".png,.jpg,.jpeg"
          style={{ display: "none" }}
          onChange={handlePhotoInputChange}
        />
        {/* phone: rear camera shot, then the photo flow */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: "none" }}
          onChange={handlePhotoInputChange}
        />
        {/* phone: any supported file, format recognised like a drop */}
        <input
          ref={importInputRef}
          type="file"
          accept={DROP_ACCEPT}
          multiple
          style={{ display: "none" }}
          onChange={handleImportInputChange}
        />
      </Box>

      {/* Load the DXF import module only for a requested import. */}
      {dxfFile && (
        <Suspense fallback={null}>
          <DialogCreateBaseMapFromDxf
            file={dxfFile}
            listing={listing}
            onClose={() => setDxfFile(null)}
            onCreated={(entity) => {
              setDxfFile(null);
              onCreated?.(entity);
              onClose?.();
            }}
          />
        </Suspense>
      )}

      {/* Same lazy loading for the SVG import module. */}
      {svgFile && (
        <Suspense fallback={null}>
          <DialogCreateBaseMapFromSvg
            file={svgFile}
            listing={listing}
            onClose={() => setSvgFile(null)}
            onCreated={(entity) => {
              setSvgFile(null);
              onCreated?.(entity);
              onClose?.();
            }}
          />
        </Suspense>
      )}

      {/* Creation dialog (image flow) */}
      {imageFile && (
        <DialogCreateBaseMapFromImage
          file={imageFile}
          listing={listing}
          isPhoto={imageIsPhoto}
          onClose={() => setImageFile(null)}
          onCreate={handleCreateFromImage}
        />
      )}

      <DialogCreateBlankBaseMap
        open={openBlank}
        onClose={() => setOpenBlank(false)}
        listing={listing}
        onCreated={(entity) => {
          onCreated?.(entity);
          if (onClose) onClose();
        }}
      />

      <DialogCreateBaseMapFromSatellite
        open={openSatellite}
        onClose={() => setOpenSatellite(false)}
        listing={listing}
        onCreated={handleSatelliteCreated}
      />

      <DialogCreateBaseMapFromScene3d
        open={openScene3d}
        onClose={handleScene3dClose}
        listing={listing}
        onCreated={handleScene3dCreated}
        scanResource={scene3dResource}
        initialFiles={scene3dFiles}
      />

      <DialogSelectPdfResource
        open={openScanResource}
        onClose={() => setOpenScanResource(false)}
        onSelect={handleScanResourceSelect}
        filter={isLocalScanResource}
        title={scanResourcesTitleS}
        emptyLabel={noScanResourceS}
      />

      <DialogSelectPdfResource
        open={openPdfResource}
        onClose={() => setOpenPdfResource(false)}
        onSelect={handlePdfResourceSelect}
      />
    </>
  );
}
