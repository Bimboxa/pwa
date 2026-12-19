import { useEffect, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { nanoid } from "@reduxjs/toolkit";

import {
  triggerAnnotationsUpdate,
  triggerAnnotationTemplatesUpdate,
} from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { setShowCreateBaseMapSection } from "Features/mapEditor/mapEditorSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useUserEmail from "Features/auth/hooks/useUserEmail";
import useObjectsTargetListings from "Features/objectsLibrary/hooks/useObjectsTargetListings";
import useReferencePoints from "Features/referencePoints/hooks/useReferencePoints";

import {
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  MenuItem,
  Paper,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AccountTreeIcon from "@mui/icons-material/AccountTree";
import CloseIcon from "@mui/icons-material/Close";
import LayersIcon from "@mui/icons-material/Layers";
import ViewInArIcon from "@mui/icons-material/ViewInAr";
import FormatListBulletedIcon from "@mui/icons-material/FormatListBulleted";

import SectionGlbLayers from "Features/glbLayers/components/SectionGlbLayers";
import DialogGeneric from "Features/layout/components/DialogGeneric";

import createGlbLayersAnnotationsService from "Features/glbLayers/services/createGlbLayersAnnotationsService";
import readGlbLayersService from "Features/glbLayers/services/readGlbLayersService";
import getDefaultLocatedEntityModel from "Features/listings/utils/getDefaultLocatedEntityModel";
import { setPendingBaseMapDropFiles } from "Features/mapEditor/services/pendingBaseMapDropFiles";
import createObject3DDropAnnotationsService from "Features/object3D/services/createObject3DDropAnnotationsService";
import createObject3DEntityField from "Features/object3D/utils/createObject3DEntityField";
import testIsGlb from "Features/object3D/utils/testIsGlb";
import testIsObj from "Features/object3D/utils/testIsObj";
import { formatReferencePointCoords } from "Features/referencePoints/utils/referencePointUserCoords";

import getBaseMapForRender from "../js/utilsAnnotationsManager/getBaseMapForRender";
import pixelToWorld from "../js/utilsAnnotationsManager/pixelToWorld";
import getObject3DPlacementAtWorldPoint from "../utils/getObject3DPlacementAtWorldPoint";

const CHOICE_OBJECT = "OBJECT";
const CHOICE_BASE_MAP = "BASE_MAP";
const CHOICE_LAYERS = "LAYERS";

// Same fallback as getObject3DAnnotationRectanglePointsFromOnePoint (meters).
const FALLBACK_FOOTPRINT_M = 0.5;
// Heights below this (meters) are treated as "on the baseMap plane".
const MIN_OFFSET_Z_M = 0.005;
// Name of the listing created along when the scope has no annotations list.
const DEFAULT_LISTING_NAME = "Repérage";
// Layered GLB: name of the layer of the elements that belong to none, and
// color of a layer whose elements carry no material color.
const DEFAULT_LAYER_NAME = "Sans calque";
const DEFAULT_LAYER_COLOR = "#9e9e9e";

const formatMeters = (v) => (v ?? 0).toFixed(2).replace(".", ",");

function getHostGeometry(host) {
  const meterByPx = host?.getMeterByPx?.() ?? host?.meterByPx;
  const imageSize = host?.getImageSize?.() ?? host?.image?.imageSize;
  if (!meterByPx || !imageSize?.width || !imageSize?.height) return null;
  return { meterByPx, imageSize };
}

// Selectable option tile ("3D object" / "base map" / "annotations by layer").
function CardChoice({
  title,
  subtitle,
  icon: Icon,
  selected,
  disabled,
  onClick,
  sx,
}) {
  return (
    <Paper
      variant="outlined"
      onClick={disabled ? undefined : onClick}
      sx={{
        flex: 1,
        minWidth: 0,
        ...sx,
        p: 1.5,
        display: "flex",
        alignItems: "center",
        gap: 1.5,
        borderRadius: 2,
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.5 : 1,
        borderColor: selected ? "primary.main" : "divider",
        boxShadow: (theme) =>
          selected ? `0 0 0 1px ${theme.palette.primary.main}` : "none",
        bgcolor: selected ? "action.selected" : "background.paper",
      }}
    >
      <Icon
        sx={{
          fontSize: 32,
          color: selected ? "primary.main" : "text.disabled",
        }}
      />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {subtitle}
        </Typography>
      </Box>
    </Paper>
  );
}

// Dialog opened for EVERY model file (.obj / .glb) dropped on the 3D scene
// (`drop` = { files, allFiles, target } from useBaseMapFileDropHandlers, null
// = closed). It shows the top view of each model and asks:
// - what the model becomes: a 3D object (OBJECT_3D annotation, with its
//   annotation template, in a listing — created along when the scope has
//   none), a base map (« Scène 3D » creation flow) or — a single model
//   organized by layers (docs/threed/GLB_LAYERS.md) — one annotation
//   template per layer and one annotation mesh per element;
// - where it lands: under the cursor, or on a reference point of the scope
//   (one row of chips per model).
export default function DialogObject3DDropChoice({
  drop,
  baseMaps,
  preferredBaseMapId,
  onClose,
}) {
  const dispatch = useDispatch();

  // strings

  const unreadableS = "Impossible de lire le fichier 3D.";
  const createFailedS = "L'objet 3D n'a pas pu être créé.";
  const loadingS = "Lecture du modèle…";
  const dropOnS = "Déposer sur";
  const objectTitleS = "Objet 3D";
  const baseMapTitleS = "Fond de plan";
  const baseMapSubtitleS = "Le modèle devient un nouveau fond de plan.";
  const baseMapSingleS = "Un seul modèle à la fois.";
  const objectNoBaseMapS = "Créez d'abord un fond de plan.";
  const layersTitleS = "Annotations par calque";
  const layersSubtitleS =
    "Un gabarit par calque du modèle, une annotation par élément.";
  const layersFailedS = "Les annotations n'ont pas pu être créées.";
  const listingLayersS = "Les gabarits seront créés dans la liste";
  const noHostS =
    "Aucun fond de plan horizontal avec une échelle à cet endroit : choisissez un autre point.";
  const listingS = "Le gabarit sera créé dans la liste";
  const newListingS = "nouvelle liste";
  const defaultPositionS = "Position par défaut";
  const underCursorS = "Sous le curseur";
  const cancelS = "Annuler";
  const confirmS = "Valider";

  // data

  const appConfig = useAppConfig();
  const { value: userEmail } = useUserEmail();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);
  const selectedListingId = useSelector((s) => s.listings.selectedListingId);
  const listings = useObjectsTargetListings();
  const referencePoints = useReferencePoints({ enabled: Boolean(drop) });

  // state

  // null while the files are read; then [{ label, object3D, glbLayers }]
  // (readable ones) — glbLayers: the layers of the model (getGlbLayers), null
  // when it has none.
  const [drafts, setDrafts] = useState(null);
  // index of a layer → true when left out of the import
  const [uncheckedLayers, setUncheckedLayers] = useState({});
  const [choice, setChoice] = useState(null);
  // index of the model → id of its reference point (none = default spot)
  const [pointIdByIndex, setPointIdByIndex] = useState({});
  const [pickedListingId, setPickedListingId] = useState(null);
  const [isCreating, setIsCreating] = useState(false);

  // helpers

  const open = Boolean(drop);
  const hasBaseMap = (baseMaps?.length ?? 0) > 0;
  const isSingle = drafts?.length === 1;
  const canBeObject = hasBaseMap;
  const canBeBaseMap = isSingle;
  // Layers of the model (a single one): the choice is offered as soon as the
  // model has some, and preselected when the file really declares layers.
  const glbLayers = isSingle ? (drafts[0].glbLayers ?? null) : null;
  const layerItems = (glbLayers?.layers ?? []).map((layer) => {
    const elements = layer.elements.filter((element) => !element.isTooDense);
    return {
      label: layer.name || DEFAULT_LAYER_NAME,
      color: layer.color ?? DEFAULT_LAYER_COLOR,
      elements,
      elementCount: elements.length,
      skippedCount: layer.elements.length - elements.length,
    };
  });
  const hasLayers = layerItems.some((layer) => layer.elementCount > 0);
  const canBeLayers = hasLayers && hasBaseMap;
  const selectedLayerItems = layerItems.filter(
    (layer, index) => layer.elementCount > 0 && !uncheckedLayers[index]
  );
  const effectiveChoice =
    choice ??
    (canBeLayers && glbLayers.isStructured
      ? CHOICE_LAYERS
      : canBeObject
        ? CHOICE_OBJECT
        : canBeBaseMap
          ? CHOICE_BASE_MAP
          : null);
  // The model lands on a base map (object / layers), or becomes one.
  const isOnBaseMapChoice =
    effectiveChoice === CHOICE_OBJECT || effectiveChoice === CHOICE_LAYERS;

  const titleS =
    (drop?.files?.length ?? 0) > 1
      ? "Que faire de ces modèles 3D ?"
      : "Que faire de ce modèle 3D ?";
  const objectSubtitleS = isSingle
    ? "Le modèle est posé sur le fond de plan."
    : "Les modèles sont posés sur le fond de plan.";

  // Default spot of an object: under the cursor, else the centre of the
  // preferred base map (selected in 3D / main).
  const fallbackHost = baseMaps?.find((b) => b.id === preferredBaseMapId);
  const cursorPlacement = drop?.target?.host
    ? drop.target
    : fallbackHost
      ? { host: fallbackHost, xNorm: 0.5, yNorm: 0.5, offset: 0 }
      : null;
  const defaultChipS =
    effectiveChoice === CHOICE_BASE_MAP
      ? defaultPositionS
      : drop?.target?.host
        ? underCursorS
        : fallbackHost?.name
          ? `Centre de « ${fallbackHost.name} »`
          : underCursorS;

  const getReferencePoint = (index) =>
    referencePoints.find((p) => p.id === pointIdByIndex[index]) ?? null;

  // { host, xNorm, yNorm, offset, isOnPoint } | null
  const getObjectPlacement = (index) => {
    const point = getReferencePoint(index);
    if (!point) return cursorPlacement;
    const placement = getObject3DPlacementAtWorldPoint(point, baseMaps);
    return placement ? { ...placement, isOnPoint: true } : null;
  };

  const objectPlacements =
    isOnBaseMapChoice && drafts
      ? drafts.map((_, index) => {
          const placement = getObjectPlacement(index);
          return placement && getHostGeometry(placement.host)
            ? placement
            : null;
        })
      : [];
  const hasMissingHost = objectPlacements.some((p) => !p);

  // Listing of the new template: the one picked here, else the selected one,
  // else the first annotations list of the scope — none = created along.
  const targetListing =
    listings.find((l) => l.id === pickedListingId) ??
    listings.find((l) => l.id === selectedListingId) ??
    listings[0] ??
    null;

  const canConfirm =
    !isCreating &&
    Boolean(drafts?.length) &&
    ((effectiveChoice === CHOICE_OBJECT && !hasMissingHost) ||
      (effectiveChoice === CHOICE_LAYERS &&
        !hasMissingHost &&
        selectedLayerItems.length > 0) ||
      effectiveChoice === CHOICE_BASE_MAP);

  // effects

  // Reads the dropped files once per drop: bbox + top view image.
  useEffect(() => {
    setDrafts(null);
    setChoice(null);
    setPointIdByIndex({});
    setUncheckedLayers({});
    setPickedListingId(null);
    setIsCreating(false);
    const files = drop?.files;
    if (!files?.length) return;
    let cancelled = false;
    (async () => {
      const next = [];
      for (const file of files) {
        try {
          const object3D = await createObject3DEntityField(file);
          if (object3D) {
            next.push({
              label: (file.name || "").replace(/\.[^.]+$/, "") || "Objet 3D",
              object3D,
              // Only a single model can be imported by layers.
              glbLayers:
                files.length === 1
                  ? await readGlbLayersService(object3D.file)
                  : null,
            });
          }
        } catch (error) {
          console.error("[DialogObject3DDropChoice] unreadable model", error);
        }
      }
      if (cancelled) return;
      if (next.length < files.length)
        dispatch(setToaster({ message: unreadableS, isError: true }));
      if (next.length === 0) onClose?.();
      else setDrafts(next);
    })();
    return () => {
      cancelled = true;
    };
    // onClose / strings: stable enough, the drop object is the trigger
  }, [drop]);

  // handlers

  function handlePointClick(index, pointId) {
    setPointIdByIndex((prev) => ({ ...prev, [index]: pointId }));
  }

  function handleLayerToggle(index) {
    setUncheckedLayers((prev) => ({ ...prev, [index]: !prev[index] }));
  }

  function handleCreateBaseMap() {
    const point = getReferencePoint(0);
    // The stored file is always a glb (a .obj was converted at read time);
    // the other dropped files (textures…) follow.
    const otherFiles = (drop?.allFiles ?? []).filter(
      (file) => !testIsGlb(file) && !testIsObj(file)
    );
    setPendingBaseMapDropFiles(
      [drafts[0].object3D.file, ...otherFiles],
      point ? { position: { x: point.x, y: point.y, z: point.z } } : null
    );
    dispatch(setShowCreateBaseMapSection(true));
    onClose?.();
  }

  // Listing row created along with the templates when the scope has no
  // annotations list yet (null: the target listing exists).
  function getNewListing() {
    if (targetListing) return null;
    const entityModel = getDefaultLocatedEntityModel(appConfig);
    return {
      id: nanoid(),
      name: DEFAULT_LISTING_NAME,
      projectId,
      scopeId,
      canCreateItem: true,
      table: entityModel?.defaultTable ?? "entities",
      ...(entityModel && {
        entityModel,
        entityModelKey: entityModel.key,
      }),
    };
  }

  // Under the cursor only a height ABOVE the plane counts; a reference
  // point is exact, below the plane included.
  function getPlacementOffsetZ(placement) {
    const hasOffset = placement.isOnPoint
      ? Math.abs(placement.offset) > MIN_OFFSET_Z_M
      : placement.offset > MIN_OFFSET_Z_M;
    return hasOffset ? placement.offset : null;
  }

  async function handleCreateLayers() {
    const [placement] = objectPlacements;
    const { host } = placement;
    const metrics = getBaseMapForRender(host);
    // Landing spot in the base map local frame (meters).
    const local = pixelToWorld(
      {
        x: placement.xNorm * metrics.imageWidth,
        y: placement.yNorm * metrics.imageHeight,
      },
      metrics
    );

    setIsCreating(true);
    let result = null;
    try {
      result = await createGlbLayersAnnotationsService({
        layers: selectedLayerItems.map((layer) => ({
          label: layer.label,
          color: layer.color,
          elements: layer.elements.map((element) => ({
            label: element.name,
            positions: element.positions,
          })),
        })),
        bbox: glbLayers.bbox,
        point: { ...local, z: getPlacementOffsetZ(placement) ?? 0 },
        metrics,
        baseMapId: host.id,
        listingId: targetListing?.id,
        newListing: getNewListing(),
        projectId,
        layerId: activeLayerId,
        createdBy: userEmail,
      });
    } catch (error) {
      console.error("[DialogObject3DDropChoice] layers import failed", error);
    }
    if (!result) {
      setIsCreating(false);
      dispatch(setToaster({ message: layersFailedS, isError: true }));
      return;
    }

    dispatch(triggerAnnotationsUpdate());
    dispatch(triggerAnnotationTemplatesUpdate());
    const annotationCount = result.annotations.length;
    const templateCount = result.templateCount + result.reusedTemplateCount;
    const skippedS = result.skippedCount
      ? ` (${result.skippedCount} ${result.skippedCount > 1 ? "éléments ignorés" : "élément ignoré"})`
      : "";
    dispatch(
      setToaster({
        message: `${annotationCount} ${annotationCount > 1 ? "annotations créées" : "annotation créée"} dans ${templateCount} ${templateCount > 1 ? "gabarits" : "gabarit"}${skippedS}.`,
      })
    );
    onClose?.();
  }

  async function handleCreateObjects() {
    const items = drafts.map((draft, index) => {
      const placement = objectPlacements[index];
      const { meterByPx, imageSize } = getHostGeometry(placement.host);
      const wN =
        (draft.object3D.bbox?.width || FALLBACK_FOOTPRINT_M) /
        meterByPx /
        imageSize.width;
      const hN =
        (draft.object3D.bbox?.depth || FALLBACK_FOOTPRINT_M) /
        meterByPx /
        imageSize.height;
      const offsetZ = getPlacementOffsetZ(placement);
      return {
        label: draft.label,
        object3D: draft.object3D,
        baseMapId: placement.host.id,
        bbox: {
          x: placement.xNorm - wN / 2,
          y: placement.yNorm - hN / 2,
          width: wN,
          height: hN,
        },
        ...(offsetZ !== null ? { offsetZ } : {}),
        ...(activeLayerId ? { layerId: activeLayerId } : {}),
      };
    });

    // No annotations list in the scope yet: created with the template and
    // the annotation, in the same write.
    const newListing = getNewListing();

    setIsCreating(true);
    let result = null;
    try {
      result = await createObject3DDropAnnotationsService({
        items,
        listingId: targetListing?.id,
        newListing,
        projectId,
        createdBy: userEmail,
      });
    } catch (error) {
      console.error("[DialogObject3DDropChoice] creation failed", error);
    }
    if (!result) {
      setIsCreating(false);
      dispatch(setToaster({ message: createFailedS, isError: true }));
      return;
    }

    dispatch(triggerAnnotationsUpdate());
    dispatch(triggerAnnotationTemplatesUpdate());
    // Single object: select it right away, as the 2D drop does.
    if (result.annotations.length === 1) {
      const [created] = result.annotations;
      dispatch(
        setSelectedItem({
          id: created.id,
          nodeId: created.id,
          type: "NODE",
          nodeType: "ANNOTATION",
          annotationType: "OBJECT_3D",
          listingId: result.listingId,
          annotationTemplateId: created.annotationTemplateId,
          pointId: null,
          partId: null,
          partType: null,
        })
      );
    }
    onClose?.();
  }

  function handleConfirm() {
    if (!canConfirm) return;
    if (effectiveChoice === CHOICE_BASE_MAP) handleCreateBaseMap();
    else if (effectiveChoice === CHOICE_LAYERS) handleCreateLayers();
    else handleCreateObjects();
  }

  // render

  const imageHeight = isSingle ? 200 : 72;

  return (
    <DialogGeneric open={open} onClose={onClose} maxWidth={false}>
      <Box
        sx={{
          p: 3,
          width: 560,
          maxWidth: 1,
          position: "relative",
          overflowY: "auto",
        }}
      >
        <IconButton
          size="small"
          onClick={() => onClose?.()}
          sx={{ position: "absolute", top: 12, right: 12 }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
        <Typography variant="h6" sx={{ mb: 2, pr: 4 }}>
          {titleS}
        </Typography>

        {!drafts && (
          <Box
            sx={{
              height: 200,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 1.5,
            }}
          >
            <CircularProgress size={28} />
            <Typography variant="body2" color="text.secondary">
              {loadingS}
            </Typography>
          </Box>
        )}

        {drafts && (
          <>
            {/* models: top view + landing spot */}
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {drafts.map((draft, index) => {
                const bbox = draft.object3D.bbox;
                const selectedPointId = getReferencePoint(index)?.id ?? null;
                const showChips =
                  referencePoints.length > 0 &&
                  (isOnBaseMapChoice || index === 0);
                return (
                  <Box
                    key={index}
                    sx={{
                      display: "flex",
                      flexDirection: isSingle ? "column" : "row",
                      gap: 1.5,
                    }}
                  >
                    <Box
                      sx={{
                        width: isSingle ? 1 : 96,
                        height: imageHeight,
                        flexShrink: 0,
                        borderRadius: 1,
                        bgcolor: "action.hover",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      {draft.object3D.topViewDataUrl ? (
                        <Box
                          component="img"
                          src={draft.object3D.topViewDataUrl}
                          alt={draft.label}
                          sx={{
                            maxWidth: 1,
                            maxHeight: 1,
                            objectFit: "contain",
                          }}
                        />
                      ) : (
                        <ViewInArIcon sx={{ color: "text.disabled" }} />
                      )}
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "baseline",
                          gap: 1,
                        }}
                      >
                        <Typography
                          variant="body2"
                          noWrap
                          sx={{ fontWeight: 600 }}
                        >
                          {draft.label}
                        </Typography>
                        {bbox && (
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            noWrap
                          >
                            {`${formatMeters(bbox.width)} × ${formatMeters(bbox.depth)} × ${formatMeters(bbox.height)} m`}
                          </Typography>
                        )}
                      </Box>
                      {showChips && (
                        <Box
                          sx={{
                            mt: 1,
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: 0.75,
                          }}
                        >
                          <Typography variant="caption" color="text.secondary">
                            {dropOnS}
                          </Typography>
                          <Chip
                            size="small"
                            label={defaultChipS}
                            color={selectedPointId ? "default" : "primary"}
                            variant={selectedPointId ? "outlined" : "filled"}
                            onClick={() => handlePointClick(index, null)}
                          />
                          {referencePoints.map((point) => {
                            const selected = point.id === selectedPointId;
                            return (
                              <Tooltip
                                key={point.id}
                                title={formatReferencePointCoords(point)}
                              >
                                <Chip
                                  size="small"
                                  label={point.name}
                                  color={selected ? "primary" : "default"}
                                  variant={selected ? "filled" : "outlined"}
                                  onClick={() =>
                                    handlePointClick(index, point.id)
                                  }
                                />
                              </Tooltip>
                            );
                          })}
                        </Box>
                      )}
                      {isOnBaseMapChoice && !objectPlacements[index] && (
                        <Typography
                          variant="caption"
                          color="warning.main"
                          sx={{ display: "block", mt: 0.5 }}
                        >
                          {noHostS}
                        </Typography>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Box>

            {/* what the model becomes */}
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, mt: 2.5 }}>
              {hasLayers && (
                <CardChoice
                  title={layersTitleS}
                  subtitle={canBeLayers ? layersSubtitleS : objectNoBaseMapS}
                  icon={AccountTreeIcon}
                  selected={effectiveChoice === CHOICE_LAYERS}
                  disabled={!canBeLayers || isCreating}
                  onClick={() => setChoice(CHOICE_LAYERS)}
                  sx={{ flexBasis: "100%" }}
                />
              )}
              <CardChoice
                title={objectTitleS}
                subtitle={canBeObject ? objectSubtitleS : objectNoBaseMapS}
                icon={ViewInArIcon}
                selected={effectiveChoice === CHOICE_OBJECT}
                disabled={!canBeObject}
                onClick={() => setChoice(CHOICE_OBJECT)}
              />
              <CardChoice
                title={baseMapTitleS}
                subtitle={canBeBaseMap ? baseMapSubtitleS : baseMapSingleS}
                icon={LayersIcon}
                selected={effectiveChoice === CHOICE_BASE_MAP}
                disabled={!canBeBaseMap}
                onClick={() => setChoice(CHOICE_BASE_MAP)}
              />
            </Box>

            {/* layers of the model: the templates to create */}
            {effectiveChoice === CHOICE_LAYERS && (
              <SectionGlbLayers
                layers={layerItems}
                uncheckedByIndex={uncheckedLayers}
                onToggle={handleLayerToggle}
                disabled={isCreating}
              />
            )}

            {/* listing of the annotation template(s) */}
            {isOnBaseMapChoice && (
              <Box
                sx={{
                  mt: 1.5,
                  px: 1.5,
                  py: 1,
                  borderRadius: 1,
                  bgcolor: "action.hover",
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                }}
              >
                <FormatListBulletedIcon
                  fontSize="small"
                  sx={{ color: "text.secondary" }}
                />
                <Typography variant="body2" color="text.secondary">
                  {effectiveChoice === CHOICE_LAYERS
                    ? listingLayersS
                    : listingS}
                </Typography>
                {listings.length > 1 ? (
                  <TextField
                    select
                    size="small"
                    variant="standard"
                    value={targetListing?.id ?? ""}
                    onChange={(e) => setPickedListingId(e.target.value)}
                    sx={{ minWidth: 120, flex: 1 }}
                  >
                    {listings.map((listing) => (
                      <MenuItem key={listing.id} value={listing.id}>
                        {listing.name}
                      </MenuItem>
                    ))}
                  </TextField>
                ) : (
                  <>
                    <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
                      {`« ${targetListing?.name ?? DEFAULT_LISTING_NAME} »`}
                    </Typography>
                    {!targetListing && (
                      <Chip
                        size="small"
                        label={newListingS}
                        sx={{ height: 20, fontSize: 11 }}
                      />
                    )}
                  </>
                )}
              </Box>
            )}

            <Box
              sx={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 1,
                mt: 3,
              }}
            >
              <Button onClick={() => onClose?.()}>{cancelS}</Button>
              <Button
                variant="contained"
                disabled={!canConfirm}
                onClick={handleConfirm}
                startIcon={
                  isCreating ? (
                    <CircularProgress size={16} color="inherit" />
                  ) : null
                }
              >
                {confirmS}
              </Button>
            </Box>
          </>
        )}
      </Box>
    </DialogGeneric>
  );
}
