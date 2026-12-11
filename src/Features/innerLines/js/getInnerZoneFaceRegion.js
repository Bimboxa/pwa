import { Vector3 } from "three";

import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";

import findInnerZoneAtPoint, {
  isPointInInnerZone,
} from "../utils/findInnerZoneAtPoint";

// Inner zones (annotation.innerLineZones, see computeInnerLineZones) in the
// 3D editor: a surface cut by its inner lines is ONE flat face for the
// triangle walk (getFaceRegion), while each zone is a face of its own for
// the user — the ring around a loop, the loop. These helpers find the zone
// under a hit and narrow a face region to it; shared by the hover of the 3D
// editor (stipple + « Face » measures of the tooltip) and by « Extruder ».

// |cos| between the hit face and the base map plane above which the face is
// a top / bottom face of the surface (a riser or a side has no zone).
const ZONE_FACE_MIN_ALIGNMENT = 0.5;

const _point = new Vector3();
const _corner = new Vector3();
const _normal = new Vector3();
const _axis = new Vector3();

// Pixel frame of a base map ← a world point (inverse of pixelToWorld).
function worldToPixel(point, group, metrics) {
  const local = group.worldToLocal(_point.copy(point));
  return {
    x: local.x / metrics.meterByPx + metrics.imageWidth / 2,
    y: -local.y / metrics.meterByPx + metrics.imageHeight / 2,
  };
}

// Annotation root (userData.nodeId) of a hit object.
function getAnnotationRoot(object) {
  let current = object;
  while (current) {
    if (current.userData?.nodeId) return current;
    current = current.parent;
  }
  return null;
}

/**
 * Inner zone under a raycast hit on the displayed object of a surface.
 *
 * @param {object} params
 * @param {object} params.intersect - three intersection (object, point, face)
 * @param {object} params.sceneManager
 * @returns {{zone: object, source: object, metrics: object, group: object,
 *   nodeId: string} | null} null: not a surface with at least two zones, or
 *   a hit on one of its risers / sides
 */
export function getInnerZoneHit({ intersect, sceneManager }) {
  const root = getAnnotationRoot(intersect?.object);
  const nodeId = root?.userData?.nodeId;
  const source =
    sceneManager?.annotationsManager?.getAnnotationSource?.(nodeId);
  if (
    source?.type !== "POLYGON" ||
    source.isMesh3d ||
    !(source.innerLineZones?.length >= 2)
  ) {
    return null;
  }
  const imagesManager = sceneManager.imagesManager;
  const metrics = getBaseMapForRender(
    imagesManager?.baseMapsMap?.[source.baseMapId]
  );
  const group = imagesManager?.getGroup?.(source.baseMapId);
  if (!metrics || !group) return null;
  group.updateWorldMatrix(true, false);
  if (intersect.face?.normal) {
    intersect.object.updateWorldMatrix(true, false);
    _normal
      .copy(intersect.face.normal)
      .transformDirection(intersect.object.matrixWorld);
    _axis.set(0, 0, 1).transformDirection(group.matrixWorld);
    if (Math.abs(_normal.dot(_axis)) < ZONE_FACE_MIN_ALIGNMENT) return null;
  }
  const zone = findInnerZoneAtPoint(
    source.innerLineZones,
    worldToPixel(intersect.point, group, metrics)
  );
  return zone ? { zone, source, metrics, group, nodeId } : null;
}

/**
 * A face region (getFaceRegion) narrowed to an inner zone: the triangles
 * whose centre lies in the zone.
 *
 * @param {object} mesh - the hit mesh (owner of the region's triangles)
 * @param {{regionId: *, tris: number[]}} region
 * @param {object|null} zoneHit - getInnerZoneHit result
 * @returns {{regionId: string, tris: number[]}} the region itself without
 *   zone
 */
export default function getInnerZoneFaceRegion(mesh, region, zoneHit) {
  if (!region || !zoneHit) return region;
  const { zone, group, metrics } = zoneHit;
  const position = mesh.geometry.getAttribute("position");
  const index = mesh.geometry.getIndex();
  mesh.updateWorldMatrix(true, false);
  const centre = new Vector3();
  const tris = region.tris.filter((t) => {
    centre.set(0, 0, 0);
    for (let c = 0; c < 3; c++) {
      const vi = index ? index.getX(3 * t + c) : 3 * t + c;
      centre.add(_corner.fromBufferAttribute(position, vi));
    }
    centre.multiplyScalar(1 / 3).applyMatrix4(mesh.matrixWorld);
    return isPointInInnerZone(worldToPixel(centre, group, metrics), zone);
  });
  return { regionId: `${region.regionId}:zone:${zone.key}`, tris };
}
