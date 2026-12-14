import { Plane, Quaternion, Raycaster, Vector2, Vector3 } from "three";

import worldToBaseMapNormalized from "Features/baseMaps/js/worldToBaseMapNormalized";
import pickHostBaseMap from "Features/threedDrawing/utils/pickHostBaseMap";

import pixelToWorld from "../js/utilsAnnotationsManager/pixelToWorld";
import {
  getActiveClippingPlane,
  filterIntersectionsByClipping,
} from "../js/utilsAnnotationsManager/clippingPick";
import { filterIntersectionsByVisibility } from "../js/utilsAnnotationsManager/visibilityPick";

// A face is a valid landing plane when its world normal is near-vertical
// (|dot| with world up — abs so DoubleSide winding is irrelevant).
const HORIZONTAL_DOT_MIN = 0.7;

// Landing spot of an OBJECT_3D under a screen position of the 3D editor.
// Shared by the mouse-follow placement (object3DPlacementController) and the
// model file drop (useObject3DFileDropHandlers).
//
// Returns resolve({ clientX, clientY }) → { host, xNorm, yNorm, offset } |
// null: host base map, position normalized to its image, height (meters)
// above its plane.
export default function createObject3DPlacementTargetResolver({
  sceneManager,
  dom,
}) {
  const imagesManager = sceneManager.imagesManager;

  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const up = new Vector3(0, 1, 0);
  const normal = new Vector3();
  const quat = new Quaternion();
  const plane = new Plane();
  const scratch = new Vector3();

  function getLoadedBaseMaps() {
    return Object.values(imagesManager?.baseMapsMap ?? {});
  }

  // World point + host baseMap under the cursor: first mesh hit whose face is
  // near-horizontal (baseMap plane or top face of an annotation); fallback to
  // the nearest horizontal infinite baseMap plane (robust when the textured
  // plane is missing or 0-sized — same approach as ControlsManager's pivot).
  function resolveTarget(e) {
    const rect = dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, sceneManager.camera);

    const baseMaps = getLoadedBaseMaps();
    if (!baseMaps.length) return null;

    // Explicit targets instead of intersectObjects(scene, recursive): fat
    // lines (Line2/LineSegments2 extend Mesh) have a raycast that throws on
    // stale geometry (see useMeshingPointerHandlers).
    const targets = [];
    sceneManager.scene.traverse((obj) => {
      if (obj.isMesh && !obj.isLine2 && !obj.isLineSegments2) {
        targets.push(obj);
      }
    });

    const intersects = filterIntersectionsByVisibility(
      filterIntersectionsByClipping(
        raycaster.intersectObjects(targets, false),
        getActiveClippingPlane(sceneManager)
      )
    );

    for (const intersect of intersects) {
      const face = intersect.face;
      if (!face) continue;
      normal.copy(face.normal).transformDirection(intersect.object.matrixWorld);
      if (Math.abs(normal.dot(up)) < HORIZONTAL_DOT_MIN) continue;

      // Host baseMap: ancestor tag first, geometric fallback otherwise.
      let ancestor = intersect.object;
      while (ancestor && !ancestor.userData?.baseMapId) {
        ancestor = ancestor.parent;
      }
      const host = ancestor?.userData?.baseMapId
        ? baseMaps.find((b) => b.id === ancestor.userData.baseMapId)
        : pickHostBaseMap([intersect.point], baseMaps);
      const result = host && buildTarget(host, intersect.point);
      if (result) return result;
    }

    // Fallback: nearest horizontal infinite baseMap plane along the ray.
    let best = null;
    let bestDistSq = Infinity;
    for (const baseMap of baseMaps) {
      const group = imagesManager.getGroup(baseMap.id);
      if (!group) continue;
      group.getWorldQuaternion(quat);
      normal.set(0, 0, 1).applyQuaternion(quat);
      if (Math.abs(normal.dot(up)) < HORIZONTAL_DOT_MIN) continue;
      group.getWorldPosition(scratch);
      plane.setFromNormalAndCoplanarPoint(normal, scratch);
      const point = raycaster.ray.intersectPlane(plane, scratch);
      if (!point) continue;
      const distSq = raycaster.ray.origin.distanceToSquared(point);
      if (distSq < bestDistSq) {
        const result = buildTarget(baseMap, point);
        if (result) {
          bestDistSq = distSq;
          best = result;
        }
      }
    }
    return best;
  }

  function buildTarget(host, worldPoint) {
    const projected = worldToBaseMapNormalized(worldPoint, host);
    if (!projected) return null;
    return {
      host,
      xNorm: projected.x,
      yNorm: projected.y,
      offset: projected.offset,
    };
  }

  // Landing spot at a given world point (a vertex / edge snap of the
  // placement): `host` = the base map of the plane under the cursor, else
  // the one the point lies on.
  resolveTarget.atWorldPoint = (worldPoint, host) => {
    const baseMaps = getLoadedBaseMaps();
    const finalHost = host ?? pickHostBaseMap([worldPoint], baseMaps);
    return finalHost ? buildTarget(finalHost, worldPoint) : null;
  };

  return resolveTarget;
}

// Position of a resolved target in the local frame of its host base map
// group (Z = plane normal): { group, x, y, z } | null. Same px → base-map-local
// math as the committed annotation renderer.
export function getObject3DPlacementLocalPose(target, imagesManager) {
  const group = imagesManager.getGroup(target.host.id);
  // Tolerant to both BaseMap instances and plain records (same pattern as
  // worldToBaseMapNormalized / AnnotationsManager). Reference frame size.
  const imageSize =
    target.host.getImageSize?.() ?? target.host.image?.imageSize;
  const meterByPx = target.host.getMeterByPx?.() ?? target.host.meterByPx;
  if (!group || !imageSize?.width || !imageSize?.height || !meterByPx) {
    return null;
  }
  const local = pixelToWorld(
    { x: target.xNorm * imageSize.width, y: target.yNorm * imageSize.height },
    {
      imageWidth: imageSize.width,
      imageHeight: imageSize.height,
      meterByPx,
    }
  );
  return { group, x: local.x, y: local.y, z: target.offset };
}
