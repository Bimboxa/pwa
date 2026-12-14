import { useId, useMemo } from "react";

import { useSelector } from "react-redux";

import { HostPartHoverLayer } from "Features/hostParts/components/HostPartBrushHoverLayer";

import useDisplayedBusinessObjectPartLinks from "../hooks/useDisplayedBusinessObjectPartLinks";

import isVisibleFlatPolygon from "Features/hostParts/utils/isVisibleFlatPolygon";
import buildLinkHostModel, {
  isLinkHostAnnotation,
  isVisibleLinkHost,
} from "../utils/buildLinkHostModel";
import {
  findHostPart,
  getHostPartKindOfPartType,
  getHostSegmentPathD,
  indexHostParts,
} from "../utils/businessObjectHostPartLinks";
import { selectLinkBrushPartType } from "../utils/linkToolSelectors";
import { getLegendPatternPathD } from "Features/legend/utils/getLegendPatternLines";

// Tile of the legend textures, in screen px (NodePolylineStatic's hatching).
const PATTERN_SPACING = 12;

const toPath = (ring) =>
  ring.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ") + " Z";

// parts index of a resolved host (pixel frame), per annotation object
const indexCache = new WeakMap();
function getHostIndex(host) {
  let index = indexCache.get(host);
  if (!index) {
    index = indexHostParts(buildLinkHostModel(host));
    indexCache.set(host, index);
  }
  return index;
}

// 2D layer of the "Lien par partie" (see utils/businessObjectHostPartLinks),
// mounted in the annotations group of StaticMapContent (pixel frame of the
// resolved annotations):
// - the zones / segments linked to the business objects of the legend (or of
//   the object armed in the picking mode), drawn over their host in the
//   object's colour — grey and dashed for an excluded part
//   (useDisplayedBusinessObjectPartLinks). A part whose points are gone from
//   its host is not drawn (listed "à vérifier" in the object's panel);
// - while the link brush is armed ("Pinceau" tool): the zone (faces) or the
//   segment (edges) under the cursor, outlined and published for the click
//   (HostPartHoverLayer → pickHostPartForBusinessObjectLinkService).
// The parts picked in 3D (geometric snapshots) are drawn by the 3D editor.
// Pure overlay: no pointer events.
export default function BusinessObjectPartLinksLayer2d({ annotations }) {
  // data

  const partType = useSelector(selectLinkBrushPartType);
  const parts = useDisplayedBusinessObjectPartLinks();
  // edges: what one click covers (ToggleEdgeScope of the link helper)
  const edgeScopeMode = useSelector((s) => s.mapEditor.edgeScopeMode);
  const patternIdPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  // helpers

  const hasParts = parts.length > 0;
  const hostById = useMemo(() => {
    if (!hasParts) return null;
    const byId = new Map();
    (annotations ?? []).forEach((annotation) => {
      if (isLinkHostAnnotation(annotation)) byId.set(annotation.id, annotation);
    });
    return byId;
  }, [annotations, hasParts]);

  const shapes = useMemo(() => {
    if (!hostById) return [];
    const list = [];
    parts.forEach((part) => {
      const hostPart = part.row?.hostPart;
      const host = hostPart ? hostById.get(part.annotationId) : null;
      if (!host) return;
      const found = findHostPart(getHostIndex(host), {
        kind: hostPart.kind,
        key: part.hostPartKey,
      });
      if (found) list.push({ part, found });
    });
    return list;
  }, [parts, hostById]);

  // textures of the linked zones: one <pattern> per (texture, colour)
  const patterns = useMemo(() => {
    const byKey = new Map();
    shapes.forEach(({ part, found }) => {
      if (!found.zone) return;
      (part.legend?.patterns ?? []).forEach((pattern) => {
        const key = `${pattern.fillType}:${pattern.color}`;
        if (!byKey.has(key))
          byKey.set(key, {
            ...pattern,
            id: `${patternIdPrefix}-${byKey.size}`,
          });
      });
    });
    return byKey;
  }, [shapes, patternIdPrefix]);

  // in draw order: the last one is the topmost
  // faces: flat polygons; edges: polylines too
  const brushHosts = useMemo(
    () =>
      partType
        ? (annotations ?? []).filter(
            partType === "EDGE" ? isVisibleLinkHost : isVisibleFlatPolygon
          )
        : [],
    [annotations, partType]
  );

  // render

  if (!partType && shapes.length === 0) return null;
  const kind = partType ? getHostPartKindOfPartType(partType) : null;

  return (
    <>
      <g style={{ pointerEvents: "none" }}>
        <defs>
          {[...patterns.values()].map((pattern) => (
            <pattern
              key={pattern.id}
              id={pattern.id}
              patternUnits="userSpaceOnUse"
              width={PATTERN_SPACING}
              height={PATTERN_SPACING}
              // fixed size on screen, whatever the zoom
              style={{ transform: "scale(calc(1 / var(--map-zoom, 1)))" }}
            >
              <path
                d={getLegendPatternPathD(pattern.fillType, PATTERN_SPACING)}
                stroke={pattern.color}
                strokeWidth={2}
                fill="none"
              />
            </pattern>
          ))}
        </defs>
        {shapes.map(({ part, found }) =>
          found.zone ? (
            <g key={part.id}>
              {/* colour wash: light under a texture without plain fill */}
              <path
                d={[found.zone.ring, ...found.zone.holes].map(toPath).join(" ")}
                fill={part.color}
                fillOpacity={
                  part.isExcluded
                    ? 0.75
                    : part.legend?.patterns?.length && !part.legend.hasSolid
                      ? 0.18
                      : 0.6
                }
                fillRule="evenodd"
                stroke={part.color}
                strokeWidth={1.5}
                strokeDasharray={part.isExcluded ? "4 3" : undefined}
                vectorEffect="non-scaling-stroke"
              />
              {(part.legend?.patterns ?? []).map((pattern) => (
                <path
                  key={`${pattern.fillType}:${pattern.color}`}
                  d={[found.zone.ring, ...found.zone.holes]
                    .map(toPath)
                    .join(" ")}
                  fill={`url(#${
                    patterns.get(`${pattern.fillType}:${pattern.color}`)?.id
                  })`}
                  fillRule="evenodd"
                  stroke="none"
                />
              ))}
            </g>
          ) : (
            <path
              key={part.id}
              // a piece of an arc follows the arc
              d={getHostSegmentPathD(found.segment)}
              fill="none"
              stroke={part.color}
              strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray={part.isExcluded ? "2 7" : undefined}
              vectorEffect="non-scaling-stroke"
            />
          )
        )}
      </g>
      {/* keyed by kind: the hover layer caches the parts of that kind */}
      {kind && (
        <HostPartHoverLayer
          key={kind}
          hosts={brushHosts}
          kind={kind}
          buildModel={buildLinkHostModel}
          edgeScopeMode={partType === "EDGE" ? edgeScopeMode : null}
        />
      )}
    </>
  );
}
