import { Group, Vector3 } from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

import { expandArcsInPath } from "Features/geometry/utils/arcSampling";
import { OFFSET_ZONE_COLOR } from "Features/offsetZones/utils/offsetZonePredicates";

import attachFatLineRaycast from "./attachFatLineRaycast";
import pixelToWorld from "./pixelToWorld";

// 3D twin of NodeOffsetZoneStatic: the frontiers of an offset zone ("zone
// décalée", Features/offsetZones) — its outer contour and its holes — as thin
// screen-space red lines, pickable (attachFatLineRaycast).
//
// Built in basemap-LOCAL metres at z = 0 and parented to the ZONE group by
// AnnotationsManager, so the outline rides with the shifted image of the
// zone. Display-only (`isOffsetZoneOutline`): never exported.

const LINEWIDTH_PX = 1;
const ARC_SAMPLES = 16;

const isFinitePt = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

function toClosedLocalRing(points, baseMap) {
  const list = (points ?? []).filter(isFinitePt);
  const ring = list.some((p) => p.type === "circle")
    ? expandArcsInPath(list, ARC_SAMPLES, true)
    : list;
  const local = ring.filter(isFinitePt).map((p) => pixelToWorld(p, baseMap));
  if (local.length < 3) return null;
  return [...local, local[0]];
}

export default function buildOffsetZoneObject3D({
  annotation,
  baseMap,
  resolution,
}) {
  const rings = [
    toClosedLocalRing(annotation?.points, baseMap),
    ...(annotation?.cuts ?? []).map((cut) =>
      toClosedLocalRing(cut?.points, baseMap)
    ),
  ].filter(Boolean);
  if (rings.length === 0) return null;

  const group = new Group();
  rings.forEach((ring) => {
    const positions = [];
    ring.forEach((p) => positions.push(p.x, p.y, 0));
    const geometry = new LineGeometry();
    geometry.setPositions(positions);
    const line = new Line2(
      geometry,
      new LineMaterial({
        color: OFFSET_ZONE_COLOR,
        linewidth: LINEWIDTH_PX,
        resolution,
        worldUnits: false, // screen-space px thickness
        transparent: true,
        depthTest: true,
        // Coplanar with the zone image: win the depth test without moving
        // the line off the stored points.
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    line.computeLineDistances();
    attachFatLineRaycast(
      line,
      ring.map((p) => new Vector3(p.x, p.y, 0))
    );
    line.userData.isOffsetZoneOutline = true;
    group.add(line);
  });
  return group;
}
