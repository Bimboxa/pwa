import { memo, useMemo } from "react";

import NodeMarkerStatic from "./NodeMarkerStatic";
import NodePolylineStatic from "./NodePolylineStatic";
import NodeStripStatic from "./NodeStripStatic";
import NodeTextStatic from "./NodeTextStatic";
import NodeLabelStatic from "./NodeLabelStatic";
import NodeFreeTextStatic from "./NodeFreeTextStatic";
import NodeTableStatic from "./NodeTableStatic";
import NodeDetailStatic from "./NodeDetailStatic";
import NodeImageStatic from "./NodeImageStatic";
import NodeObject3DStatic from "./NodeObject3DStatic";
import NodePointStatic from "./NodePointStatic";
import NodeOpeningStatic from "./NodeOpeningStatic";
import NodeRectangleStatic from "./NodeRectangleStatic";
import NodeCoteStatic from "./NodeCoteStatic";
import NodeLinearLayoutStatic from "./NodeLinearLayoutStatic";
import NodeBaseMapLinkStatic from "./NodeBaseMapLinkStatic";
import NodeRulerStatic from "./NodeRulerStatic";
import NodePhotoStatic from "./NodePhotoStatic";
import NodeRevolutionAxisStatic from "./NodeRevolutionAxisStatic";
import NodeDiscStatic from "./NodeDiscStatic";
import NodeRevolutionAxisPlacementStatic from "./NodeRevolutionAxisPlacementStatic";
import NodeOffsetLineStatic from "./NodeOffsetLineStatic";
import NodeOffsetZoneStatic from "./NodeOffsetZoneStatic";

import NodeBlockInstanceStatic from "Features/blocks/components/NodeBlockInstanceStatic";

import resolveAnnotationDefaults from "Features/annotations/utils/resolveAnnotationDefaults";
import isOpeningAnnotation from "Features/annotations/utils/isOpeningAnnotation";
import isHostPartAnnotation from "Features/hostParts/utils/isHostPartAnnotation";
import getAnnotationOffsetLineConfig from "Features/annotations/utils/getAnnotationOffsetLineConfig";

// Memoized with the default shallow compare. Callers must keep props
// id-derived or referentially stable — in particular pass
// `hovered={annotation.id === hoveredNode?.nodeId}` (a boolean computed from
// ids), never the hoveredNode object itself: a hover change then re-renders
// only the two nodes whose boolean flipped instead of every annotation.
function NodeAnnotationStatic({
  annotation,
  annotationOverride,
  hovered,
  selected,
  selectedPointId,
  selectedPointIds,
  selectedPartId,
  selectedPartIds,
  dragged,
  draggedPartType,
  baseMapMeterByPx,
  baseMapImageScale = 1,
  spriteImage,
  imageSize, // for text annotations
  containerK,
  sizeVariant,
  showBgImage,
  context, // BG_IMAGE or BASE_MAP
  printMode,
  forceHideLabel,
  highlightConnectedSegments,
  selectMode,
  disableVertexEditing,
  // Photos (IMAGE): display mode / link style of PopperImages, display
  // number (badge) and white veil (another image is selected). Undefined
  // for the other consumers (portfolio, grids…) → in-situ rendering as before.
  imagesDisplayMode,
  imagesLinkNumber,
  imageDisplayIndex,
  imageVeiled,
  imagesHidden,
  // Offset line with "hideMainLine": draw the main shape anyway (the layer
  // of the selected / edited annotations passes it, so the shape can be
  // edited).
  showHiddenMainLine,
  // Multi-selection: the node keeps its selected look but hides its own
  // transform handles (RECTANGLE resize / rotate).
  transformLocked,
}) {
  // Apply the override + shape-based defaults ONCE per (annotation,
  // annotationOverride) pair. The memo keeps the resolved object
  // referentially stable across re-renders, so the memoized child
  // renderers (NodePolylineStatic & co) can skip work.
  const resolvedAnnotation = useMemo(
    () =>
      resolveAnnotationDefaults({
        ...(annotation ?? {}),
        ...(annotationOverride ?? {}),
      }),
    [annotation, annotationOverride]
  );

  const isHostPart = isHostPartAnnotation(resolvedAnnotation);
  const isVertexEditingDisabled =
    Boolean(disableVertexEditing) || Boolean(resolvedAnnotation?.isMesh3d);

  const props = {
    hovered,
    selected,
    transformLocked,
    selectedPointId,
    selectedPointIds,
    selectedPartId,
    selectedPartIds,
    dragged,
    draggedPartType,
    baseMapMeterByPx,
    baseMapImageScale,
    spriteImage,
    containerK,
    sizeVariant,
    imageSize,
    showBgImage,
    context,
    printMode,
    forceHideLabel,
    highlightConnectedSegments,
    selectMode,
    imagesDisplayMode,
    imagesLinkNumber,
    imageDisplayIndex,
    imageVeiled,
    imagesHidden,
    // isMesh3d: the points are the plan projection of a stored 3D mesh —
    // movable as a whole, never vertex-edited (that would break the link).
    // Painted on a part of a host (Features/hostParts): the points are those
    // of the host, edited through it only.
    disableVertexEditing: isVertexEditingDisabled || isHostPart,
  };
  // POLYGON / POLYLINE painted on a part of a host: only the contour is
  // locked, the content of the annotation (guide / iso-height / layout
  // lines, with points of their own) stays editable.
  const polylineLockProps = {
    disableVertexEditing: isVertexEditingDisabled,
    disableContourEditing: isHostPart,
  };

  // Note: point-based types (POLYGON, POLYLINE, STRIP) store their points
  // at the final rotated positions in the DB. The annotation.rotation field
  // is metadata used only for wrapper bbox computation — no SVG rotation
  // should be applied here (it would cause double rotation).

  // "Ligne de déport": drawn next to the node of the line-based types, only
  // mounted when enabled (no extra component for the other annotations).
  const offsetLineConfig = getAnnotationOffsetLineConfig(resolvedAnnotation);
  const offsetLineNode = offsetLineConfig.enabled ? (
    <NodeOffsetLineStatic
      annotation={resolvedAnnotation}
      printMode={printMode}
      baseMapMeterByPx={baseMapMeterByPx}
      containerK={containerK}
    />
  ) : null;
  // "Only the offset line": the main shape is not drawn (nor hit-testable),
  // the offset line is then the only way to select the annotation.
  const hideMainLine =
    offsetLineConfig.enabled &&
    offsetLineConfig.hideMainLine &&
    !showHiddenMainLine;

  // Offset zone (Features/offsetZones): a POLYGON drawn as its frontiers
  // only, unless selected.
  if (
    resolvedAnnotation.isOffsetZone &&
    resolvedAnnotation.type === "POLYGON"
  ) {
    return <NodeOffsetZoneStatic {...props} annotation={resolvedAnnotation} />;
  }

  switch (resolvedAnnotation.type) {
    case "MARKER":
      return <NodeMarkerStatic {...props} marker={resolvedAnnotation} />;

    case "POINT":
      return <NodePointStatic {...props} annotation={resolvedAnnotation} />;

    case "POLYGON":
      return (
        <>
          {!hideMainLine && (
            <NodePolylineStatic
              {...props}
              {...polylineLockProps}
              annotation={resolvedAnnotation}
            />
          )}
          {offsetLineNode}
        </>
      );

    case "POLYLINE":
      // OPENING: template-driven wall opening (2-point POLYLINE glued on a
      // host wall) — dedicated band + jamb-ticks renderer.
      if (isOpeningAnnotation(resolvedAnnotation)) {
        return <NodeOpeningStatic {...props} annotation={resolvedAnnotation} />;
      }
      return (
        <>
          {!hideMainLine && (
            <NodePolylineStatic
              {...props}
              {...polylineLockProps}
              annotation={resolvedAnnotation}
            />
          )}
          {offsetLineNode}
        </>
      );

    case "STRIP":
      return (
        <>
          {!hideMainLine && (
            <NodeStripStatic {...props} annotation={resolvedAnnotation} />
          )}
          {offsetLineNode}
        </>
      );

    // LINEAR_LAYOUT: calepinage linéaire — band + axis + bar ticks from a
    // 2-point segment (the bottom edge of the band).
    case "LINEAR_LAYOUT":
      return (
        <NodeLinearLayoutStatic {...props} annotation={resolvedAnnotation} />
      );

    // BASE_MAP_LINK: "Coupe - Elévation" section mark — 2-point segment with
    // view-direction arrows, linked to a vertical base map.
    case "BASE_MAP_LINK":
      return (
        <NodeBaseMapLinkStatic {...props} annotation={resolvedAnnotation} />
      );

    case "TEXT":
      return <NodeTextStatic {...props} text={resolvedAnnotation} />;

    case "LABEL":
      return (
        <NodeLabelStatic
          {...props}
          annotation={resolvedAnnotation}
          sizeVariant="FIXED_IN_BG_IMAGE"
        />
      );

    // FREE_TEXT: free text box (constant screen size, optional connector).
    // Deliberately ignores forceHideLabel — it renders in the main pass of
    // StaticMapContent (which passes forceHideLabel=true to every node), not
    // in the hoisted labels pass.
    case "FREE_TEXT":
      return <NodeFreeTextStatic {...props} annotation={resolvedAnnotation} />;

    // TABLE: table block (Features/tableAnnotations), map-fixed like a
    // FREE_TEXT and rendered in the same main pass.
    case "TABLE":
      return <NodeTableStatic {...props} annotation={resolvedAnnotation} />;

    // PHOTO: read-only camera pose (dot + view cone) synthesized from
    // db.photos by useAnnotationsV2 (`withPhotos`, Photos module).
    case "PHOTO":
      return <NodePhotoStatic {...props} annotation={resolvedAnnotation} />;

    // DETAIL: bubble + label + orientable arrow whose tip is the stored point.
    case "DETAIL":
      return <NodeDetailStatic {...props} annotation={resolvedAnnotation} />;

    case "RECTANGLE":
      return <NodeRectangleStatic {...props} annotation={resolvedAnnotation} />;

    // case "SEGMENT":
    //   return NodeSegment({ ...props, segment: annotation });

    case "IMAGE":
      return (
        <NodeImageStatic {...props} imageAnnotation={resolvedAnnotation} />
      );

    case "OBJECT_3D":
      return <NodeObject3DStatic {...props} annotation={resolvedAnnotation} />;

    // Instance of a block (Features/blocks): one <use> of the block's
    // definition.
    case "BLOCK_INSTANCE":
      return (
        <NodeBlockInstanceStatic
          annotation={resolvedAnnotation}
          hovered={hovered}
          selected={selected}
          dragged={dragged}
          draggedPartType={draggedPartType}
          containerK={containerK}
          baseMapMeterByPx={baseMapMeterByPx}
        />
      );

    case "COTE":
      return <NodeCoteStatic {...props} annotation={resolvedAnnotation} />;

    // RULER: dimension CHAIN — the drawn polyline plus one cote per segment,
    // aligned on a single draggable offset line.
    case "RULER":
      return <NodeRulerStatic {...props} annotation={resolvedAnnotation} />;

    // Revolution helpers: the axis is authored on the plan as a circle split
    // into two half-discs; its placement on a vertical base map is an
    // inverted T (diameter + axis height).
    case "REVOLUTION_AXIS":
      return (
        <NodeRevolutionAxisStatic {...props} annotation={resolvedAnnotation} />
      );

    // DISC: filled disc / sector from a centre + radiusM (+ sector angles),
    // with the revolution-axis handles once selected.
    case "DISC":
      return <NodeDiscStatic {...props} annotation={resolvedAnnotation} />;

    case "REVOLUTION_AXIS_PLACEMENT":
      return (
        <NodeRevolutionAxisPlacementStatic
          {...props}
          annotation={resolvedAnnotation}
        />
      );

    default:
      return null;
  }
}

export default memo(NodeAnnotationStatic);
