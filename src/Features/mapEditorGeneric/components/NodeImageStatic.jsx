import { memo, useId, useMemo } from "react";
import { useSelector } from "react-redux";

import { selectImagesConnector } from "Features/popperImages/popperImagesSlice";

import theme from "Styles/theme";

import NodeImageToolbarOverlay from "./NodeImageToolbarOverlay";
import ImageIndexBadgeSvg from "Features/popperImages/components/ImageIndexBadgeSvg";
import {
  getImageAnchorPoint,
  getImageConnectorGeometry,
  getImagePinnedAnchor,
} from "Features/imageAnnotations/utils/imageConnector";
import {
  DEFAULT_IMAGE_CONNECTOR_SIZE,
  IMAGE_CONNECTOR_DASH,
} from "Features/imageAnnotations/utils/getImageConnectorConfig";
import getCotePageScale from "Features/annotations/utils/getCotePageScale";
import usePxSizing from "../hooks/usePxSizing";
import {
  IMAGE_BADGE_HEIGHT_PX,
  IMAGE_BADGE_WIDTH_PX,
  IMAGE_VEIL_ELEMENT_OPACITY,
  IMAGE_VEIL_FILL_OPACITY,
} from "Features/popperImages/constants/imageDisplay";

// Taille des poignées de redimensionnement (en pixels écran fixes)
const HANDLE_SIZE = 10; // Un peu plus grand pour faciliter le grab
const HALF_HANDLE = HANDLE_SIZE / 2;
const ROTATION_HANDLE_OFFSET = 30; // Distance de la poignée de rotation (en pixels locaux)
// Arrow head of the link line (page pt at the default connector size), tip
// at the origin, pointing +x.
const ARROW_HEAD_PATH = "M0,0 L-13,-5.5 L-13,5.5 Z";

export default memo(function NodeImageStatic({
  imageAnnotation,
  hovered,
  selected,
  dragged,
  grayScale = false,
  containerK = 1,
  draggedPartType,
  baseMapMeterByPx,
  printMode,
  // PopperImages display: "IN_SITU" (photo in the map, numbered) or
  // "EX_SITU" (photo listed in the panel: only the anchor stays here, with
  // its number when the "Numéro" link is on). `imageVeiled`: another image is
  // selected → white veil on the photo, faded connector / badge.
  imagesDisplayMode = "IN_SITU",
  imagesLinkNumber = false,
  imageDisplayIndex,
  imageVeiled = false,
  // PopperImages count pill off: the photo leaves the map entirely.
  imagesHidden = false,
}) {
  const { bbox, image, id, opacity } = imageAnnotation;
  const { x, y, width, height } = bbox ?? {};

  // Fallbacks
  const displayWidth = width || 100;
  const displayHeight = height || 100;
  const src = image?.imageUrlClient;

  // --- 1. CALCUL DE L'ÉCHELLE INVERSE (Même logique que NodePolyline) ---
  // Cela permet de contrer le zoom de la caméra (var(--map-zoom)) et l'échelle du conteneur (containerK)
  // One clipPath per rendered instance: the same annotation may be drawn
  // twice (static layer + transient drag preview) with different sizes.
  const clipId = useId();
  // Global display setting of the photos (DialogImagesDisplayOptions).
  const imagesConnector = useSelector(selectImagesConnector);

  const handleScaleTransform = useMemo(() => {
    const k = containerK || 1;
    return `scale(calc(1 / (var(--map-zoom, 1) * ${k})))`;
  }, [containerK]);

  // Top-centre of the ROTATED bbox (base-map px): the overlay toolbar sits
  // outside the rotate group so it never turns with the image.
  const overlayAnchor = useMemo(() => {
    const cx = displayWidth / 2;
    const cy = displayHeight / 2;
    const rotation = imageAnnotation.rotation || 0;
    const rad = (rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const ax = (x || 0) + cx;
    const ay = (y || 0) + cy;
    let minY = Infinity;
    for (const [dx, dy] of [
      [-cx, -cy],
      [cx, -cy],
      [cx, cy],
      [-cx, cy],
    ]) {
      const ry = ay + dx * sin + dy * cos;
      if (ry < minY) minY = ry;
    }
    return { x: ax, y: minY };
  }, [x, y, displayWidth, displayHeight, imageAnnotation.rotation]);

  // « Objet 2D » (template flag): a scaled symbol, not a photo — fixed size
  // (no resize handles, no scale / change-image overlay) and independent
  // from the Photos panel (never hidden, ex situ nor veiled by it).
  const isObject2D = Boolean(imageAnnotation.isObject2D);

  // Page-pt → image-px scale of the connector end marker ("SCREEN" px sizing
  // of the 2D editor: one pt is one screen px instead, usePxSizing).
  const { unitScale: markerPageScale } = usePxSizing({
    pageScale: getCotePageScale(imageAnnotation),
    containerK,
  });

  if (!src || (imagesHidden && !isObject2D)) return null;

  // Props pour le drag global (déplacement)
  const interactionProps = {
    "data-node-id": id,
    "data-node-entity-id": imageAnnotation.entityId,
    "data-node-listing-id": imageAnnotation.listingId,
    "data-node-type": "ANNOTATION",
    "data-annotation-type": "IMAGE",
    "data-interaction": "draggable",
  };

  // Floating paper: a white frame around the photo (margin proportional to
  // the print, like a real photo border — an SVG rect cannot follow the
  // screen zoom) and a drop shadow of constant SCREEN size, applied on a
  // group wrapping the rotated one so the shadow offset never turns with the
  // image. No shadow in print / export nor during a drag (the transient
  // preview is translucent anyway).
  const framePad = Math.min(
    24,
    Math.max(2, Math.min(displayWidth, displayHeight) * 0.03)
  );
  // « Sans cadre » (imageAnnotation.hideImageFrame — logo of a title block,
  // pictogram…): the bare picture, no white paper frame, no rounded
  // corners, no shadow.
  const hideFrame = Boolean(imageAnnotation.hideImageFrame);
  const frameRadius = hideFrame ? 0 : framePad;
  const frameRect = {
    x: -framePad,
    y: -framePad,
    width: displayWidth + 2 * framePad,
    height: displayHeight + 2 * framePad,
    rx: frameRadius,
  };
  const screenPx = (px) =>
    `calc(${px}px / (var(--map-zoom, 1) * ${containerK || 1}))`;
  const paperShadow =
    printMode || dragged || hideFrame
      ? "none"
      : hovered && !selected
        ? `drop-shadow(0 ${screenPx(2)} ${screenPx(3)} rgba(0,0,0,0.3)) drop-shadow(0 ${screenPx(10)} ${screenPx(20)} rgba(0,0,0,0.28))`
        : `drop-shadow(0 ${screenPx(1)} ${screenPx(2)} rgba(0,0,0,0.25)) drop-shadow(0 ${screenPx(6)} ${screenPx(14)} rgba(0,0,0,0.22))`;

  // Style de bordure
  const borderStyle = {
    fill: "none",
    strokeWidth: 2, // On peut mettre une valeur fixe si on utilise vector-effect
    vectorEffect: "non-scaling-stroke", // Garde le trait fin même au zoom
    pointerEvents: "none",
  };

  const cx = displayWidth / 2;
  const cy = displayHeight / 2;
  const rotation = imageAnnotation.rotation || 0;
  const connector = imageAnnotation.hasConnector
    ? getImageConnectorGeometry(imageAnnotation)
    : null;
  // Link line style (global photos setting): colour of the line and of its
  // end marker, and the marker drawn on the anchor — numbered badge, arrow
  // head or dot.
  const {
    color: connectorColor,
    end: connectorEnd,
    line: connectorLine,
    size: connectorSize,
  } = imagesConnector;
  // The end marker (badge, arrow head, dot) is FIXED relative to the plan:
  // sized in page points of the base map's print zone (same rule as COTE /
  // FREE_TEXT ink), not screen-constant. Its geometry is drawn for the
  // default size and scaled to `imageConnectorSize`.
  const markerScaleTransform = `scale(${
    (markerPageScale * connectorSize) /
    DEFAULT_IMAGE_CONNECTOR_SIZE
  })`;
  // An arrow needs a visible line to follow: otherwise it falls back to a dot.
  const arrowAngle =
    connectorEnd === "ARROW" && connector && !connector.inside
      ? (Math.atan2(
          connector.target.y - connector.end.y,
          connector.target.x - connector.end.x
        ) *
          180) /
        Math.PI
      : null;

  // Arrow head / dot on the anchor (inside a `markerScaleTransform` group).
  const renderEndMarker = ({ radius, markerProps }) =>
    arrowAngle !== null ? (
      <g transform={`rotate(${arrowAngle})`}>
        <path
          d={ARROW_HEAD_PATH}
          fill={connectorColor}
          stroke="white"
          strokeWidth={1}
          strokeLinejoin="round"
          {...markerProps}
        />
      </g>
    ) : (
      <circle
        r={radius}
        fill={connectorColor}
        stroke="white"
        strokeWidth={1.5}
        {...markerProps}
      />
    );

  // --- 2. RENDU DES POIGNÉES AVEC SCALE FIXE ---
  const renderHandle = (type, hx, hy) => (
    <g
      transform={`translate(${hx}, ${hy})`} // 1. On se place au coin
      style={{ pointerEvents: "auto" }}
    >
      {/* 2. On applique l'échelle inverse pour que le contenu reste fixe à l'écran */}
      <g style={{ transform: handleScaleTransform }}>
        <rect
          x={-HALF_HANDLE} // Centré
          y={-HALF_HANDLE}
          width={HANDLE_SIZE}
          height={HANDLE_SIZE}
          fill="#fff"
          stroke={theme.palette.secondary.main}
          strokeWidth={1.5}
          // Attributs pour l'interaction
          data-interaction="resize-annotation"
          data-handle-type={type}
          data-node-id={id}
          data-node-type="ANNOTATION"
          style={{ cursor: `${type.toLowerCase()}-resize` }}
        />
      </g>
    </g>
  );

  // Poignée de rotation (Ronde, au dessus)
  const renderRotationHandle = () => (
    <g
      transform={`translate(${cx}, ${-ROTATION_HANDLE_OFFSET})`}
      style={{ pointerEvents: "auto" }}
    >
      {/* Ligne de liaison (ne subit pas l'échelle inverse pour rester attachée visuellement) */}
      <line
        x1={0}
        y1={0}
        x2={0}
        y2={ROTATION_HANDLE_OFFSET}
        stroke={theme.palette.editor?.selected || "#00ff00"}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />

      {/* La poignée ronde */}
      <g style={{ transform: handleScaleTransform }}>
        <circle
          cx={0}
          cy={0}
          r={HALF_HANDLE}
          fill="#fff"
          stroke={theme.palette.editor?.selected || "#00ff00"}
          strokeWidth={1.5}
          data-interaction="rotate-annotation" // <--- Nouvelle interaction
          data-node-id={id}
          data-node-type="ANNOTATION"
          style={{ cursor: "grab" }}
        />
      </g>
    </g>
  );

  // Angle badge shown while rotating (counter-rotated to stay readable) —
  // same feedback as NodeObject3DStatic.
  const renderAngleBadge = () => {
    const displayedAngle = Math.round(((rotation % 360) + 360) % 360);
    return (
      <g
        transform={`translate(${cx}, ${cy}) rotate(${-rotation})`}
        style={{ pointerEvents: "none" }}
      >
        <g style={{ transform: handleScaleTransform }}>
          <rect
            x={-26}
            y={-12}
            width={52}
            height={24}
            rx={12}
            fill="rgba(0,0,0,0.75)"
          />
          <text
            x={0}
            y={4}
            textAnchor="middle"
            fill="#fff"
            fontSize={12}
            fontFamily={theme.typography?.fontFamily}
          >
            {displayedAngle}°
          </text>
        </g>
      </g>
    );
  };

  const exSitu = imagesDisplayMode !== "IN_SITU" && !isObject2D;
  const showBadge = imageDisplayIndex != null && !printMode;
  // In situ the numbered badge IS the photo position: the photo is drawn
  // with its top-left corner on it (see getImageEffectiveBbox) and the badge
  // is the grip moving both. A photo dragged away from it (`hasConnector`)
  // is joined to it by the link line; the plain connector dot only remains
  // where no badge is drawn (print, « Objet 2D »).
  const badgeGrip = showBadge && !isObject2D;
  const badgeAnchor = badgeGrip ? getImageAnchorPoint(imageAnnotation) : null;
  // Two independent settings in situ:
  // - the connector end marks the ANCHOR: numbered badge, arrow head or dot;
  // - "Numéro" shows the number on the top-left corner of the PHOTO — which
  //   is the anchor itself while the photo is pinned (one badge there, in
  //   place of the grip dot), a separate corner badge once it is detached.
  const numberOnAnchor =
    connectorEnd === "NUMBER" || (imagesLinkNumber && !connector);
  const cornerBadgePoint =
    badgeGrip && imagesLinkNumber && connector
      ? getImagePinnedAnchor(imageAnnotation)
      : null;
  const veiled = imageVeiled && !isObject2D;
  const veilOpacity = veiled ? IMAGE_VEIL_ELEMENT_OPACITY : 1;

  // --- EX SITU: anchor only ---
  // The photo lives in a tile (overlay panel / print zones). The anchor shows
  // the connector end: the numbered badge, a dot, or — arrow end — a small
  // dot only, the arrow head being drawn by the overlay that draws the tile →
  // anchor leader (it knows the direction). Either carries the BADGE
  // interaction (click = select, drag = move the anchor
  // AND the photo), exactly as the in-situ badge.
  if (exSitu) {
    const anchor = getImageAnchorPoint(imageAnnotation);
    // Secondary colour (not the editor's neon selection green).
    const selectedStroke = theme.palette.secondary.main;
    const asBadge = connectorEnd === "NUMBER" && showBadge;
    const asArrow = connectorEnd === "ARROW";
    return (
      <g style={{ opacity: (dragged ? 0.7 : (opacity ?? 1)) * veilOpacity }}>
        <g transform={`translate(${anchor.x}, ${anchor.y})`}>
          <g style={{ transform: handleScaleTransform }}>
            {asBadge ? (
              <>
                <ImageIndexBadgeSvg
                  number={imageDisplayIndex}
                  stroke={selected ? selectedStroke : "#fff"}
                  strokeWidth={selected ? 2.5 : 1.5}
                />
                <rect
                  x={-IMAGE_BADGE_WIDTH_PX / 2}
                  y={-IMAGE_BADGE_HEIGHT_PX / 2}
                  width={IMAGE_BADGE_WIDTH_PX}
                  height={IMAGE_BADGE_HEIGHT_PX}
                  fill="transparent"
                  {...interactionProps}
                  data-part-type="BADGE"
                  style={{ cursor: "pointer" }}
                />
              </>
            ) : (
              <>
                {asArrow && (
                  <circle r={2.5} fill={connectorColor} pointerEvents="none" />
                )}
                <circle
                  r={selected ? 7 : 5}
                  fill={asArrow ? "transparent" : connectorColor}
                  stroke={
                    selected ? selectedStroke : asArrow ? "none" : "white"
                  }
                  strokeWidth={1.5}
                  {...interactionProps}
                  data-part-type="BADGE"
                  style={{ cursor: "pointer" }}
                />
              </>
            )}
          </g>
        </g>
      </g>
    );
  }

  // --- RENDU ---
  return (
    <g style={{ opacity: dragged ? 0.7 : opacity }}>
      {connector && (
        <g style={{ opacity: veilOpacity }}>
          {!connector.inside && connectorLine !== "NONE" && (
            <line
              x1={connector.target.x}
              y1={connector.target.y}
              x2={connector.end.x}
              y2={connector.end.y}
              stroke={connectorColor}
              strokeWidth={1.5}
              strokeDasharray={
                connectorLine === "DASHED" ? IMAGE_CONNECTOR_DASH : undefined
              }
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          )}
          {!badgeGrip && (
            <g
              transform={`translate(${connector.target.x}, ${connector.target.y})`}
            >
              <g transform={markerScaleTransform}>
                {renderEndMarker({
                  radius: selected ? 6 : 4,
                  markerProps: {
                    ...interactionProps,
                    "data-part-type": "TARGET",
                    style: { cursor: "crosshair" },
                  },
                })}
              </g>
            </g>
          )}
        </g>
      )}
      <g style={{ filter: paperShadow }}>
        <g
          transform={`translate(${x || 0}, ${y || 0}) rotate(${rotation}, ${cx}, ${cy})`}
        >
          {/* Conteneur principal draggable (frame included: grabbable) */}
          <g
            {...interactionProps}
            style={{
              cursor: selected ? "move" : hovered ? "pointer" : "default",
            }}
          >
            <defs>
              <clipPath id={clipId}>
                <rect
                  width={displayWidth}
                  height={displayHeight}
                  rx={Math.max(0, frameRadius - framePad / 2)}
                />
              </clipPath>
            </defs>

            {/* Paper frame */}
            {!hideFrame && <rect {...frameRect} fill="#fff" />}

            <g clipPath={`url("#${clipId}")`}>
              <image
                href={src}
                x={0}
                y={0}
                width={displayWidth}
                height={displayHeight}
                preserveAspectRatio="none"
                transform={
                  imageAnnotation.imageFlipY
                    ? `translate(0, ${displayHeight}) scale(1, -1)`
                    : undefined
                }
                style={{
                  imageRendering: "optimizeSpeed",
                  filter: grayScale ? "grayscale(100%)" : "none",
                }}
              />
            </g>

            {/* White veil: another photo is selected */}
            {veiled && (
              <rect
                {...frameRect}
                fill="#fff"
                fillOpacity={IMAGE_VEIL_FILL_OPACITY}
                pointerEvents="none"
              />
            )}

            {/* Bordure Hover */}
            {hovered && !selected && !dragged && (
              <rect
                {...frameRect}
                {...borderStyle}
                stroke={theme.palette.baseMap.hovered || "#2196f3"}
              />
            )}

            {/* Bordure Sélection */}
            {selected && (
              <rect
                {...frameRect}
                {...borderStyle}
                stroke={theme.palette.baseMap.selected || "#ff9800"}
              />
            )}
          </g>

          {/* Poignées de redimensionnement */}
          {/* Elles sont rendues après l'image pour être au-dessus */}
          {selected && !dragged && (
            <g>
              {/* No NW handle on photos: that corner belongs to the badge
                (its drag moves the photo, it must not resize it). */}
              {!isObject2D && renderHandle("NE", displayWidth, 0)}
              {!isObject2D && renderHandle("SW", 0, displayHeight)}
              {!isObject2D && renderHandle("SE", displayWidth, displayHeight)}
              {renderRotationHandle()}
            </g>
          )}

          {dragged && draggedPartType === "ROTATE" && renderAngleBadge()}

        </g>
      </g>

      {/* Display number (PopperImages tile) on the anchor — the visual
        top-left corner of a pinned photo, rotated or not —, sized in page
        points (fixed relative to the plan), never rotated.
        Grip: dragging it moves the badge AND the photo. */}
      {badgeGrip && (
        <g transform={`translate(${badgeAnchor.x}, ${badgeAnchor.y})`}>
          <g transform={markerScaleTransform}>
            {numberOnAnchor ? (
              <ImageIndexBadgeSvg
                number={imageDisplayIndex}
                dimmed={veiled}
                fill={connectorColor}
              />
            ) : (
              // Arrow / dot instead of the badge. A pinned photo has no link
              // line: its anchor is then a plain grip dot, shown only while
              // the photo is hovered or selected.
              <g
                style={{
                  pointerEvents: "none",
                  opacity:
                    !connector && !selected && !hovered
                      ? 0
                      : veiled
                        ? IMAGE_VEIL_ELEMENT_OPACITY
                        : 1,
                }}
              >
                {renderEndMarker({ radius: selected ? 6 : 5 })}
              </g>
            )}
            <rect
              x={-IMAGE_BADGE_WIDTH_PX / 2}
              y={-IMAGE_BADGE_HEIGHT_PX / 2}
              width={IMAGE_BADGE_WIDTH_PX}
              height={IMAGE_BADGE_HEIGHT_PX}
              fill="transparent"
              {...interactionProps}
              data-part-type="BADGE"
              style={{
                cursor: selected ? "move" : "pointer",
                pointerEvents: dragged ? "none" : "auto",
              }}
            />
          </g>
        </g>
      )}

      {/* "Numéro": number on the visual top-left corner of the detached
        photo (not a grip: the photo body drags it). */}
      {cornerBadgePoint && (
        <g
          transform={`translate(${cornerBadgePoint.x}, ${cornerBadgePoint.y})`}
          style={{ pointerEvents: "none" }}
        >
          <g transform={markerScaleTransform}>
            <ImageIndexBadgeSvg
              number={imageDisplayIndex}
              dimmed={veiled}
              fill={connectorColor}
            />
          </g>
        </g>
      )}

      {/* Overlay toolbar (scale / change image) — outside the rotate group */}
      {connector?.inside && selected && !dragged && !badgeGrip && (
        <g
          transform={`translate(${connector.target.x}, ${connector.target.y})`}
        >
          <g transform={markerScaleTransform}>
            <circle
              r={6}
              fill={connectorColor}
              stroke="white"
              strokeWidth={1.5}
              {...interactionProps}
              data-part-type="TARGET"
              style={{ cursor: "crosshair" }}
            />
          </g>
        </g>
      )}
      {selected && !dragged && !printMode && !isObject2D && (
        <NodeImageToolbarOverlay
          annotation={imageAnnotation}
          anchor={overlayAnchor}
          containerK={containerK}
          baseMapMeterByPx={baseMapMeterByPx}
        />
      )}
    </g>
  );
});
