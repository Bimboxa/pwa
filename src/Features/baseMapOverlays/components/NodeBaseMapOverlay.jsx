import { memo, useMemo } from "react";

import NodeSvgImage from "Features/mapEditorGeneric/components/NodeSvgImage";
import NodeAnnotationStatic from "Features/mapEditorGeneric/components/NodeAnnotationStatic";
import NodeLabelStatic from "Features/mapEditorGeneric/components/NodeLabelStatic";

import filterAnnotationsByViewBox from "Features/annotations/utils/filterAnnotationsByViewBox";
import getAnnotationLabelPropsFromAnnotation from "Features/annotations/utils/getAnnotationLabelPropsFromAnnotation";
import resolveAnnotationDefaults from "Features/annotations/utils/resolveAnnotationDefaults";
import { sortOpeningsLast } from "Features/annotations/utils/isOpeningAnnotation";
import { getSourceBoxFromHostBox } from "Features/baseMaps/js/getBaseMapToBaseMapPxMatrix";

import {
  OVERLAY_CONTENT_ATTRIBUTE,
  OVERLAY_INTERACTIVE_ATTRIBUTE,
} from "../constants/baseMapOverlayConstants";
import {
  getOverlayFootprintId,
  isOverlayAnnotationSelectable,
} from "../utils/getOverlayFootprintAnnotations";

const INTERACTIVE_PROPS = {
  [OVERLAY_INTERACTIVE_ATTRIBUTE]: "",
  style: { pointerEvents: "auto" },
};

// Copy of a selectable annotation under its "overlay::" id (the id its DOM
// node exposes to the editor). Cached per annotation: the copy must keep its
// identity across renders (memoized nodes).
const selectableCopies = new WeakMap();
function getSelectableCopy(annotation) {
  let copy = selectableCopies.get(annotation);
  if (!copy) {
    copy = { ...annotation, id: getOverlayFootprintId(annotation.id) };
    selectableCopies.set(annotation, copy);
  }
  return copy;
}

// One base map overlaid on the main one: its image (active version) and / or
// its annotations, drawn in ITS OWN reference frame inside a group carrying
// the source px -> host px matrix. Read-only (the wrapper of
// OverlayBaseMapsLayer disables the pointer events). With
// `selectableAnnotations`, the point-based annotations answer the pointer
// under an "overlay::" id: the editor selects them as read-only footprints
// (no vertex, no drag), e.g. to duplicate them onto the main base map.
//
// The group's `transform` is also written imperatively by
// OverlayBaseMapsTransformLayer during a move / rotate gesture: React only
// rewrites it when `matrixStr` changes, i.e. when the committed pose comes
// back from the db.
//
// Memoized: props must stay referentially stable (see useBaseMapOverlays) so
// neither a hover nor a pan re-renders the overlaid annotations.
export default memo(function NodeBaseMapOverlay({
  baseMap,
  matrix,
  matrixStr,
  showImage,
  // image display (global image mode, consultation modules)
  imageOpacity,
  imageGrayScale = false,
  annotations,
  // scale of the host group (basePose.k)
  hostContainerK = 1,
  // editor's visible box in HOST px (null = no culling)
  visibleViewBox,
  spriteImage,
  sizeVariant,
  selectableAnnotations = false,
}) {
  // helpers

  const imageSize = baseMap.getImageSize?.();
  const meterByPx = baseMap.getMeterByPx?.() ?? null;
  const imageScale = baseMap.getImageScale?.() ?? 1;
  const version = baseMap.getActiveVersion?.();
  const containerK = hostContainerK * matrix.scale;
  const imageNodeId = `overlay-${baseMap.id}`;

  // Viewport culling, in this base map's frame. Openings last: their white
  // gap must cover the host wall.
  const visibleAnnotations = useMemo(() => {
    const shown = annotations?.filter((a) => !a.hidden) ?? [];
    const box = visibleViewBox
      ? getSourceBoxFromHostBox(matrix, visibleViewBox)
      : null;
    return sortOpeningsLast(filterAnnotationsByViewBox(shown, box));
  }, [annotations, visibleViewBox, matrix]);

  // render

  return (
    <g {...{ [OVERLAY_CONTENT_ATTRIBUTE]: baseMap.id }} transform={matrixStr}>
      {showImage && version?.image?.imageSize && (
        <g
          transform={`translate(${version.transform?.x ?? 0}, ${
            version.transform?.y ?? 0
          }) scale(${version.transform?.scale ?? 1}) rotate(${
            version.transform?.rotation ?? 0
          })`}
        >
          <NodeSvgImage
            src={version.image.imageUrlClient ?? version.image.imageUrlRemote}
            dataNodeId={imageNodeId}
            width={version.image.imageSize.width}
            height={version.image.imageSize.height}
            opacity={imageOpacity}
            grayScale={imageGrayScale}
          />
        </g>
      )}
      {showImage && !version && imageSize && (
        <NodeSvgImage
          src={baseMap.getUrl()}
          dataNodeId={imageNodeId}
          width={imageSize.width}
          height={imageSize.height}
          opacity={imageOpacity}
          grayScale={imageGrayScale}
        />
      )}

      {visibleAnnotations.map((annotation) => {
        const selectable =
          selectableAnnotations && isOverlayAnnotationSelectable(annotation);
        const node = (
          <NodeAnnotationStatic
            key={annotation.id}
            annotation={selectable ? getSelectableCopy(annotation) : annotation}
            spriteImage={spriteImage}
            sizeVariant={sizeVariant}
            imageSize={imageSize}
            containerK={containerK}
            baseMapMeterByPx={meterByPx}
            baseMapImageScale={imageScale}
            // labels: hoisted pass below, above every shape
            forceHideLabel={true}
          />
        );
        return selectable ? (
          <g key={annotation.id} {...INTERACTIVE_PROPS}>
            {node}
          </g>
        ) : (
          node
        );
      })}

      {visibleAnnotations.map((annotation) => {
        let labelProps = null;
        if (annotation.type === "LABEL") {
          labelProps = annotation;
        } else if (annotation.showLabel) {
          labelProps = getAnnotationLabelPropsFromAnnotation(
            resolveAnnotationDefaults(annotation)
          );
        }
        if (!labelProps) return null;
        return (
          <NodeLabelStatic
            key={"label::" + annotation.id}
            annotation={labelProps}
            containerK={containerK}
            hidden={labelProps.hidden}
          />
        );
      })}
    </g>
  );
});
