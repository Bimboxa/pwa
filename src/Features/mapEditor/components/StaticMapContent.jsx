import { memo, useEffect, useRef, useMemo } from "react";

import { useSelector, useDispatch } from "react-redux";
import {
  selectSelectedPointId,
  selectSelectedItems,
} from "Features/selection/selectionSlice";
import {
  setClippingPlan,
  setClippingPlanSign,
} from "Features/mapEditor/mapEditorSlice";

import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import filterAnnotationsByViewBox from "Features/annotations/utils/filterAnnotationsByViewBox";
import getSoloDimmedAnnotation2d from "Features/annotations/utils/getSoloDimmedAnnotation2d";
import useSelectedNodes from "Features/mapEditor/hooks/useSelectedNodes";
import {
  selectImagesDisplayMode,
  selectImagesLinkNumber,
  selectImagesPhotosHidden,
} from "Features/popperImages/popperImagesSlice";
import {
  isImageAnnotationVeiled,
  selectSelectedImageAnnotationId,
} from "Features/popperImages/utils/imageAnnotationSelection";

import NodeSvgImage from "Features/mapEditorGeneric/components/NodeSvgImage";
import NodeAnnotationStatic from "Features/mapEditorGeneric/components/NodeAnnotationStatic";
import LayerBaseMapVectors from "Features/vectorImport/components/LayerBaseMapVectors";
import LayerBaseMapVectorBrushHover from "Features/vectorImport/components/LayerBaseMapVectorBrushHover";
import HostPartBrushHoverLayer from "Features/hostParts/components/HostPartBrushHoverLayer";
import NomenclatureItemLayer from "Features/annotationNomenclatures/components/NomenclatureItemLayer";
import TableDraftGhostLayer from "Features/tableAnnotations/components/TableDraftGhostLayer";
import BusinessObjectPartLinksLayer2d from "Features/businessObjects/components/BusinessObjectPartLinksLayer2d";
import OffsetLayer2d from "Features/offset/components/OffsetLayer2d";
import NodeLabelStatic from "Features/mapEditorGeneric/components/NodeLabelStatic";
import getAnnotationLabelPropsFromAnnotation from "Features/annotations/utils/getAnnotationLabelPropsFromAnnotation";
import resolveAnnotationDefaults from "Features/annotations/utils/resolveAnnotationDefaults";
import { sortOpeningsLast } from "Features/annotations/utils/isOpeningAnnotation";
import NodeLegendStatic from "Features/mapEditorGeneric/components/NodeLegendStatic";
import NodeClippingPlanStatic from "Features/mapEditorGeneric/components/NodeClippingPlanStatic";
import MeshSelectionHighlight from "Features/mapEditor/components/MeshSelectionHighlight";
import OverlayBaseMapsLayer from "Features/baseMapOverlays/components/OverlayBaseMapsLayer";
import {
  COMPARE_CLIP_MAIN_ID,
  COMPARE_CLIP_MAIN_POLYGON_ID,
  COMPARE_CLIP_OTHERS_ID,
  COMPARE_CLIP_OTHERS_POLYGON_ID,
  COMPARE_MAIN_GROUP_ATTRIBUTE,
} from "Features/baseMapsCompare/constants/baseMapsCompareConstants";
import OrthophotoOverlayLayer from "Features/orthophotos/components/OrthophotoOverlayLayer";

import { useInteraction } from "Features/mapEditor/context/InteractionContext";
import LayerEditorGrid from "Features/editorGrid/components/LayerEditorGrid";
import getSystemNodeAnnotation from "Features/systems/utils/getSystemNodeAnnotation";

function StaticMapContent({
  bgImageUrl,
  bgImageSize,
  showBgImage,
  bgPose = { x: 0, y: 0, k: 1 },
  basePose,
  baseMapImageUrl,
  baseMapImageSize,
  // image px per page pt of the print zone (sizes authored in page pt)
  pagePxPerPt,
  baseMapMeterByPx,
  baseMapImageScale = 1,
  annotations,
  // annotations left out of the active solo, drawn as ghosts under the
  // annotations (viewers.soloDimStyle: wireframe / transparent — hidden ones
  // never reach here). Display only: no hover, no selection, no snap.
  soloDimmedAnnotations,
  soloDimStyle,
  labelOverridesById,
  // Photos: display number of each IMAGE annotation (PopperImages badges).
  imageDisplayIndexById,
  legendItems,
  legendFormat,
  sizeVariant,
  isEditingBaseMap = false,
  // Viewer module 2D: hide the baseMap image entirely (annotations only).
  hideBaseMapImage = false,
  opacity = 1,
  grayScale = false,
  grayLevelThreshold = 0,
  // multi-version (BASE_MAPS viewer only)
  versions,
  hiddenVersionIds,
  selectedVersionId,
  isBaseMapsViewer = false,
  isEditingVersion = false,
  // version compare
  versionCompareEnabled = false,
  versionCompareId,
  // other base maps overlaid (greyed) on this one — see useBaseMapOverlays
  baseMapOverlays,
  // « Comparer les fonds de plan » on (Dessin module): the main base map is
  // clipped to one side of the slider, the overlaid ones to the other side
  // (polygons written by CompareBaseMapsSlider)
  baseMapsCompareEnabled = false,
  // Viewer / Infos modules: the overlaid base maps keep their colors
  keepOverlayColors = false,
  // ... and their images follow the global image mode ({ hideImage, opacity,
  // grayScale }, see resolveBaseMapImageDisplay)
  overlayImageDisplay,
  // Dessin module: the point-based overlaid annotations can be selected
  // (read-only "overlay::" footprints)
  overlayAnnotationsSelectable = false,
  // id of the base map when it is an orthomosaic (baseMap.isOrthophoto):
  // its selected unit orthophoto is laid over the image
  orthophotoBaseMapId = null,
  // the base map, when it carries imported vectors (DXF / SVG…): drawn from
  // its vector pack by LayerBaseMapVectors
  vectorsBaseMap = null,
}) {
  // data

  // [MODIF 1] Récupérer selectedPointId via Redux
  const {
    hoveredNode,
    hiddenAnnotationIds,
    getPendingMove,
    pendingMovesVersion,
    visibleViewBox,
  } = useInteraction();
  const selectedPointId = useSelector(selectSelectedPointId);
  const selectedItems = useSelector(selectSelectedItems);
  // Derive selectedNode/selectedNodes from new slice for compatibility
  const { node: selectedNode, nodes: selectedNodes } = useSelectedNodes();

  const spriteImage = useAnnotationSpriteImage();
  const anchorSourceAnnotationId = useSelector(
    (s) => s.mapEditor.anchorSourceAnnotationId
  );
  // Photo selection lives in photosSlice (never in the selection slice): the
  // selected photo's node stays in this static pass and is highlighted here.
  const selectedPhotoId = useSelector((s) => s.photos.selectedPhotoId);
  // Photos (IMAGE annotations): in situ / ex situ, tile link style, and the
  // selected image (the others get a white veil).
  const imagesDisplayMode = useSelector(selectImagesDisplayMode);
  const imagesLinkNumber = useSelector(selectImagesLinkNumber);
  const imagesHidden = useSelector(selectImagesPhotosHidden);
  const rawSelectedImageId = useSelector(selectSelectedImageAnnotationId);
  // A selected « Objet 2D » image is not a photo: it veils nothing.
  const selectedImageId = useMemo(() => {
    if (rawSelectedImageId == null) return null;
    const selected = annotations?.find((a) => a.id === rawSelectedImageId);
    return selected?.isObject2D ? null : rawSelectedImageId;
  }, [rawSelectedImageId, annotations]);

  // clipping plane (2D-defined cut plane)
  const dispatch = useDispatch();
  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const clippingPlanEnabled = useSelector(
    (s) => s.mapEditor.clippingPlanEnabled
  );
  const clippingPlan = useSelector((s) => s.mapEditor.clippingPlan);

  // Derive selectMode from the active drawing tool
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const selectMode = useMemo(() => {
    if (
      ["TECHNICAL_RETURN", "CUT_SEGMENT", "ISOLATE_SEGMENT"].includes(
        enabledDrawingMode
      )
    )
      return "SEGMENT";
    // Future: add "VERTEX" for point-selection modes
    return null;
  }, [enabledDrawingMode]);

  // perf measurement: time from marker commit to render
  const prevAnnotationCountRef = useRef(annotations?.length ?? 0);
  useEffect(() => {
    const count = annotations?.length ?? 0;
    if (count > prevAnnotationCountRef.current) {
      if (performance.getEntriesByName("marker-commit-start").length > 0) {
        performance.mark("marker-render-end");
        const measure = performance.measure(
          "marker-commit-to-render",
          "marker-commit-start",
          "marker-render-end"
        );
        console.log(
          `[debug_perf] ⏱ marker commit → render: ${measure.duration.toFixed(0)}ms (${prevAnnotationCountRef.current} → ${count} annotations)`
        );
        performance.clearMarks("marker-commit-start");
        performance.clearMarks("marker-render-end");
        performance.clearMeasures("marker-commit-to-render");
      }
    }
    prevAnnotationCountRef.current = count;
  }, [annotations?.length]);

  // helpers

  const baseMapIsHovered = showBgImage && hoveredNode?.nodeType === "BASE_MAP";
  const baseMapIsSelected =
    showBgImage && selectedNode?.nodeType === "BASE_MAP";
  const legendIsHovered = showBgImage && hoveredNode?.nodeType === "LEGEND";
  const legendIsSelected = showBgImage && selectedNode?.nodeType === "LEGEND";

  // helpers - annotations

  const baseMapAnnotations = useMemo(
    () =>
      annotations.filter(
        ({ baseMapId, hidden }) => Boolean(baseMapId) && !hidden
      ),
    [annotations]
  );

  // Viewport culling: only mount SVG nodes for annotations whose bbox
  // intersects the visible box (with margin, pushed by InteractionLayer).
  // null viewBox → no filtering (first render / unknown viewport). The
  // topology set (idsAffectedBySelectedPoint), MeshSelectionHighlight and
  // the BG layer intentionally keep the FULL annotations array.
  // Openings (doors / windows) paint a white gap over their host wall: they
  // are moved to the END of the draw order (the listing / template order
  // would otherwise let a wall drawn later cover its openings).
  const visibleBaseMapAnnotations = useMemo(
    () =>
      sortOpeningsLast(
        filterAnnotationsByViewBox(baseMapAnnotations, visibleViewBox)
      ),
    [baseMapAnnotations, visibleViewBox]
  );

  // Solo ghosts: same culling, drawn under the annotations of the solo.
  const visibleSoloDimmedAnnotations = useMemo(
    () =>
      soloDimmedAnnotations?.length
        ? sortOpeningsLast(
            filterAnnotationsByViewBox(
              soloDimmedAnnotations.filter(
                ({ baseMapId, hidden }) => Boolean(baseMapId) && !hidden
              ),
              visibleViewBox
            )
          )
        : null,
    [soloDimmedAnnotations, visibleViewBox]
  );

  // [MODIF 2] Calculer les annotations touchées par le point sélectionné (Topologie)
  const idsAffectedBySelectedPoint = useMemo(() => {
    if (!selectedPointId) return new Set();
    const affectedIds = new Set();

    // On cherche dans TOUTES les annotations, pas seulement les filtrées
    annotations.forEach((ann) => {
      const inMain = ann.points?.some((pt) => pt.id === selectedPointId);
      const inCuts = ann.cuts?.some((cut) =>
        cut.points?.some((pt) => pt.id === selectedPointId)
      );

      if (inMain || inCuts) {
        affectedIds.add(ann.id);
      }
    });

    return affectedIds;
  }, [selectedPointId, annotations]);

  // « Comparer les fonds de plan »: clip of the two sides of the slider
  const mainCompareClipProps = baseMapsCompareEnabled
    ? { clipPath: `url(#${COMPARE_CLIP_MAIN_ID})` }
    : null;
  const mainCompareGroupProps = baseMapsCompareEnabled
    ? { ...mainCompareClipProps, [COMPARE_MAIN_GROUP_ATTRIBUTE]: "" }
    : null;
  const othersCompareClipProps = baseMapsCompareEnabled
    ? { clipPath: `url(#${COMPARE_CLIP_OTHERS_ID})` }
    : null;

  return (
    <>
      {/* --- BG LAYER  --- */}
      <g transform={`translate(${bgPose.x}, ${bgPose.y}) scale(${bgPose.k})`}>
        {showBgImage && (
          <NodeSvgImage
            src={bgImageUrl}
            dataNodeType="BG_IMAGE"
            dataNodeId={bgImageUrl}
            width={bgImageSize?.width}
            height={bgImageSize?.height}
          />
        )}
      </g>

      {/* --- BASE MAP LAYER --- */}
      <g
        transform={`translate(${basePose.x}, ${basePose.y}) scale(${basePose.k})`}
        style={{ pointerEvents: "auto" }}
      >
        {baseMapsCompareEnabled && (
          <defs>
            <clipPath id={COMPARE_CLIP_MAIN_ID}>
              <polygon id={COMPARE_CLIP_MAIN_POLYGON_ID} />
            </clipPath>
            <clipPath id={COMPARE_CLIP_OTHERS_ID}>
              <polygon id={COMPARE_CLIP_OTHERS_POLYGON_ID} />
            </clipPath>
          </defs>
        )}
        {/* Main base map image: a permanent group (no remount of the image
            when the comparison is toggled), clipped to its side of the
            slider while « Comparer les fonds de plan » is on. */}
        <g {...mainCompareGroupProps}>
          {/* Multi-version rendering for BASE_MAPS viewer */}
          {!hideBaseMapImage &&
            (isBaseMapsViewer && versions?.length > 0 ? (
              <>
                {/* SVG clipPath definition for version compare */}
                {versionCompareEnabled && versionCompareId && (
                  <defs>
                    <clipPath id="version-compare-clip">
                      <rect
                        id="version-compare-clip-rect"
                        x={0}
                        y={0}
                        width={0}
                        height={0}
                      />
                    </clipPath>
                  </defs>
                )}

                {/* Compare mode: render compared version (bottom, full) then active (top, clipped) */}
                {versionCompareEnabled &&
                  versionCompareId &&
                  (() => {
                    const comparedVersion = versions.find(
                      (v) => v.id === versionCompareId
                    );
                    const activeVersion =
                      versions.find((v) => v.isActive) || versions[0];
                    if (!comparedVersion || !activeVersion) return null;

                    const cUrl =
                      comparedVersion.image?.imageUrlClient ??
                      comparedVersion.image?.imageUrlRemote;
                    const cSize = comparedVersion.image?.imageSize;
                    const cT = comparedVersion.transform || {
                      x: 0,
                      y: 0,
                      rotation: 0,
                      scale: 1,
                    };

                    const aUrl =
                      activeVersion.image?.imageUrlClient ??
                      activeVersion.image?.imageUrlRemote;
                    const aSize = activeVersion.image?.imageSize;
                    const aT = activeVersion.transform || {
                      x: 0,
                      y: 0,
                      rotation: 0,
                      scale: 1,
                    };

                    return (
                      <>
                        {/* Compared version — bottom, full, no clip */}
                        {cUrl && cSize && (
                          <g
                            transform={`translate(${cT.x}, ${cT.y}) scale(${cT.scale}) rotate(${cT.rotation || 0})`}
                          >
                            <NodeSvgImage
                              src={cUrl}
                              dataNodeType="BASE_MAP_VERSION"
                              dataNodeId={comparedVersion.id}
                              width={cSize.width}
                              height={cSize.height}
                              opacity={opacity}
                              grayScale={grayScale}
                              grayLevelThreshold={grayLevelThreshold}
                            />
                          </g>
                        )}
                        {/* Active version — top, clipped via outer wrapper */}
                        {aUrl && aSize && (
                          <g clipPath="url(#version-compare-clip)">
                            {/* Opaque background to hide compared version underneath */}
                            <rect
                              x={-99999}
                              y={-99999}
                              width={199998}
                              height={199998}
                              fill="white"
                            />
                            <g
                              transform={`translate(${aT.x}, ${aT.y}) scale(${aT.scale}) rotate(${aT.rotation || 0})`}
                            >
                              <NodeSvgImage
                                src={aUrl}
                                dataNodeType="BASE_MAP_VERSION"
                                dataNodeId={activeVersion.id}
                                width={aSize.width}
                                height={aSize.height}
                                opacity={opacity}
                                grayScale={grayScale}
                                grayLevelThreshold={grayLevelThreshold}
                              />
                            </g>
                          </g>
                        )}
                      </>
                    );
                  })()}

                {/* Normal multi-version rendering (when compare is off) */}
                {!versionCompareEnabled &&
                  versions
                    .filter((v) => !hiddenVersionIds?.includes(v.id))
                    .sort((a, b) =>
                      (b.fractionalIndex || "").localeCompare(
                        a.fractionalIndex || ""
                      )
                    )
                    .map((version) => {
                      if (isEditingVersion && selectedVersionId === version.id)
                        return null;
                      const vUrl =
                        version.image?.imageUrlClient ??
                        version.image?.imageUrlRemote;
                      const vSize = version.image?.imageSize;
                      if (!vUrl || !vSize) return null;
                      const t = version.transform || {
                        x: 0,
                        y: 0,
                        rotation: 0,
                        scale: 1,
                      };
                      const isSelected = selectedVersionId === version.id;
                      return (
                        <g
                          key={version.id}
                          transform={`translate(${t.x}, ${t.y}) scale(${t.scale}) rotate(${t.rotation || 0})`}
                        >
                          <NodeSvgImage
                            src={vUrl}
                            dataNodeType="BASE_MAP_VERSION"
                            dataNodeId={version.id}
                            width={vSize.width}
                            height={vSize.height}
                            hovered={hoveredNode?.nodeId === version.id}
                            selected={isSelected}
                            opacity={version.isActive ? opacity : 0.5}
                            grayScale={grayScale}
                            grayLevelThreshold={grayLevelThreshold}
                          />
                        </g>
                      );
                    })}
              </>
            ) : versions?.length > 0 ? (
              // MAP viewer with versions: render active version at actual size with transform
              (() => {
                const activeVersion =
                  versions.find((v) => v.isActive) || versions[0];
                if (!activeVersion || isEditingBaseMap) return null;
                const vUrl =
                  activeVersion.image?.imageUrlClient ??
                  activeVersion.image?.imageUrlRemote;
                const vSize = activeVersion.image?.imageSize;
                if (!vUrl || !vSize) return null;
                const t = activeVersion.transform || {
                  x: 0,
                  y: 0,
                  rotation: 0,
                  scale: 1,
                };
                return (
                  <g
                    transform={`translate(${t.x}, ${t.y}) scale(${t.scale}) rotate(${t.rotation || 0})`}
                  >
                    <NodeSvgImage
                      src={vUrl}
                      dataNodeType="BASE_MAP"
                      dataNodeId={vUrl}
                      width={vSize.width}
                      height={vSize.height}
                      hovered={baseMapIsHovered}
                      selected={baseMapIsSelected}
                      opacity={opacity}
                      grayScale={grayScale}
                      grayLevelThreshold={grayLevelThreshold}
                    />
                  </g>
                );
              })()
            ) : (
              !isEditingBaseMap && (
                <NodeSvgImage
                  src={baseMapImageUrl}
                  dataNodeType="BASE_MAP"
                  dataNodeId={baseMapImageUrl}
                  width={baseMapImageSize?.width}
                  height={baseMapImageSize?.height}
                  hovered={baseMapIsHovered}
                  selected={baseMapIsSelected}
                  opacity={opacity}
                  grayScale={grayScale}
                  grayLevelThreshold={grayLevelThreshold}
                />
              )
            ))}
        </g>

        {/* --- EDITOR GRID (« Grille » command) ---
            Base-map local px: above the image, under the annotations. */}
        <LayerEditorGrid
          imageSize={baseMapImageSize}
          meterByPx={baseMapMeterByPx}
          basePose={basePose}
        />

        {/* --- IMPORTED VECTORS OF THE BASE MAP (DXF / SVG…) ---
            Read-only reference data, batched: above the image, under the
            annotations. */}
        <g {...mainCompareClipProps}>
          {vectorsBaseMap && (
            <LayerBaseMapVectors
              baseMap={vectorsBaseMap}
              imageSize={baseMapImageSize}
              meterByPx={baseMapMeterByPx}
              containerK={basePose.k}
            />
          )}

          {/* --- SELECTED UNIT ORTHOPHOTO (orthomosaic base maps) ---
            Above the main image, under the annotations. */}
          {orthophotoBaseMapId && (
            <OrthophotoOverlayLayer
              baseMapId={orthophotoBaseMapId}
              baseMapImageSize={baseMapImageSize}
            />
          )}
        </g>

        {/* --- OVERLAID BASE MAPS (greyed, read-only) ---
            Above the main image, under the main annotations. Clipped to
            their side of the slider while the comparison is on. */}
        <g {...othersCompareClipProps}>
          <OverlayBaseMapsLayer
            overlays={baseMapOverlays}
            hostContainerK={basePose.k}
            visibleViewBox={visibleViewBox}
            spriteImage={spriteImage}
            sizeVariant={sizeVariant}
            keepOriginalColors={keepOverlayColors}
            imageDisplay={overlayImageDisplay}
            selectableAnnotations={overlayAnnotationsSelectable}
          />
        </g>

        {/* --- SOLO GHOSTS ---
            Annotations left out of the solo, under the solo's annotations.
            Labels (if any) render inline: they belong to the ghost, not to
            the hoisted labels pass. */}
        {visibleSoloDimmedAnnotations?.map((dimmed) => {
          const { annotation, wrapperStyle } = getSoloDimmedAnnotation2d(
            dimmed,
            soloDimStyle
          );
          return (
            <g key={"solo-dimmed::" + annotation.id} style={wrapperStyle}>
              <NodeAnnotationStatic
                annotation={annotation}
                spriteImage={spriteImage}
                sizeVariant={sizeVariant}
                containerK={basePose.k}
                baseMapMeterByPx={baseMapMeterByPx}
                baseMapImageScale={baseMapImageScale}
                showBgImage={showBgImage}
                disableVertexEditing
                imagesDisplayMode={imagesDisplayMode}
                imagesLinkNumber={imagesLinkNumber}
                imagesHidden={imagesHidden}
                imageDisplayIndex={imageDisplayIndexById?.[annotation.id]}
                imageVeiled={
                  annotation.type === "IMAGE" &&
                  isImageAnnotationVeiled(annotation.id, selectedImageId)
                }
              />
            </g>
          );
        })}

        {visibleBaseMapAnnotations?.map((annotation) => {
          // A. Caché par le Drag topology (segment split) — toujours via hiddenAnnotationIds
          const isHiddenByDrag = hiddenAnnotationIds?.includes(annotation.id);

          // B. Caché par la Sélection Globale (EditedLayer mode Objet)
          // In anchor mode, the source stays visible (dimmed) in static layer
          const isAnchorSource = anchorSourceAnnotationId === annotation.id;
          const isSelectedGlobal =
            !isAnchorSource &&
            (selectedNode?.nodeId === annotation.id ||
              selectedNodes?.map((n) => n.nodeId)?.includes(annotation.id));

          // C. Caché par la Sélection de Point (EditedLayer mode Topologie)
          const isConnectedToPoint = idsAffectedBySelectedPoint.has(
            annotation.id
          );
          const hideDueToTopology = !selectedNode && isConnectedToPoint;

          if (isHiddenByDrag || isSelectedGlobal || hideDueToTopology) {
            return null;
          }

          // System instance shown as its DETAIL (Features/systems): the source
          // stays in the list (hit resolution, edit layer once selected) but
          // is not drawn here.
          if (annotation.systemSourceHidden) return null;
          // A generated annotation stands for its source: hovered / marked
          // along with it.
          const systemSourceId = annotation.systemSourceAnnotationId;
          const isSystemSourceActive =
            Boolean(systemSourceId) &&
            (hoveredNode?.nodeId === systemSourceId ||
              selectedNode?.nodeId === systemSourceId ||
              Boolean(selectedNodes?.some((n) => n.nodeId === systemSourceId)));

          // Optimistic overlay : rendre invisible (opacity:0) au lieu de démonter
          const hasPendingMove = !!getPendingMove(annotation.id);

          return (
            <g
              key={annotation.id}
              // Child of a component (Features/annotationComponents): its
              // nodes carry the id of the component (click = the component),
              // the hover tooltip reads the child's own id here.
              data-element-annotation-id={
                annotation.componentSourceAnnotationId
                  ? annotation.id
                  : undefined
              }
              style={{
                ...(hasPendingMove && { opacity: 0 }),
                ...(isAnchorSource && { opacity: 0.3, filter: "grayscale(1)" }),
              }}
            >
              <NodeAnnotationStatic
                annotation={getSystemNodeAnnotation(annotation)}
                annotationOverride={labelOverridesById?.[annotation.id]}
                spriteImage={spriteImage}
                hovered={
                  isSystemSourceActive ||
                  (!isAnchorSource && annotation.id === hoveredNode?.nodeId)
                }
                selected={Boolean(
                  annotation.isPhoto && annotation.photoId === selectedPhotoId
                )}
                sizeVariant={sizeVariant}
                containerK={basePose.k}
                baseMapMeterByPx={baseMapMeterByPx}
                baseMapImageScale={baseMapImageScale}
                showBgImage={showBgImage}
                // Labels are decoupled from their annotation: never rendered
                // inline here — the hoisted labels pass below draws them
                // ABOVE every annotation (draw order preserved among labels).
                forceHideLabel={true}
                imagesDisplayMode={imagesDisplayMode}
                imagesLinkNumber={imagesLinkNumber}
                imagesHidden={imagesHidden}
                imageDisplayIndex={imageDisplayIndexById?.[annotation.id]}
                // The selected image is drawn by EditedObjectLayer: never
                // veiled here.
                imageVeiled={
                  annotation.type === "IMAGE" &&
                  isImageAnnotationVeiled(annotation.id, selectedImageId)
                }
                // Stacked layer strips display DERIVED points (inserted ramp
                // vertices): per-segment indices no longer match the stored
                // ones, so per-segment select tools are disabled on them
                // (select the layer first — it renders raw while selected).
                selectMode={annotation._layerStacked ? null : selectMode}
              />
            </g>
          );
        })}

        {/* --- ANNOTATION LABELS (hoisted) ---
            Labels are decoupled from their annotation node so they always sit
            ABOVE every annotation shape; among themselves they keep the
            annotations' draw order. The per-label hide rules (selected label
            → EditedObjectLayer live copy, pending move → transient layer)
            live here now. */}
        {visibleBaseMapAnnotations?.map((annotation) => {
          const labelNodeId = "label::" + annotation.id;

          // Same hide rules as the annotation pass: the selected annotation
          // (label included) is rendered by EditedObjectLayer.
          if (hiddenAnnotationIds?.includes(annotation.id)) return null;
          const isAnchorSource = anchorSourceAnnotationId === annotation.id;
          const isSelectedGlobal =
            !isAnchorSource &&
            (selectedNode?.nodeId === annotation.id ||
              selectedNodes?.map((n) => n.nodeId)?.includes(annotation.id));
          const hideDueToTopology =
            !selectedNode && idsAffectedBySelectedPoint.has(annotation.id);
          if (isSelectedGlobal || hideDueToTopology) return null;

          // Label-specific hide rules.
          const labelSelected =
            selectedNode?.nodeId === labelNodeId ||
            selectedNodes?.some?.((n) => n?.nodeId === labelNodeId);
          if (labelSelected) return null;
          if (hiddenAnnotationIds?.includes(labelNodeId)) return null;
          if (getPendingMove(annotation.id) || getPendingMove(labelNodeId))
            return null;

          const merged = {
            ...annotation,
            ...(labelOverridesById?.[annotation.id] ?? {}),
          };

          // Standalone LABEL annotations render directly.
          let labelProps = null;
          if (annotation.type === "LABEL") {
            labelProps = merged;
          } else {
            if (!merged.showLabel) return null;
            labelProps = getAnnotationLabelPropsFromAnnotation(
              resolveAnnotationDefaults(merged)
            );
          }
          if (!labelProps) return null;

          return (
            <g
              key={labelNodeId}
              style={
                isAnchorSource
                  ? { opacity: 0.3, filter: "grayscale(1)" }
                  : undefined
              }
            >
              <NodeLabelStatic
                annotation={labelProps}
                containerK={basePose.k}
                hidden={labelProps.hidden}
              />
            </g>
          );
        })}

        {/* maille group highlight when a maille is selected */}
        <MeshSelectionHighlight annotations={annotations} />

        {/* part (zone / segment) under the 2D brush, « Partie » target */}
        <HostPartBrushHoverLayer
          annotations={annotations}
          meterByPx={baseMapMeterByPx}
        />

        {/* nomenclature items: annotation under « Ajouter un item », disc
            being placed, crosshair of a placed / dragged disc */}
        <NomenclatureItemLayer
          annotations={annotations}
          containerK={basePose.k}
        />

        {/* table about to be placed (« Tableau », « Créer une nomenclature »),
            following the cursor */}
        <TableDraftGhostLayer
          containerK={basePose.k}
          imageSize={baseMapImageSize}
          pagePxPerPt={pagePxPerPt}
        />

        {/* imported vector of the base map under the 2D brush */}
        {vectorsBaseMap && (
          <LayerBaseMapVectorBrushHover baseMap={vectorsBaseMap} />
        )}

        {/* business objects « Lien par partie »: linked zones / segments,
            part under the link brush */}
        <BusinessObjectPartLinksLayer2d annotations={annotations} />

        {/* « Offset » command: hovered line, live offset preview */}
        <OffsetLayer2d
          annotations={annotations}
          meterByPx={baseMapMeterByPx}
          imageSize={baseMapImageSize}
        />

        {/* clipping plane segment (2D-defined cut plane) */}
        {clippingPlanEnabled &&
          clippingPlan?.pointA &&
          clippingPlan?.pointB &&
          clippingPlan?.baseMapId === selectedBaseMapId &&
          baseMapImageSize?.width > 0 && (
            <NodeClippingPlanStatic
              pointA={{
                x: clippingPlan.pointA.x * baseMapImageSize.width,
                y: clippingPlan.pointA.y * baseMapImageSize.height,
              }}
              pointB={{
                x: clippingPlan.pointB.x * baseMapImageSize.width,
                y: clippingPlan.pointB.y * baseMapImageSize.height,
              }}
              sign={clippingPlan.sign ?? 1}
              containerK={basePose.k}
              imageSize={baseMapImageSize}
              onSetSign={(s) => dispatch(setClippingPlanSign(s))}
              onDragEndpoint={(which, normPos) =>
                dispatch(
                  setClippingPlan({
                    [which]: normPos,
                    baseMapId: selectedBaseMapId,
                  })
                )
              }
            />
          )}
      </g>

      {/* --- LEGEND --- */}
      <g transform={`translate(${bgPose.x}, ${bgPose.y}) scale(${bgPose.k})`}>
        {legendItems && showBgImage && (
          <NodeLegendStatic
            selected={legendIsSelected}
            legendItems={legendItems}
            spriteImage={spriteImage}
            legendFormat={legendFormat}
            hovered={legendIsHovered}
            context="BG_IMAGE"
          />
        )}
      </g>
    </>
  );
}

export default memo(StaticMapContent);
