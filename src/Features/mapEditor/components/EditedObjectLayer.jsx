import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useInteraction } from "Features/mapEditor/context/InteractionContext";
import NodeAnnotationStatic from "Features/mapEditorGeneric/components/NodeAnnotationStatic";
import getAnnotationLabelPropsFromAnnotation from "Features/annotations/utils/getAnnotationLabelPropsFromAnnotation";
import AnnotationEditingWrapper from "./AnnotationEditingWrapper";
import computeWrapperBbox from "../utils/computeWrapperBbox";
import theme from "Styles/theme";
import {
  selectSelectedItems,
  selectSelectedPointId,
  selectSelectedPointIds,
  selectSelectedPartId,
  selectSelectedPartIds,
} from "Features/selection/selectionSlice";
import useSelectedNodes from "../hooks/useSelectedNodes";
import {
  selectImagesDisplayMode,
  selectImagesLinkNumber,
  selectImagesPhotosHidden,
} from "Features/popperImages/popperImagesSlice";
import isOpeningAnnotation, { sortOpeningsLast } from "Features/annotations/utils/isOpeningAnnotation";

const selectWrapperMode = (state) => state.mapEditor.wrapperMode;

const POINT_BASED_TYPES = [
  "POLYLINE",
  "POLYGON",
  "STRIP",
  "LINEAR_LAYOUT",
  "BASE_MAP_LINK",
];

export default function EditedObjectLayer({
  basePose,
  annotations,
  spriteImage,
  // selectedNode, // Ignored
  // selectedNodes, // Ignored
  baseMapMeterByPx,
  baseMapImageScale = 1,
  // Photos: display number of each IMAGE annotation (PopperImages badges).
  imageDisplayIndexById,
}) {
  // Redux State
  const selectedItems = useSelector(selectSelectedItems);
  const imagesDisplayMode = useSelector(selectImagesDisplayMode);
  const imagesLinkNumber = useSelector(selectImagesLinkNumber);
  const imagesHidden = useSelector(selectImagesPhotosHidden);
  const selectedPointId = useSelector(selectSelectedPointId);
  const selectedPointIds = useSelector(selectSelectedPointIds);
  const selectedPartId = useSelector(selectSelectedPartId);
  const selectedPartIds = useSelector(selectSelectedPartIds);
  const wrapperMode = useSelector(selectWrapperMode);

  // Compat with existing logic
  const { node: selectedNode, nodes: selectedNodes } = useSelectedNodes();

  const { hiddenAnnotationIds, getPendingMove, pendingMovesVersion } =
    useInteraction();

  // 1. Identifier TOUTES les annotations concernées
  const activeAnnotations = useMemo(() => {
    if (!annotations) return [];

    // Cas A : Une annotation est explicitement sélectionnée (Click sur la forme)
    // Dans ce cas, on ne veut voir que celle-ci, même si elle partage des points
    if (selectedNode || selectedNodes?.length > 0) {
      let target = [];
      if (selectedNode && selectedNode.nodeId?.startsWith("label::")) {
        const annotationId = selectedNode.nodeId.replace("label::", "");
        const found = annotations.find((a) => a.id === annotationId);
        // The label's annotation may live in another editor instance (3D
        // viewer, other base map): nothing to edit here.
        const labelProps = getAnnotationLabelPropsFromAnnotation(found);
        target = labelProps ? [labelProps] : [];
      } else {
        target = annotations.filter(
          (a) =>
            a.id === selectedNode?.nodeId ||
            selectedNodes?.map((n) => n.nodeId)?.includes(a.id)
        );
      }
      return target;
    }

    // Cas B : Sélection par Point (Click sur un sommet)
    // On veut TOUTES les annotations qui partagent ce point
    if (selectedPointId) {
      return annotations.filter((ann) => {
        // Vérifier Main path
        if (ann.points?.some((pt) => pt.id === selectedPointId)) return true;
        // Vérifier Cuts (trous)
        if (
          ann.cuts?.some((cut) =>
            cut.points?.some((pt) => pt.id === selectedPointId)
          )
        )
          return true;
        return false;
      });
    }

    return [];
  }, [selectedNode?.nodeId, selectedNodes, annotations, selectedPointId]);

  // 2. Gestion de la Pose (On prend celle du premier élément trouvé ou défaut)
  // Note : On suppose ici que des annotations connectées partagent le même contexte (Map ou BgImage)
  const isBgContext = useMemo(() => {
    if (selectedNode) return selectedNode.nodeContext === "BG_IMAGE";
    if (activeAnnotations.length > 0) {
      // On regarde la première annotation trouvée pour déduire le contexte
      // (Ajoutez une logique plus robuste si vous mixez des contextes)
      return false;
    }
    return false;
  }, [selectedNode?.nodeId, activeAnnotations?.length]);


  const finalPose = isBgContext ? { x: 0, y: 0, k: 1 } : basePose;

  // On filtre celles qui sont cachées (topology/segment split)
  // Openings last so a multi-selection keeps the wall gap above its host.
  const annotationsToRender = sortOpeningsLast(
    activeAnnotations.filter((a) => !hiddenAnnotationIds.includes(a.id))
  );

  // Wrapper bbox for point-based annotations (POLYLINE, POLYGON, STRIP)
  const pointBasedAnnotations = annotationsToRender.filter((a) =>
    POINT_BASED_TYPES.includes(a.type)
  );
  const isMultiSelection = selectedNodes?.length > 1;
  // A footprint is the projection of an annotation hosted by another base map:
  // it has no editable geometry of its own, so it gets neither the transform
  // handles nor the vertex dots — only a dashed outline (see below), which is
  // what tells the user it is a reference and not something to edit.
  const isForeignFootprintSelection =
    annotationsToRender.length > 0 &&
    annotationsToRender.every((a) => a?.isForeignFootprint);
  const showWrapper =
    pointBasedAnnotations.length > 0 &&
    wrapperMode &&
    !selectedPointId &&
    !isForeignFootprintSelection;

  // Extract cumulative rotation and rotation center (all annotations in the wrapper share the same values)
  const wrapperRotation = (() => {
    if (pointBasedAnnotations.length === 0) return 0;
    const first = pointBasedAnnotations[0].rotation ?? 0;
    return pointBasedAnnotations.every((a) => (a.rotation ?? 0) === first)
      ? first
      : 0;
  })();
  const wrapperRotationCenter =
    pointBasedAnnotations[0]?.rotationCenter ?? null;

  // Safety: only un-rotate if rotationCenter is available, otherwise fall back to
  // axis-aligned bbox without visual rotation (prevents "double rotation" artifact
  // if rotationCenter hasn't been committed yet).
  const canUnrotate = wrapperRotation !== 0 && wrapperRotationCenter != null;
  const effectiveRotation = canUnrotate ? wrapperRotation : 0;

  const wrapperBbox = useMemo(() => {
    if (!showWrapper) return null;
    return canUnrotate
      ? computeWrapperBbox(
          pointBasedAnnotations,
          wrapperRotation,
          wrapperRotationCenter
        )
      : computeWrapperBbox(pointBasedAnnotations);
  }, [
    showWrapper,
    pointBasedAnnotations.map((a) => a.id).join(","),
    pendingMovesVersion,
    wrapperRotation,
    wrapperRotationCenter?.x,
    wrapperRotationCenter?.y,
  ]);

  const isWrapperDragged =
    showWrapper &&
    (!!getPendingMove("wrapper") ||
      pointBasedAnnotations.some((a) => !!getPendingMove(a.id)));

  if (annotationsToRender.length === 0) return null;

  return (
    <g
      className="edited-layer"
      style={{ pointerEvents: "auto" }}
      transform={`translate(${finalPose.x}, ${finalPose.y}) scale(${finalPose.k})`}
    >
      {annotationsToRender.map((annotation) => {
        // Style spécifique pour chaque annotation
        // A selected OPENING is draggable as a whole too: the drag slides it
        // along its host wall (constrained in InteractionLayer, committed by
        // moveOpeningAlongHostService).
        const isDraggable =
          (annotation.type === "MARKER" ||
            annotation.type === "LABEL" ||
            annotation.type === "FREE_TEXT" ||
            annotation.type === "TABLE" ||
            isOpeningAnnotation(annotation)) &&
          selectedNode?.nodeId === annotation.id;

        // Est-ce que l'annotation entière est sélectionnée ?
        const isNodeSelected =
          selectedNode?.nodeId === annotation.id ||
          selectedNodes?.map((n) => n.nodeId)?.includes(annotation.id);

        // Est-ce qu'on est en mode "Point Seulement" ?
        const isPointSelectionMode = !isNodeSelected && !!selectedPointId;

        let overrideStyle = {};

        if (isNodeSelected) {
          // MODE CLASSIQUE : Tout est sélectionné
          const addFillColor = annotation.type !== "TEXT";
          overrideStyle = {
            //strokeColor: theme.palette.annotation.selected,
            //strokeWidth: (annotation.strokeWidth || 0) + 1,
            //...(addFillColor ? { fillColor: theme.palette.annotation.selected } : {}),
            //fillOpacity: 0.5
          };
        } else if (isPointSelectionMode) {
          // MODE POINT SEUL : On ne change PAS le style global
          // On laisse l'apparence "normale" (celle du StaticMapContent en dessous)
          // Mais on va dire au composant de dessiner les traits connectés
          // Optionnel : On peut vouloir cacher le fill normal pour ne pas le doubler avec le calque du dessous
          // overrideStyle = { fillOpacity: 0, strokeOpacity: 0 };
          // Mais le plus simple est de ne rien passer et laisser NodePolyline gérer
        }

        // An overlaid annotation of another base map ("overlay::") is
        // already drawn by the overlay layer, in its own frame: only the
        // dashed outline below marks its selection.
        if (annotation?.renderedByOverlay) return null;

        // Optimistic overlay : rendre invisible pendant le drag
        const hasPendingMove = !!getPendingMove(annotation.id);

        return (
          <g
            key={annotation.id}
            data-interaction={isDraggable ? "draggable" : undefined}
            data-node-id={annotation.id}
            style={hasPendingMove ? { opacity: 0 } : undefined}
          >
            <NodeAnnotationStatic
              annotation={annotation}
              annotationOverride={overrideStyle}
              spriteImage={spriteImage}
              baseMapMeterByPx={baseMapMeterByPx}
              baseMapImageScale={baseMapImageScale}
              // When wrapper is active, hide vertices on point-based annotations
              // (the wrapper handles replace them)
              selected={
                isNodeSelected &&
                !annotation?.isForeignFootprint &&
                !(showWrapper && POINT_BASED_TYPES.includes(annotation.type))
              }
              // Several annotations selected: no per-annotation transform
              // (RECTANGLE resize / rotate handles) — a drag would be
              // expected to move the whole selection.
              transformLocked={isMultiSelection}
              sizeVariant="FIXED_IN_SCREEN"
              containerK={finalPose.k}
              // Offset line "hideMainLine": the selected annotation shows its
              // main shape so it can be edited.
              showHiddenMainLine
              // Le point rouge s'affichera sur toutes les annotations qui le contiennent
              // (Elles vont se superposer au niveau du point rouge, ce qui est visuellement correct)
              selectedPointId={selectedPointId}
              selectedPointIds={selectedPointIds}
              selectedPartId={selectedPartId}
              selectedPartIds={selectedPartIds}
              highlightConnectedSegments={isPointSelectionMode}
              // The label chip is being dragged (pendingMove keyed on the
              // label:: node): hide this copy's chip, the transient layer
              // renders the moving one.
              forceHideLabel={!!getPendingMove("label::" + annotation.id)}
              imagesDisplayMode={imagesDisplayMode}
              imagesLinkNumber={imagesLinkNumber}
              imagesHidden={imagesHidden}
              imageDisplayIndex={imageDisplayIndexById?.[annotation.id]}
            />
          </g>
        );
      })}

      {/* Selected footprint: a plain dashed black outline instead of the
          transform handles — it marks the selection without suggesting the
          shape can be edited here. */}
      {isForeignFootprintSelection &&
        annotationsToRender.map((annotation) => {
          const pts = annotation?.points;
          if (!pts?.length) return null;
          // Every ring: the contour and the holes (a revolution footprint is
          // an annulus whose inner circle lives in `cuts`). An open ring
          // (partial-revolution POINT arc) is not closed.
          const ringPath = (ring, close) =>
            ring.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ") +
            (close ? " Z" : "");
          const close = annotation.closeLine !== false;
          const d = [
            ringPath(pts, close),
            ...(annotation.cuts ?? [])
              .filter((c) => c?.points?.length)
              .map((c) => ringPath(c.points, true)),
          ].join(" ");
          const k = finalPose.k || 1;
          return (
            <path
              key={`foreign-outline-${annotation.id}`}
              d={d}
              fill="none"
              stroke="#000"
              strokeWidth={1.5 / k}
              strokeDasharray={`${6 / k} ${4 / k}`}
              style={{ pointerEvents: "none" }}
            />
          );
        })}

      {/* Annotation Editing Wrapper — rendered on top of annotations */}
      {/* Hidden during drag (transient wrapper is rendered by InteractionLayer) */}
      {showWrapper && wrapperBbox && !isWrapperDragged && (
        <AnnotationEditingWrapper
          bbox={wrapperBbox}
          containerK={finalPose.k}
          annotationIds={pointBasedAnnotations.map((a) => a.id)}
          rotation={effectiveRotation}
          rotationCenter={canUnrotate ? wrapperRotationCenter : undefined}
        />
      )}
    </g>
  );
}
