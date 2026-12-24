import { useId } from "react";

import getFillPatternTiles from "../utils/getFillPatternTiles";

// A shape filled with a pattern ("motif"), as SVG: the <pattern> defs of the
// pattern and the shape painted once per tile, on top of each other.
// Display only (no pointer events) — the caller keeps its own hit shape.
//
//   d            path of the shape, in the user space of the parent
//   fillPattern  { lines, tile? } (PAT model, see fillPatternConstants)
//   unitPx       size of one pattern unit, in user units
//   lineWidthPx  pen width, in user units
//   origin       where the pattern origin sits (default: user space origin)
export default function FillPatternLayers({
  d,
  fillPattern,
  unitPx,
  lineWidthPx,
  color,
  opacity = 1,
  fillRule = "evenodd",
  origin,
}) {
  // data

  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const tiles = getFillPatternTiles(fillPattern);

  // helpers

  const hasSize = unitPx > 0 && Number.isFinite(unitPx);
  // Y-up pattern space → Y-down user space.
  const baseTransform =
    `translate(${origin?.x ?? 0} ${origin?.y ?? 0}) ` +
    `scale(${unitPx} ${-unitPx})`;
  const strokeWidth = hasSize ? lineWidthPx / unitPx : 0;

  // render

  if (!d || !tiles.length || !hasSize) return null;

  return (
    <g pointerEvents="none" opacity={opacity}>
      <defs>
        {tiles.map((tile, index) => (
          <pattern
            key={index}
            id={`${id}-${index}`}
            patternUnits="userSpaceOnUse"
            width={tile.width}
            height={tile.height}
            patternTransform={`${baseTransform} ${tile.transform}`}
          >
            {tile.segments.map(([x1, y1, x2, y2], segmentIndex) => (
              <line
                key={segmentIndex}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={color}
                strokeWidth={strokeWidth}
                strokeLinecap="butt"
              />
            ))}
            {tile.dots.map(([cx, cy], dotIndex) => (
              <circle
                key={"dot-" + dotIndex}
                cx={cx}
                cy={cy}
                r={strokeWidth * 0.9}
                fill={color}
              />
            ))}
          </pattern>
        ))}
      </defs>
      {tiles.map((_, index) => (
        <path
          key={index}
          d={d}
          fill={`url(#${id}-${index})`}
          fillRule={fillRule}
          stroke="none"
        />
      ))}
    </g>
  );
}
