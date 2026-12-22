import { memo, useMemo } from "react";
import PropTypes from "prop-types";

import { useSelector } from "react-redux";

import useBaseMapVectorPack from "../hooks/useBaseMapVectorPack";
import getHiddenVectorLayerNames from "../utils/getHiddenVectorLayerNames";
import getVectorPackSvgBuckets from "../utils/getVectorPackSvgBuckets";
import { getHiddenLayerIndexes } from "../utils/vectorPack";
import isBaseMapVectorsHidden from "../utils/isBaseMapVectorsHidden";
import { getBaseMapsVectorModeOpacity } from "Features/baseMaps/constants/baseMapsVectorMode";

const HATCHING_SPACING = 12;
const bucketsByPack = new WeakMap();

function getBuckets(pack) {
  let buckets = bucketsByPack.get(pack);
  if (!buckets) {
    buckets = getVectorPackSvgBuckets(pack);
    bucketsByPack.set(pack, buckets);
  }
  return buckets;
}

const TEXT_ANCHORS = { LEFT: "start", RIGHT: "end" };

// Vectors imported with a base map (DXF / SVG…), drawn from its pack
// (utils/vectorPack.js) in the base map's local pixels: a few batched paths,
// whatever the number of vectors. Display only — inert to the pointer; the
// brush and the hover detection read the pack through its spatial index.
// Shown / hidden per base map and per source layer from the base maps list
// (baseMaps.hiddenVectorsBaseMapIds / hiddenVectorLayerNamesById), and for
// every base map by the bottom bar « Vecteurs » mode (hidden / translucent /
// as imported, viewers.baseMapsVectorMode).
function LayerBaseMapVectors({ baseMap, imageSize, meterByPx, containerK }) {
  // data

  const baseMapId = baseMap?.id;
  const hidden = useSelector((s) => isBaseMapVectorsHidden(s, baseMapId));
  const hiddenNamesById = useSelector(
    (s) => s.baseMaps.hiddenVectorLayerNamesById
  );
  // bottom bar « Vecteurs » mode: translucent or as imported
  const opacity = useSelector((s) =>
    getBaseMapsVectorModeOpacity(s.viewers.baseMapsVectorMode)
  );
  const pack = useBaseMapVectorPack(baseMap, { enabled: !hidden });

  // helpers

  const hiddenLayerNamesKey = getHiddenVectorLayerNames(
    baseMap,
    hiddenNamesById
  ).join("\n");
  const hiddenLayers = useMemo(
    () =>
      pack
        ? getHiddenLayerIndexes(pack, hiddenLayerNamesKey.split("\n"))
        : null,
    [pack, hiddenLayerNamesKey]
  );
  const buckets = useMemo(() => (pack ? getBuckets(pack) : null), [pack]);
  const hatchColors = useMemo(
    () => [
      ...new Set(
        (pack?.styles ?? [])
          .filter((style) => style.fillType?.startsWith("HATCHING"))
          .map((style) => style.fillColor)
      ),
    ],
    [pack]
  );

  // render

  if (!pack || hidden) return null;

  // The pack frame is the reference image; kept exact if they ever differ.
  const scaleX = imageSize?.width > 0 ? imageSize.width / pack.size.width : 1;
  const scaleY =
    imageSize?.height > 0 ? imageSize.height / pack.size.height : 1;
  const hatchId = (color) =>
    `vector-hatch-${baseMapId}-${hatchColors.indexOf(color)}`;
  // same fixed screen size as the hatching of the annotations
  const patternStyle = {
    transform: `scale(calc(1 / (var(--map-zoom, 1) * ${containerK || 1})))`,
  };

  return (
    <g
      data-layer="BASE_MAP_VECTORS"
      transform={
        scaleX !== 1 || scaleY !== 1 ? `scale(${scaleX} ${scaleY})` : undefined
      }
      style={{ pointerEvents: "none" }}
      opacity={opacity < 1 ? opacity : undefined}
      strokeLinejoin="round"
    >
      {hatchColors.length > 0 && (
        <defs>
          {hatchColors.map((color) => (
            <pattern
              key={color}
              id={hatchId(color)}
              patternUnits="userSpaceOnUse"
              width={HATCHING_SPACING}
              height={HATCHING_SPACING}
              style={patternStyle}
            >
              <path
                d={`M 0,${HATCHING_SPACING} L ${HATCHING_SPACING},0`}
                stroke={color}
                strokeWidth={2}
              />
            </pattern>
          ))}
        </defs>
      )}
      {buckets.map((bucket) => {
        if (hiddenLayers.has(bucket.layer)) return null;
        const { style } = bucket;
        const hasStroke =
          Boolean(style.strokeColor) && (style.strokeOpacity ?? 1) > 0;
        // A real-world width scales with the plan; otherwise a hairline of
        // constant screen width.
        const realWidth =
          style.strokeWidthUnit === "CM" && meterByPx > 0
            ? style.strokeWidth / 100 / meterByPx
            : null;
        return (
          <path
            key={bucket.key}
            d={bucket.d}
            fill={
              !bucket.polygon
                ? "none"
                : style.fillType?.startsWith("HATCHING")
                  ? `url(#${hatchId(style.fillColor)})`
                  : style.fillColor
            }
            fillOpacity={bucket.polygon ? (style.fillOpacity ?? 1) : undefined}
            fillRule="nonzero"
            stroke={hasStroke ? style.strokeColor : "none"}
            strokeOpacity={hasStroke ? (style.strokeOpacity ?? 1) : undefined}
            strokeWidth={
              realWidth ??
              (style.strokeWidthUnit === "PX" ? style.strokeWidth : 1)
            }
            vectorEffect={realWidth === null ? "non-scaling-stroke" : undefined}
          />
        );
      })}
      {pack.texts.map((text, index) => {
        if (hiddenLayers.has(text.layer)) return null;
        const lines = String(text.text ?? "").split("\n");
        const x =
          text.textAlign === "LEFT"
            ? -text.width / 2
            : text.textAlign === "RIGHT"
              ? text.width / 2
              : 0;
        return (
          <text
            key={index}
            transform={`translate(${text.x} ${text.y}) rotate(${text.rotation || 0})`}
            fill={text.color}
            fontFamily="Arial"
            fontSize={text.fontSize}
            textAnchor={TEXT_ANCHORS[text.textAlign] ?? "middle"}
            dominantBaseline="central"
          >
            {lines.map((line, i) => (
              <tspan
                key={i}
                x={x}
                y={(i - (lines.length - 1) / 2) * text.fontSize * 1.2}
              >
                {line}
              </tspan>
            ))}
          </text>
        );
      })}
    </g>
  );
}

LayerBaseMapVectors.propTypes = {
  baseMap: PropTypes.object,
  imageSize: PropTypes.shape({
    width: PropTypes.number,
    height: PropTypes.number,
  }),
  meterByPx: PropTypes.number,
  containerK: PropTypes.number,
};

export default memo(LayerBaseMapVectors);
