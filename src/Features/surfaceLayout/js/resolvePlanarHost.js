import { Matrix4, Vector3 } from "three";

import { getHostPartData } from "Features/meshPaint/js/buildHostPartIndexFromObject";
import {
  computeFaceBasis,
  projectPoint,
  unprojectPoint,
} from "Features/meshPaint/utils/meshPaintGeometry";
import pickFaceContainingPoint from "Features/meshPaint/utils/pickFaceContainingPoint";

// Planar host of « Calepinage surface »: the planar facet under the cursor
// of ANY displayed annotation (a flat surface, the top or a side of an
// extrusion, a face of an annotation mesh…), read from its displayed
// triangles like the « Pinceau » does (getHostPartData: connected coplanar
// region, as polygons with holes, base-map-local meters).
//
// The plates are laid on a grid of the facet's plane. Its x axis follows the
// LONGEST edge of the facet — unless that edge runs along the natural axes
// of the plane (computeFaceBasis: base map x on a floor, the horizontal on a
// wall), which are then kept as they are.
//
// Returns { kind: "PLANE", key, baseMapId, group, annotationIds, layerId,
//   basis, polygons, rings, localToWorld, toPlane(worldPoint) → [x, y],
//   toWorld([x, y]) → Vector3 } or null.

// The longest edge is "along an axis" within this angle.
const AXIS_ALIGNED_COS = Math.cos((1 * Math.PI) / 180);

function getAnnotationRoot(object) {
  let o = object;
  while (o) {
    if (o.userData?.nodeType === "ANNOTATION") return o;
    o = o.parent;
  }
  return null;
}

export default function resolvePlanarHost(sceneManager, intersect) {
  const { annotationsManager, imagesManager } = sceneManager;
  const root = getAnnotationRoot(intersect?.object);
  if (!root) return null;
  const annotationId = root.userData.nodeId;
  const source = annotationsManager?.getAnnotationSource?.(annotationId);
  const baseMapId = root.userData.baseMapId ?? source?.baseMapId ?? null;
  const group = baseMapId ? imagesManager?.getGroup?.(baseMapId) : null;
  const baseMap = baseMapId ? imagesManager?.baseMapsMap?.[baseMapId] : null;
  if (!group || !baseMap) return null;

  const data = getHostPartData({ root, group, source, baseMap });
  const islands = data?.getIndex()?.islands;
  if (!islands?.length) return null;

  group.updateWorldMatrix(true, false);
  const localToWorld = new Matrix4().copy(group.matrixWorld);
  const worldToLocal = new Matrix4().copy(localToWorld).invert();
  const local = new Vector3().copy(intersect.point).applyMatrix4(worldToLocal);

  const faces = [];
  islands.forEach((island, islandIndex) => {
    for (const polygon of island.polygons) {
      faces.push({
        contour: polygon.contour,
        holes: polygon.holes || [],
        normal: island.normal,
        islandIndex,
      });
    }
  });
  const faceIndex = pickFaceContainingPoint(faces, {
    x: local.x,
    y: local.y,
    z: local.z,
  });
  if (faceIndex < 0) return null;
  const { islandIndex } = faces[faceIndex];
  const island = islands[islandIndex];

  // Natural basis of the plane, turned onto the longest edge when skewed.
  const natural = computeFaceBasis(island.normal, island.centroid);
  let longest = null;
  for (const polygon of island.polygons) {
    const ring = polygon.contour;
    for (let i = 0; i < ring.length; i++) {
      const a = projectPoint(ring[i], natural);
      const b = projectPoint(ring[(i + 1) % ring.length], natural);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!longest || length > longest.length + 1e-6) {
        longest = { length, dx: b[0] - a[0], dy: b[1] - a[1] };
      }
    }
  }
  let basis = natural;
  if (longest && longest.length > 1e-6) {
    let cos = longest.dx / longest.length;
    let sin = longest.dy / longest.length;
    const isAligned =
      Math.abs(cos) > AXIS_ALIGNED_COS || Math.abs(sin) > AXIS_ALIGNED_COS;
    if (!isAligned) {
      // Same edge, the direction nearest to the natural x axis.
      if (cos < 0) {
        cos = -cos;
        sin = -sin;
      }
      const { u, v } = natural;
      basis = {
        origin: natural.origin,
        n: natural.n,
        u: {
          x: u.x * cos + v.x * sin,
          y: u.y * cos + v.y * sin,
          z: u.z * cos + v.z * sin,
        },
        v: {
          x: -u.x * sin + v.x * cos,
          y: -u.y * sin + v.y * cos,
          z: -u.z * sin + v.z * cos,
        },
      };
    }
  }

  const polygons = island.polygons.map((polygon) =>
    [polygon.contour, ...(polygon.holes || [])].map((ring) =>
      ring.map((point) => projectPoint(point, basis))
    )
  );

  const v = new Vector3();
  return {
    kind: "PLANE",
    key: [root.uuid, data.hash, islandIndex].join("|"),
    baseMapId,
    group,
    annotationIds: [annotationId],
    layerId: source?.layerId ?? null,
    basis,
    polygons,
    // Every ring of the facet (contours and holes): snap targets.
    rings: polygons.flat(),
    localToWorld,
    // Plane point [x, y] → base-map-local {x, y, z}.
    toLocal: (point) => unprojectPoint(point, basis),
    toWorld: (point) => {
      const p = unprojectPoint(point, basis);
      return v.set(p.x, p.y, p.z).applyMatrix4(localToWorld).clone();
    },
    // World point → plane [x, y] and its distance to the plane.
    toPlane: (worldPoint) => {
      v.set(worldPoint.x, worldPoint.y, worldPoint.z).applyMatrix4(
        worldToLocal
      );
      const d = {
        x: v.x - basis.origin.x,
        y: v.y - basis.origin.y,
        z: v.z - basis.origin.z,
      };
      return {
        point: projectPoint(v, basis),
        offset: Math.abs(d.x * basis.n.x + d.y * basis.n.y + d.z * basis.n.z),
      };
    },
  };
}
