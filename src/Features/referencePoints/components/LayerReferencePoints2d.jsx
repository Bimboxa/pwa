import { useDispatch, useSelector } from "react-redux";

import { setSelectedItem } from "Features/selection/selectionSlice";

import { Tooltip } from "@mui/material";

import { REFERENCE_POINT_STYLE } from "../constants/referencePoints";
import getReferencePointTooltip from "../utils/getReferencePointTooltip";
import {
  buildReferencePointSelectionItem,
  selectSelectedReferencePointId,
} from "../utils/referencePointSelection";

const HALO = "rgba(255, 255, 255, 0.85)";

// World-space layer of the 2D editor: the reference points of the scope
// (« Point de repère » command), each at its orthogonal projection on the
// displayed base map (`items` of useReferencePointsOnBaseMap). A thin cross
// hair with a small ring and the name of the point, at a fixed screen size.
// - hover: tooltip « Point de repère — R1 » (+ the distance to the plane
//   when the point does not lie on this base map);
// - click: selects it (shared selection slice) → PopperReferencePoint.
// `interactive: false` (a draw is armed) lets the pointer through: the marks
// are then snap targets of the drawing, not click targets.
// Hidden in the captures.
export default function LayerReferencePoints2d({
  items,
  basePose,
  interactive = true,
}) {
  const dispatch = useDispatch();

  // data

  const selectedId = useSelector(selectSelectedReferencePointId);

  // handlers

  const handlePointerDown = (e, point) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    dispatch(setSelectedItem(buildReferencePointSelectionItem(point.id)));
  };

  const stop = (e) => e.stopPropagation();

  // render

  if (!items?.length || !(basePose?.k > 0)) return null;

  const { ringRadius, armLength, strokeWidth, labelFontSize, hitRadius } =
    REFERENCE_POINT_STYLE;

  return (
    <g
      transform={`translate(${basePose.x}, ${basePose.y}) scale(${basePose.k})`}
      style={{ pointerEvents: "none" }}
      data-capture-hide
    >
      {items.map(({ point, px }) => {
        const isSelected = point.id === selectedId;
        const color = isSelected
          ? REFERENCE_POINT_STYLE.selectedColor
          : REFERENCE_POINT_STYLE.color;
        const width = isSelected ? strokeWidth * 1.75 : strokeWidth;
        const mark = (stroke, w) => (
          <g fill="none" stroke={stroke} strokeWidth={w}>
            <line x1={-armLength} y1={0} x2={armLength} y2={0} />
            <line x1={0} y1={-armLength} x2={0} y2={armLength} />
            <circle cx={0} cy={0} r={ringRadius} />
          </g>
        );
        return (
          <g key={point.id} transform={`translate(${px.x}, ${px.y})`}>
            <Tooltip
              title={getReferencePointTooltip(point, { offset: px.offset })}
              placement="top"
              arrow
            >
              <g
                onPointerDown={(e) => handlePointerDown(e, point)}
                onMouseDown={stop}
                onClick={stop}
                onDoubleClick={stop}
                style={{
                  transform: `scale(calc(1 / (var(--map-zoom, 1) * ${basePose.k})))`,
                  pointerEvents: interactive ? "auto" : "none",
                  cursor: "pointer",
                }}
              >
                {/* hit zone */}
                <circle cx={0} cy={0} r={hitRadius} fill="transparent" />
                {/* white halo, then the thin mark */}
                {mark(HALO, width + 2)}
                {mark(color, width)}
                <text
                  x={ringRadius + 4}
                  y={-ringRadius - 3}
                  fontSize={labelFontSize}
                  fontWeight={600}
                  fontFamily="Roboto, Helvetica, Arial, sans-serif"
                  fill={color}
                  stroke={HALO}
                  strokeWidth={3}
                  paintOrder="stroke"
                  style={{ userSelect: "none" }}
                >
                  {point.name}
                </text>
              </g>
            </Tooltip>
          </g>
        );
      })}
    </g>
  );
}
