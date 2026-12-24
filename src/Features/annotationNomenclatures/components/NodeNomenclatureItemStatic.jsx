import usePxSizing from "Features/mapEditorGeneric/hooks/usePxSizing";

import { getTextPageScale } from "Features/annotations/constants/freeTextConstants";

import {
  DEFAULT_POINTER_STYLE,
  ITEM_ARROW_HALF_WIDTH,
  ITEM_ARROW_LENGTH,
  ITEM_COLOR,
  ITEM_DOT_RADIUS,
  ITEM_FONT_SIZE,
  ITEM_SELECTION_COLOR,
  ITEM_STROKE_WIDTH,
  ITEM_STUB_LENGTH,
  POINTER_STYLE_DOT,
} from "../constants/nomenclatureConstants";
import {
  getArrowHeadPoints,
  getItemRadius,
  getNomenclatureLeaderGeometry,
} from "../utils/nomenclatureItemGeometry";

const toPoints = (points) => points.map((p) => `${p.x},${p.y}`).join(" ");

// Item of a nomenclature: a disc carrying the item number, linked to the
// pointed spot by a leader with one break point, ending with an arrow or a
// dot (`pointerStyle`).
//
// A LABEL annotation flagged `isNomenclatureItem` (NodeLabelStatic delegates
// here): targetPoint = the pointed spot, labelPoint = the disc centre, and
// the part types of the LABEL drag pipeline — LABEL_BOX moves the disc alone
// (the pointer stays), TARGET moves the pointer alone, LINK both.
// MAP-FIXED like its table: every size is in page points of the print zone.
//
// `ghost`: placement preview (no data attribute, no pointer event).
export default function NodeNomenclatureItemStatic({
  annotation,
  annotationOverride,
  hovered,
  selected,
  dragged,
  containerK = 1,
  forceHideLabel = false,
  ghost = false,
}) {
  // helpers

  const data = { ...annotation, ...annotationOverride };
  const {
    id,
    targetPoint = { x: 0, y: 0 },
    labelPoint = targetPoint,
    nomenclatureNumber,
    label,
    pointerStyle = DEFAULT_POINTER_STYLE,
    pageFormat = "A4",
    imageLongSidePx,
    pagePxPerPt,
    hidden,
  } = data;

  // page pt → image px (print zone of the base map); one pt = one screen px
  // in "SCREEN" px sizing.
  const { unitScale } = usePxSizing({
    pageScale: getTextPageScale({ pagePxPerPt, pageFormat, imageLongSidePx }),
    containerK,
  });

  // Standalone LABEL rows are drawn by the hoisted labels pass: the main
  // pass asks to hide them (same rule as NodeLabelStatic).
  if (forceHideLabel) return null;

  const number = String(nomenclatureNumber ?? label ?? "");
  const radius = getItemRadius(number) * unitScale;
  const strokeWidth = ITEM_STROKE_WIDTH * unitScale;
  const isDot = pointerStyle === POINTER_STYLE_DOT;

  const leader = getNomenclatureLeaderGeometry({
    target: targetPoint,
    center: labelPoint,
    radius,
    stub: ITEM_STUB_LENGTH * unitScale,
  });
  const arrow =
    !isDot && leader.direction
      ? getArrowHeadPoints({
          target: targetPoint,
          direction: leader.direction,
          length: ITEM_ARROW_LENGTH * unitScale,
          halfWidth: ITEM_ARROW_HALF_WIDTH * unitScale,
        })
      : null;

  const dataProps = ghost
    ? {}
    : {
        "data-node-id": id,
        "data-node-entity-id": data.entityId,
        "data-node-listing-id": data.listingId,
        "data-node-type": "ANNOTATION",
        "data-annotation-type": "LABEL",
        "data-part-type": "LABEL_BOX",
        "data-interaction": "draggable",
      };
  const part = (partType) => (ghost ? {} : { "data-part-type": partType });
  const moveCursor = dragged ? "grabbing" : selected ? "move" : "pointer";

  // render

  return (
    <g
      {...dataProps}
      opacity={hidden ? 0.5 : ghost ? 0.85 : 1}
      style={{
        cursor: dragged ? "grabbing" : "pointer",
        pointerEvents: ghost ? "none" : undefined,
      }}
    >
      {/* leader: disc edge → break point → pointed spot */}
      {leader.points.length > 1 && (
        <>
          <polyline
            points={toPoints(leader.points)}
            fill="none"
            stroke={ITEM_COLOR}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
            pointerEvents="none"
          />
          {/* wide invisible copy: easier to grab (moves disc + pointer) */}
          <polyline
            points={toPoints(leader.points)}
            fill="none"
            stroke="transparent"
            strokeWidth={Math.max(strokeWidth, 8 * unitScale)}
            style={{ cursor: moveCursor, pointerEvents: "stroke" }}
            {...part("LINK")}
          />
        </>
      )}

      {/* pointer: arrow head or dot, on the pointed spot */}
      {arrow && (
        <polygon points={toPoints(arrow)} fill={ITEM_COLOR} pointerEvents="none" />
      )}
      {isDot && (
        <circle
          cx={targetPoint.x}
          cy={targetPoint.y}
          r={ITEM_DOT_RADIUS * unitScale}
          fill={ITEM_COLOR}
          pointerEvents="none"
        />
      )}
      {/* grab zone of the pointer (moves the pointer alone) */}
      <circle
        cx={targetPoint.x}
        cy={targetPoint.y}
        r={5 * unitScale}
        fill="transparent"
        stroke={selected ? ITEM_SELECTION_COLOR : "transparent"}
        strokeWidth={selected ? strokeWidth : 0}
        style={{ cursor: moveCursor, pointerEvents: "all" }}
        {...part("TARGET")}
      />

      {/* disc + number (moves the disc alone) */}
      <g transform={`translate(${labelPoint.x}, ${labelPoint.y})`}>
        {(selected || hovered) && (
          <circle
            r={radius + 1.5 * unitScale}
            fill="none"
            stroke={ITEM_SELECTION_COLOR}
            strokeWidth={(selected ? 1.2 : 0.6) * unitScale}
            strokeDasharray={
              hidden ? `${2 * unitScale} ${2 * unitScale}` : undefined
            }
            pointerEvents="none"
          />
        )}
        <circle
          r={radius}
          fill="#ffffff"
          stroke={ITEM_COLOR}
          strokeWidth={strokeWidth}
          style={{ cursor: moveCursor, pointerEvents: "all" }}
          {...part("LABEL_BOX")}
        />
        <text
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily='"Roboto", "Helvetica", "Arial", sans-serif'
          fontSize={ITEM_FONT_SIZE * unitScale}
          fontWeight="bold"
          fill={ITEM_COLOR}
          style={{ userSelect: "none", pointerEvents: "none" }}
        >
          {number}
        </text>
      </g>
    </g>
  );
}
