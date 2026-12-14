import { useId, useMemo } from "react";

import blendLegendLayers from "../utils/blendLegendLayers";
import { getLegendPatternPathD } from "../utils/getLegendPatternLines";

// Small square preview of a legend style (color + texture), or of the
// superposition of several ones. layers: [{color, fillType}].
export default function LegendFillSwatch({
  layers,
  color,
  fillType,
  size = 12,
  radius = 2,
  tile = 6,
}) {
  // data

  const id = useId();
  const blend = useMemo(
    () => blendLegendLayers(layers ?? [{ color, fillType }]),
    [layers, color, fillType]
  );

  // render

  if (!blend) return null;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{ display: "block", flexShrink: 0, borderRadius: radius }}
    >
      <defs>
        {blend.patterns.map((pattern, index) => (
          <pattern
            key={index}
            id={`${id}-${index}`}
            width={tile}
            height={tile}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={getLegendPatternPathD(pattern.fillType, tile)}
              stroke={pattern.color}
              strokeWidth={1}
              fill="none"
            />
          </pattern>
        ))}
      </defs>
      <rect
        width={size}
        height={size}
        fill={blend.color}
        fillOpacity={blend.hasSolid ? 1 : 0.12}
      />
      {blend.patterns.map((_, index) => (
        <rect
          key={index}
          width={size}
          height={size}
          fill={`url(#${id}-${index})`}
        />
      ))}
      <rect
        x={0.5}
        y={0.5}
        width={size - 1}
        height={size - 1}
        rx={radius}
        fill="none"
        stroke={blend.color}
        strokeWidth={1}
      />
    </svg>
  );
}
