import { memo } from "react";
import { useSelector } from "react-redux";

import { selectSelectedItems } from "Features/selection/selectionSlice";

import { GlobalStyles } from "@mui/material";

import NodeBaseMapOverlay from "./NodeBaseMapOverlay";

import {
  OVERLAY_CONTENT_STYLE,
  OVERLAY_CONTENT_STYLE_ORIGINAL_COLORS,
  OVERLAY_INTERACTIVE_ATTRIBUTE,
  OVERLAY_WRAPPER_ATTRIBUTE,
} from "../constants/baseMapOverlayConstants";

// The annotation nodes set their own `pointer-events` (hit bands, handles),
// which would win over the wrapper's inherited `none`: an overlaid annotation
// would then be hovered / selected / dragged by the editor as if it belonged
// to the main base map. Forced off for the whole subtree — except the
// annotations made selectable (`selectableAnnotations`): their node carries
// an "overlay::" id, which every editing path of the editor refuses (see
// constants/foreignFootprint.js).
const INTERACTIVE = `[${OVERLAY_INTERACTIVE_ATTRIBUTE}]`;
const nonInteractiveStyles = (
  <GlobalStyles
    styles={{
      [`[${OVERLAY_WRAPPER_ATTRIBUTE}] *:not(${INTERACTIVE}, ${INTERACTIVE} *)`]:
        {
          pointerEvents: "none !important",
        },
    }}
  />
);

// Content of the base maps overlaid on the main one (image and / or
// annotations of the parallel base maps switched on in the base maps list),
// greyed unless `keepOriginalColors` (consultation modules: Viewer, Infos).
// Rendered by StaticMapContent INSIDE the main base map group — between its
// image and its annotations — so the coordinates are host pixels.
// Display-only: selection and move / rotate of the base maps live in
// OverlayBaseMapsTransformLayer. `selectableAnnotations` (Dessin module): the
// point-based annotations answer the pointer, so the editor can select them
// as read-only "overlay::" footprints.
export default memo(function OverlayBaseMapsLayer({
  overlays,
  hostContainerK,
  visibleViewBox,
  spriteImage,
  sizeVariant,
  keepOriginalColors = false,
  // display of the overlaid IMAGES ({ hideImage, opacity, grayScale }) — the
  // global image mode in the consultation modules, none otherwise
  imageDisplay,
  selectableAnnotations = false,
}) {
  // data

  // The selected overlay is the one being moved: never culled (its content
  // slides under a still camera during the gesture).
  const selectedBaseMapId = useSelector((s) => {
    const item = selectSelectedItems(s)?.[0];
    return item?.type === "BASE_MAP" ? item.id : null;
  });

  // render

  if (!overlays?.length) return null;

  return (
    <g
      {...{ [OVERLAY_WRAPPER_ATTRIBUTE]: "" }}
      style={
        keepOriginalColors
          ? OVERLAY_CONTENT_STYLE_ORIGINAL_COLORS
          : OVERLAY_CONTENT_STYLE
      }
    >
      {nonInteractiveStyles}
      {overlays.map((overlay) => (
        <NodeBaseMapOverlay
          key={overlay.baseMap.id}
          baseMap={overlay.baseMap}
          matrix={overlay.matrix}
          matrixStr={overlay.matrixStr}
          showImage={overlay.showImage && !imageDisplay?.hideImage}
          imageOpacity={imageDisplay?.opacity}
          imageGrayScale={imageDisplay?.grayScale}
          annotations={overlay.annotations}
          hostContainerK={hostContainerK}
          visibleViewBox={
            overlay.baseMap.id === selectedBaseMapId ? null : visibleViewBox
          }
          spriteImage={spriteImage}
          sizeVariant={sizeVariant}
          selectableAnnotations={selectableAnnotations}
        />
      ))}
    </g>
  );
});
