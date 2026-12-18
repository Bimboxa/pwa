import { Box3, Matrix4, Raycaster, Vector2, Vector3 } from "three";

import {
  filterIntersectionsByClipping,
  getActiveClippingPlane,
} from "Features/threedEditor/js/utilsAnnotationsManager/clippingPick";
import { getFaceRegion } from "Features/threedEditor/js/utilsAnnotationsManager/faceHoverHighlight";
import {
  filterIntersectionsByVisibility,
  isObjectChainVisible,
} from "Features/threedEditor/js/utilsAnnotationsManager/visibilityPick";
import buildMeshDataFromRegion, {
  buildWorldSoup,
} from "Features/threedMesh/utils/buildMeshDataFromRegion";
import {
  BRUSH_EDGE_PICK_PX,
  BRUSH_FACE_ANGLE_DEG,
  BRUSH_MAX_HOST_TRIANGLES,
  INSIDE_PROBE_M,
  MESH_PAINT_PART_TYPES,
} from "Features/meshPaint/constants/meshPaintConstants";
import {
  countSolidTriangles,
  getHostHalfView,
  getHostPartData,
  getHostSolidMeshes,
} from "Features/meshPaint/js/buildHostPartIndexFromObject";
import { probeNormalSide } from "Features/meshPaint/utils/buildHostPartIndex";
import {
  getClipKey,
  isSegmentDisplayed,
} from "Features/meshPaint/utils/clipPaintGeometry";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import getPaintHostRefusal, {
  PAINT_REFUSAL,
} from "Features/meshPaint/utils/getPaintHostRefusal";
import { localGeometryToPaint } from "Features/meshPaint/utils/meshPaintFrame";
import {
  flipFace,
  orientFaceLoops,
} from "Features/meshPaint/utils/meshPaintGeometry";
import {
  getOccluder,
  getSegmentScreenHit,
  makeAccept,
  pickPaintEdge,
  pickPaintFace,
  PAINT_FACE_WIN_M,
} from "Features/meshPaint/services/pickDisplayedMeshPaint";
import orientFaceTowardRay from "Features/meshPaint/utils/orientFaceTowardRay";
import pickFaceContainingPoint, {
  locatePointOnPlanarFace,
} from "Features/meshPaint/utils/pickFaceContainingPoint";
import { matchPaintPartToIndex } from "Features/meshPaint/utils/planPaintResync";

// Target picking of the « Pinceau » (MESH_BRUSH) in the 3D editor.
//
// pick(event, {partType, armedTemplateId, smoothAngleDeg, minFoldDeg}) →
//   { kind: "PAINT", paintId, partType, hostId, baseMapId, localGeometry,
//     previewKey }                       an existing paint (toggle / replace)
//   { kind: "HOST", partType, hostId, baseMapId, metrics, localGeometry,
//     candidate, previewKey }            a part of a host to paint
//   FACE targets (PAINT and HOST) carry `viewDir`: the click ray direction
//   in the base map frame (« Peindre toutes les faces de l'annotation »
//   turns the open sheets the clicked face is not part of toward the viewer).
//   PAINT and HOST targets carry `clip` when the host is shown as a
//   display-only half revolution: the part covers the full turn, only its
//   displayed side is drawn and picked (clipPaintGeometry).
//   { kind: "REFUSED", reason, hostId?, previewKey }   (PAINT_REFUSAL key)
//   null                                 nothing under the cursor
//
// - Raycast recipe of the 3D tools (pickScene): explicit mesh targets (fat
//   lines, overlays, base map images, grid / scan decorations left out),
//   clipping- then visibility-filtered. The first annotation root or maille
//   hit decides; mailles are occluders (refused under the cursor).
// - Existing paints win (a paint is removable even when its host is hidden):
//   picked by services/pickDisplayedMeshPaint (FACE paints raycast
//   explicitly — FrontSide skins: hit only from the painted side —, EDGE
//   paints by screen distance).
// - FACE: plane-mode region of the hit triangle (getFaceRegion at
//   BRUSH_FACE_ANGLE_DEG) → planar islands (buildMeshDataFromRegion; a
//   region that is not planar enough falls back on the facets of the host
//   part index) → the island under the hit point → the side facing the
//   ray. On a closed host the inner side is refused (ray parity on the host's
//   solid triangles, 5 mm off the hit point). With smoothAngleDeg (the
//   « Sélection de face » angle), the facet grows into the smooth surface
//   around it (index.getSurfaces): a curved wall, a lathe, is ONE target —
//   with stopAtSplits (face scope « isolated »), up to the edges drawn on
//   its faces.
// - EDGE: feature edges of the hosts near the cursor (the chains of the host
//   part index — T-junction repaired, merged into maximal straight edges,
//   with the facets they border — chained into planar curves while they turn
//   by less than smoothAngleDeg: index.getCurves), nearest on screen within
//   BRUSH_EDGE_PICK_PX, hidden ones (behind the surface under the cursor,
//   clipped) skipped; on a tie the host under the cursor wins.
//
// Geometry is converted to the base-map-LOCAL frame (group.worldToLocal) and
// to the stored form with the frame metrics of the base map
// (getMeshPaintMetrics: a base map without scale cannot be painted).

// An edge paint wins over a host edge closer by at most this much.
const PAINT_EDGE_WIN_PX = 1.5;
// Screen-distance bonus of the host under the cursor (edge ties).
const HOST_HIT_TIE_PX = 1;
// Region polygons cache size (plane-mode regions of carved slabs are costly).
const REGION_CACHE_MAX = 64;
// Curved targets cache size (a stable target object per hovered surface:
// its stored form and its matches are computed once).
const SURFACE_CACHE_MAX = 8;
// A facet of the host part index holds the hit point within this plane
// distance (m).
const INDEX_FACET_TOL_M = 2e-3;

const FACE = MESH_PAINT_PART_TYPES.FACE;
const EDGE = MESH_PAINT_PART_TYPES.EDGE;

const refused = (reason, hostId = null) => ({
  kind: "REFUSED",
  reason,
  hostId,
  previewKey: `R:${reason}`,
});

const roundKey = (value) => Math.round(value * 1e6) / 1e6;

// base-map-local ↔ world helpers of a base map group.
function getFrame(group) {
  group.updateWorldMatrix(true, false);
  const inverse = new Matrix4().copy(group.matrixWorld).invert();
  const v = new Vector3();
  return {
    group,
    inverse,
    toLocal: (p) => {
      v.set(p.x, p.y, p.z).applyMatrix4(inverse);
      return { x: v.x, y: v.y, z: v.z };
    },
    dirToLocal: (d) => {
      v.set(d.x, d.y, d.z).transformDirection(inverse);
      return { x: v.x, y: v.y, z: v.z };
    },
    toWorld: (p) => new Vector3(p.x, p.y, p.z).applyMatrix4(group.matrixWorld),
  };
}

// Re-exported for the callers that imported it from here.
export { getSegmentScreenHit };

// Screen rectangle of an object's world box contains the cursor (± margin).
// A box entirely behind the near plane is never near; one crossing it is
// (conservative).
function isBoxNearCursor(box, camera, rect, cursor, marginPx) {
  if (box.isEmpty()) return false;
  const corner = new Vector3();
  const near = camera.near || 0.01;
  const corners = [];
  let behind = 0;
  for (let i = 0; i < 8; i++) {
    corner.set(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z
    );
    const view = corner.clone().applyMatrix4(camera.matrixWorldInverse);
    if (camera.isPerspectiveCamera && view.z > -near) behind += 1;
    corners.push(corner.clone());
  }
  if (behind === 8) return false;
  if (behind > 0) return true;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of corners) {
    corner.copy(point).project(camera);
    const x = ((corner.x + 1) / 2) * rect.width;
    const y = ((1 - corner.y) / 2) * rect.height;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return (
    cursor.x >= minX - marginPx &&
    cursor.x <= maxX + marginPx &&
    cursor.y >= minY - marginPx &&
    cursor.y <= maxY + marginPx
  );
}

export function createMeshBrushPicker(sceneManager) {
  const raycaster = new Raycaster();
  const mouse = new Vector2();
  // `${geometry.uuid}:${regionId}:${mesh→group matrix}` → local faces |
  // {shell: true}
  const regionCache = new Map();
  // previewKey → curved FACE target
  const surfaceCache = new Map();
  // host part index → its facets as region faces
  const indexFacesCache = new WeakMap();
  const box = new Box3();

  function getManagers() {
    return {
      annotationsManager: sceneManager?.annotationsManager ?? null,
      imagesManager: sceneManager?.imagesManager ?? null,
    };
  }

  // First annotation root, maille or GLB scene face along the cursor ray.
  function getSceneHit(clippingPlane) {
    const targets = [];
    sceneManager.scene.traverse((object) => {
      if (!object.isMesh || object.isLine2 || object.isLineSegments2) return;
      const userData = object.userData;
      // GLB scene of a scan base map: a decor, but its faces are paintable.
      if (userData?.isScene3dGlb) {
        targets.push(object);
        return;
      }
      if (
        userData?.isHoverOverlay ||
        userData?.isPaintOverlay ||
        userData?.isBasemap ||
        userData?.isGridPlaceholder ||
        userData?.isDecor
      ) {
        return;
      }
      targets.push(object);
    });
    const intersects = filterIntersectionsByVisibility(
      filterIntersectionsByClipping(
        raycaster.intersectObjects(targets, false),
        clippingPlane
      )
    );
    for (const intersect of intersects) {
      let object = intersect.object;
      if (object.userData?.isScene3dGlb) return { kind: "SCENE", intersect };
      while (object) {
        if (object.userData?.isMesh3d && object.userData?.mesh3dId) {
          return { kind: "MAILLE", intersect };
        }
        if (object.userData?.nodeType === "ANNOTATION") {
          return { kind: "HOST", intersect, root: object };
        }
        object = object.parent;
      }
    }
    return null;
  }

  // Click ray direction in the frame of a base map (null without its group).
  function getViewDir(baseMapId) {
    const group = getManagers().imagesManager?.getGroup?.(baseMapId);
    return group ? getFrame(group).dirToLocal(raycaster.ray.direction) : null;
  }

  function paintTarget(object) {
    const userData = object.userData;
    return {
      kind: "PAINT",
      paintId: userData.meshPaintId,
      partType: userData.partType,
      hostId: userData.hostAnnotationId,
      baseMapId: userData.baseMapId,
      localGeometry: userData.localGeometry,
      viewDir: getViewDir(userData.baseMapId),
      clip: userData.clip ?? null,
      previewKey: `P:${userData.meshPaintId}:${getClipKey(userData.clip)}`,
    };
  }

  // Host context shared by the face and edge picks (null: not a host in its
  // base map frame).
  function getHostContext(root) {
    const { annotationsManager, imagesManager } = getManagers();
    const hostId = root?.userData?.nodeId;
    if (!hostId || !imagesManager) return null;
    const source = annotationsManager?.getAnnotationSource?.(hostId) ?? null;
    const baseMapId = root.userData.baseMapId ?? source?.baseMapId ?? null;
    const group = baseMapId ? imagesManager.getGroup?.(baseMapId) : null;
    const baseMap = baseMapId ? imagesManager.baseMapsMap?.[baseMapId] : null;
    return {
      hostId,
      root,
      source,
      baseMapId,
      group,
      baseMap,
      isUnderBaseMapGroup: Boolean(group) && root.parent === group,
    };
  }

  function getRegionLocalFaces(mesh, region, frame) {
    mesh.updateWorldMatrix(true, false);
    const relative = new Matrix4().multiplyMatrices(
      frame.inverse,
      mesh.matrixWorld
    );
    const key = `${mesh.geometry.uuid}:${region.regionId}:${relative.elements
      .map(roundKey)
      .join(",")}`;
    if (regionCache.has(key)) return regionCache.get(key);
    const data = buildMeshDataFromRegion(mesh, region.tris);
    let faces = null;
    if (data?.shell) {
      faces = { shell: true };
    } else if (data?.faces?.length) {
      faces = data.faces.map((face) => ({
        contour: face.contour.map(frame.toLocal),
        holes: (face.holes || []).map((hole) => hole.map(frame.toLocal)),
        normal: frame.dirToLocal(face.normal),
      }));
    }
    if (regionCache.size >= REGION_CACHE_MAX) {
      regionCache.delete(regionCache.keys().next().value);
    }
    regionCache.set(key, faces);
    return faces;
  }

  // Facets of the host part index as region faces (same local frame).
  function getIndexFaces(index) {
    let faces = indexFacesCache.get(index);
    if (!faces) {
      faces = index.islands.flatMap((island) =>
        island.polygons.map((polygon) => ({
          contour: polygon.contour,
          holes: polygon.holes,
          normal: island.normal,
        }))
      );
      indexFacesCache.set(index, faces);
    }
    return faces;
  }

  // Host-level refusal: the pure rules (type, template…).
  function getHostRefusal(host, armedTemplateId) {
    return getPaintHostRefusal({
      source: host.source,
      rootUserData: host.root.userData,
      isUnderBaseMapGroup: host.isUnderBaseMapGroup,
      armedTemplateId,
    });
  }

  // Density guard on the displayed object (an imported GLB may be huge): the
  // host part index — every facet, edge and the closed-solid test — is never
  // built on a dense host. Its EDGES are refused (TOO_DENSE); its FACETS are
  // read from the hover region alone and can only become an annotation
  // (target.dense, see commitMeshBrushTargetService).
  function isDenseHost(host) {
    return countSolidTriangles(host.root) > BRUSH_MAX_HOST_TRIANGLES;
  }

  function pickHostFace(
    sceneHit,
    armedTemplateId,
    smoothAngleDeg,
    stopAtSplits
  ) {
    const host = getHostContext(sceneHit.root);
    if (!host) return null;
    const refusal = getHostRefusal(host, armedTemplateId);
    if (refusal) return refused(refusal, host.hostId);

    const { intersect } = sceneHit;
    const mesh = intersect.object;
    if (!getHostSolidMeshes(host.root).includes(mesh)) {
      return refused(PAINT_REFUSAL.NOT_SOLID, host.hostId);
    }
    const metrics = getMeshPaintMetrics(host.baseMap);
    if (!metrics) return refused(PAINT_REFUSAL.NO_SCALE, host.hostId);

    // getFaceRegion stops at the break points (geometry face labels), like
    // the part index.
    const region = getFaceRegion(mesh.geometry, intersect.faceIndex, {
      plane: true,
      angleDeg: BRUSH_FACE_ANGLE_DEG,
    });
    if (!region) return null;
    const frame = getFrame(host.group);
    let faces = getRegionLocalFaces(mesh, region, frame);
    if (!faces) return null;
    // Dense host: no part index — the planar region under the cursor is the
    // facet (a curved one is refused below, both sides are paintable and
    // there is no smooth surface growth).
    const dense = isDenseHost(host);
    const data = dense
      ? null
      : getHostPartData({
          root: host.root,
          group: host.group,
          source: host.source,
          baseMap: host.baseMap,
        });
    const index = data?.getIndex() ?? null;

    const hitLocal = frame.toLocal(intersect.point);
    // Not planar enough for the region builder: the facets of the index.
    const fromIndex = Boolean(faces.shell);
    if (fromIndex) faces = index ? getIndexFaces(index) : [];
    const islandIndex = pickFaceContainingPoint(faces, hitLocal);
    const island = faces[islandIndex];
    if (
      fromIndex &&
      !(
        locatePointOnPlanarFace(island, hitLocal)?.planeDist <=
        INDEX_FACET_TOL_M
      )
    ) {
      return refused(PAINT_REFUSAL.CURVED_SURFACE, host.hostId);
    }
    if (!island) return null;
    const localFace = orientFaceTowardRay(
      {
        polygons: [{ contour: island.contour, holes: island.holes }],
        normal: island.normal,
      },
      frame.dirToLocal(raycaster.ray.direction)
    );
    const n = localFace.normal;
    const side =
      n.x * island.normal.x + n.y * island.normal.y + n.z * island.normal.z >= 0
        ? "+"
        : "-";

    // Inner side of a closed solid (seen through a clipping cut, from
    // inside a hollow): refused. Open sheets keep both sides.
    if (index?.isClosed) {
      // Both sides probed (a thin solid would fool a single 5 mm probe).
      const side = probeNormalSide(hitLocal, n, data.isInside);
      const inner =
        side < 0 ||
        (side === 0 &&
          data.isInside({
            x: hitLocal.x + n.x * INSIDE_PROBE_M,
            y: hitLocal.y + n.y * INSIDE_PROBE_M,
            z: hitLocal.z + n.z * INSIDE_PROBE_M,
          }));
      if (inner) return refused(PAINT_REFUSAL.INNER_FACE, host.hostId);
    }

    const clip = getHostHalfView(host.root, host.group);
    const viewDir = frame.dirToLocal(raycaster.ray.direction);
    const toTarget = (localGeometry, previewKey) => ({
      kind: "HOST",
      partType: FACE,
      hostId: host.hostId,
      baseMapId: host.baseMapId,
      metrics,
      localGeometry,
      viewDir,
      clip,
      ...(dense ? { dense: true } : {}),
      candidate: {
        partType: FACE,
        hostAnnotationId: host.hostId,
        baseMapId: host.baseMapId,
        geometry: localGeometryToPaint(FACE, localGeometry, metrics),
        geomHash: null,
      },
      previewKey,
    });

    // The smooth surface around the facet (a curved wall, a lathe).
    if (index && smoothAngleDeg > BRUSH_FACE_ANGLE_DEG) {
      const grown = matchPaintPartToIndex(FACE, localFace, index, {
        allowFar: false,
        smoothAngleDeg,
        stopAtSplits,
      });
      if (grown?.surfaceKey) {
        // surfaceKey names the growth rule too (stopAtSplits).
        const key = `S:${host.hostId}:${data.hash}:${smoothAngleDeg}:${
          grown.surfaceKey
        }:${getClipKey(clip)}`;
        let target = surfaceCache.get(key);
        if (!target) {
          target = toTarget(grown.geometry, key);
          if (surfaceCache.size >= SURFACE_CACHE_MAX) {
            surfaceCache.delete(surfaceCache.keys().next().value);
          }
          surfaceCache.set(key, target);
        }
        // The cached target outlives the camera move.
        target.viewDir = viewDir;
        return target;
      }
    }

    return toTarget(
      localFace,
      `F:${host.hostId}:${mesh.geometry.uuid}:${region.regionId}:${islandIndex}:${side}`
    );
  }

  // Facet of a GLB scene (scan base map kept as a model,
  // attachScene3dGlbToBaseMapGroup): the "host" is the base map itself — no
  // host annotation, no part index. The facet is the planar region under
  // the cursor, like on a dense host, and can only become an annotation
  // (target.sceneHost + target.dense, see commitMeshBrushTargetService):
  // both sides are paintable. With a « Sélection de face » angle the facet
  // grows into the smooth surface around it (getSceneSurfaceTarget), like
  // on a host annotation; else a curved region is refused.
  function sceneTarget(baseMapId, metrics, localGeometry, viewDir, key) {
    return {
      kind: "HOST",
      partType: FACE,
      hostId: null,
      sceneHost: true,
      dense: true,
      baseMapId,
      metrics,
      localGeometry,
      viewDir,
      clip: null,
      candidate: {
        partType: FACE,
        hostAnnotationId: null,
        baseMapId,
        geometry: localGeometryToPaint(FACE, localGeometry, metrics),
        geomHash: null,
      },
      previewKey: key,
    };
  }

  // Planar facets (local polygons wound about their own normal) of the
  // triangles `tris` of a scene mesh: the boundary loops of the facet, or
  // its triangles when the region builder finds it not planar enough.
  function getSceneFacetPolygons(mesh, tris, frame) {
    const data = buildMeshDataFromRegion(mesh, tris);
    if (data?.faces?.length) {
      return data.faces.flatMap(
        (face) =>
          orientFaceLoops({
            polygons: [
              {
                contour: face.contour.map(frame.toLocal),
                holes: (face.holes || []).map((hole) =>
                  hole.map(frame.toLocal)
                ),
              },
            ],
            normal: frame.dirToLocal(face.normal),
          }).polygons
      );
    }
    const positions =
      buildWorldSoup(mesh.geometry, mesh.matrixWorld, tris)?.positions ?? [];
    const polygons = [];
    for (let i = 0; i + 8 < positions.length; i += 9) {
      const contour = [0, 3, 6].map((k) =>
        frame.toLocal({
          x: positions[i + k],
          y: positions[i + k + 1],
          z: positions[i + k + 2],
        })
      );
      polygons.push({ contour, holes: [] });
    }
    return polygons;
  }

  // The smooth surface of a GLB scene mesh around the hit triangle: every
  // triangle reached without folding by more than `smoothAngleDeg`
  // (getFaceRegion, the same walk as the face hover), as ONE curved face
  // made of its planar facets, turned toward the viewer. null when the
  // surface is the planar facet alone (the planar pick handles it).
  function getSceneSurfaceTarget({
    mesh,
    intersect,
    frame,
    baseMapId,
    metrics,
    viewDir,
    smoothAngleDeg,
  }) {
    const geometry = mesh.geometry;
    const grown = getFaceRegion(geometry, intersect.faceIndex, {
      angleDeg: smoothAngleDeg,
    });
    if (!grown || grown.tris.length < 2) return null;
    mesh.updateWorldMatrix(true, false);
    // Side seen by the viewer: the facets are wound like the triangles.
    const hitNormal = intersect.face?.normal
      ?.clone()
      .transformDirection(mesh.matrixWorld);
    const flip =
      Boolean(hitNormal) && hitNormal.dot(raycaster.ray.direction) > 0;
    const relative = new Matrix4().multiplyMatrices(
      frame.inverse,
      mesh.matrixWorld
    );
    const key = `GS:${baseMapId}:${mesh.uuid}:${smoothAngleDeg}:${
      grown.regionId
    }:${flip ? "-" : "+"}:${relative.elements.map(roundKey).join(",")}`;
    let target = surfaceCache.get(key);
    if (target === undefined) {
      // The planar facets of the surface: the angle regions at the facet
      // angle are subsets of the grown one.
      const seen = new Set();
      const polygons = [];
      let facetCount = 0;
      for (const tri of grown.tris) {
        if (seen.has(tri)) continue;
        const facet = getFaceRegion(geometry, tri, {
          angleDeg: BRUSH_FACE_ANGLE_DEG,
        });
        const tris = (facet?.tris ?? [tri]).filter((t) => !seen.has(t));
        tris.forEach((t) => seen.add(t));
        if (!seen.has(tri)) {
          seen.add(tri);
          tris.push(tri);
        }
        polygons.push(...getSceneFacetPolygons(mesh, tris, frame));
        facetCount += 1;
      }
      target = null;
      if (facetCount > 1 && polygons.length > 1) {
        let face = orientFaceLoops({
          polygons,
          curved: true,
          angleDeg: smoothAngleDeg,
        });
        if (flip) face = flipFace(face);
        if (face.polygons.length > 1) {
          target = sceneTarget(baseMapId, metrics, face, viewDir, key);
        }
      }
      if (surfaceCache.size >= SURFACE_CACHE_MAX) {
        surfaceCache.delete(surfaceCache.keys().next().value);
      }
      surfaceCache.set(key, target);
    }
    // The cached target outlives the camera move.
    if (target) target.viewDir = viewDir;
    return target;
  }

  function pickSceneFace(sceneHit, smoothAngleDeg = 0) {
    const { intersect } = sceneHit;
    const mesh = intersect.object;
    const baseMapId = mesh.userData.baseMapId ?? null;
    const { imagesManager } = getManagers();
    const group = baseMapId ? imagesManager?.getGroup?.(baseMapId) : null;
    const baseMap = baseMapId ? imagesManager?.baseMapsMap?.[baseMapId] : null;
    if (!group || !baseMap) return null;
    const metrics = getMeshPaintMetrics(baseMap);
    if (!metrics) return refused(PAINT_REFUSAL.NO_SCALE);

    const region = getFaceRegion(mesh.geometry, intersect.faceIndex, {
      plane: true,
      angleDeg: BRUSH_FACE_ANGLE_DEG,
    });
    if (!region) return null;
    const frame = getFrame(group);
    const viewDir = frame.dirToLocal(raycaster.ray.direction);
    if (smoothAngleDeg > BRUSH_FACE_ANGLE_DEG) {
      const surface = getSceneSurfaceTarget({
        mesh,
        intersect,
        frame,
        baseMapId,
        metrics,
        viewDir,
        smoothAngleDeg,
      });
      if (surface) return surface;
    }
    const faces = getRegionLocalFaces(mesh, region, frame);
    if (!faces) return null;
    if (faces.shell) return refused(PAINT_REFUSAL.CURVED_SURFACE);
    const islandIndex = pickFaceContainingPoint(
      faces,
      frame.toLocal(intersect.point)
    );
    const island = faces[islandIndex];
    if (!island) return null;

    const localGeometry = orientFaceTowardRay(
      {
        polygons: [{ contour: island.contour, holes: island.holes }],
        normal: island.normal,
      },
      viewDir
    );
    const n = localGeometry.normal;
    const side =
      n.x * island.normal.x + n.y * island.normal.y + n.z * island.normal.z >= 0
        ? "+"
        : "-";
    return sceneTarget(
      baseMapId,
      metrics,
      localGeometry,
      viewDir,
      `G:${baseMapId}:${mesh.uuid}:${region.regionId}:${islandIndex}:${side}`
    );
  }

  function pickHostEdge({
    sceneHit,
    armedTemplateId,
    smoothAngleDeg,
    minFoldDeg = 0,
    camera,
    rect,
    cursor,
    accept,
  }) {
    const { annotationsManager } = getManagers();
    const roots = annotationsManager?.annotationsObjectsMap ?? {};
    const hostHitRoot = sceneHit?.kind === "HOST" ? sceneHit.root : null;
    let best = null;
    let hostHitRefusal = null;

    for (const root of Object.values(roots)) {
      if (!root?.parent || !isObjectChainVisible(root)) continue;
      const host = getHostContext(root);
      if (!host?.isUnderBaseMapGroup) continue;
      box.setFromObject(root);
      if (!isBoxNearCursor(box, camera, rect, cursor, BRUSH_EDGE_PICK_PX)) {
        continue;
      }
      const refusal =
        getHostRefusal(host, armedTemplateId) ??
        (isDenseHost(host) ? PAINT_REFUSAL.TOO_DENSE : null);
      if (refusal) {
        if (root === hostHitRoot) hostHitRefusal = refusal;
        continue;
      }
      const data = getHostPartData({
        root,
        group: host.group,
        source: host.source,
        baseMap: host.baseMap,
      });
      const curves =
        data?.getIndex().getCurves(smoothAngleDeg, { minFoldDeg }).curves ?? [];
      if (!curves.length) continue;
      const frame = getFrame(host.group);
      const isHostHit = root === hostHitRoot;
      const clip = getHostHalfView(root, host.group);
      curves.forEach((curve, curveIndex) => {
        // Every displayed segment (a straight edge has one).
        let from = frame.toWorld(curve.points[0]);
        for (let i = 1; i < curve.points.length; i++) {
          const to = frame.toWorld(curve.points[i]);
          const displayed = isSegmentDisplayed(
            curve.points[i - 1],
            curve.points[i],
            clip
          );
          const hit = displayed
            ? getSegmentScreenHit(from, to, camera, rect, cursor)
            : null;
          from = to;
          if (!hit || hit.distancePx > BRUSH_EDGE_PICK_PX) continue;
          if (!accept(hit.point)) continue;
          const score = hit.distancePx - (isHostHit ? HOST_HIT_TIE_PX : 0);
          if (!best || score < best.score) {
            best = {
              score,
              distancePx: hit.distancePx,
              host,
              data,
              curve,
              curveIndex,
              smoothAngleDeg,
              minFoldDeg,
              clip,
            };
          }
        }
      });
    }
    return { best, hostHitRefusal };
  }

  // hitNormal: local normal of the face of THIS host under the cursor (null
  // over the void or over another object) — the face whose loop the edge
  // scope « continuous » paints.
  function edgeTarget(best, hitNormal = null) {
    const { host, data, curve, curveIndex, smoothAngleDeg, minFoldDeg, clip } =
      best;
    const metrics = getMeshPaintMetrics(host.baseMap);
    if (!metrics) return refused(PAINT_REFUSAL.NO_SCALE, host.hostId);
    const localGeometry = { points: [...curve.points] };
    if (curve.sides?.length) localGeometry.sides = curve.sides;
    // A curve remembers the angle it was chained with (the re-sync chains
    // the host's edges again with the same one).
    const isCurve = curve.points.length > 2;
    if (isCurve) localGeometry.angleDeg = smoothAngleDeg;
    return {
      kind: "HOST",
      partType: EDGE,
      hostId: host.hostId,
      baseMapId: host.baseMapId,
      metrics,
      localGeometry,
      hitNormal,
      clip,
      candidate: {
        partType: EDGE,
        hostAnnotationId: host.hostId,
        baseMapId: host.baseMapId,
        geometry: localGeometryToPaint(EDGE, localGeometry, metrics),
        geomHash: null,
      },
      previewKey: `E:${host.hostId}:${data.hash}:${
        isCurve ? smoothAngleDeg : 0
      }:${minFoldDeg || 0}:${curveIndex}:${getClipKey(clip)}`,
    };
  }

  /**
   * @param {{clientX: number, clientY: number}} event
   * @param {{partType: "FACE"|"EDGE", armedTemplateId: string|null,
   *   smoothAngleDeg?: number, minFoldDeg?: number,
   *   stopAtSplits?: boolean}} options -
   *   smoothAngleDeg: neighbors folding (facets) / turning (edges) by less
   *   are one surface / one curve; 0 = planar facets and straight edges
   *   only. minFoldDeg (edges): host edges folding by that angle or less —
   *   the facet seams of a curved surface — are not picked (0: all).
   *   stopAtSplits (facets): the smooth surface never grows across an edge
   *   drawn on a face (two coplanar facets): it stops at the added edges
   *   only, the facet seams are still crossed.
   */
  function pick(
    event,
    {
      partType,
      armedTemplateId = null,
      smoothAngleDeg = 0,
      minFoldDeg = 0,
      stopAtSplits = false,
    } = {}
  ) {
    const smoothAngle = Math.max(0, Number(smoothAngleDeg) || 0);
    const camera = sceneManager?.camera;
    const dom = sceneManager?.renderer?.domElement;
    if (!camera || !dom || !sceneManager.scene || !event) return null;
    const rect = dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    mouse.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(mouse, camera);
    const clippingPlane = getActiveClippingPlane(sceneManager);
    const sceneHit = getSceneHit(clippingPlane);

    if (partType === FACE) {
      const paintHit = pickPaintFace(raycaster, clippingPlane);
      if (
        paintHit &&
        paintHit.distance <=
          (sceneHit?.intersect.distance ?? Infinity) + PAINT_FACE_WIN_M
      ) {
        return paintTarget(paintHit.object);
      }
      if (!sceneHit) return null;
      if (sceneHit.kind === "MAILLE") return refused(PAINT_REFUSAL.OCCLUDED);
      if (sceneHit.kind === "SCENE") {
        return pickSceneFace(sceneHit, smoothAngle);
      }
      return pickHostFace(
        sceneHit,
        armedTemplateId,
        smoothAngle,
        Boolean(stopAtSplits)
      );
    }

    if (partType !== EDGE) return null;
    const cursor = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    const occluder = getOccluder(sceneHit?.intersect, raycaster.ray.direction);
    const accept = makeAccept(clippingPlane, occluder);
    const screen = { camera, rect, cursor, accept };
    const paintEdge = pickPaintEdge(screen);
    const { best, hostHitRefusal } = pickHostEdge({
      ...screen,
      sceneHit,
      armedTemplateId,
      smoothAngleDeg: smoothAngle,
      minFoldDeg: Math.max(0, Number(minFoldDeg) || 0),
    });
    if (
      paintEdge &&
      (!best || paintEdge.distancePx <= best.distancePx + PAINT_EDGE_WIN_PX)
    ) {
      return paintTarget(paintEdge.object);
    }
    if (best) {
      const isOnHost =
        sceneHit?.kind === "HOST" && sceneHit.root === best.host.root;
      return edgeTarget(
        best,
        occluder && isOnHost
          ? getFrame(best.host.group).dirToLocal(occluder.normal)
          : null
      );
    }
    if (hostHitRefusal) return refused(hostHitRefusal);
    // A GLB scene has no edge index: its facets only.
    if (sceneHit?.kind === "SCENE") {
      return refused(PAINT_REFUSAL.SCENE_FACES_ONLY);
    }
    return null;
  }

  // Lines that are no feature edge of their host, near the cursor, from the
  // local polylines `getLinePaths(host, {hasSolid})` gives: a thin line (a
  // host without solid: a POLYLINE without height), or lines lying IN a
  // face of a solid host (the inner lines of a surface).
  function pickHostLine({ camera, rect, cursor, accept }, getLinePaths) {
    const { annotationsManager } = getManagers();
    const roots = annotationsManager?.annotationsObjectsMap ?? {};
    let best = null;
    for (const root of Object.values(roots)) {
      if (!root?.parent || !isObjectChainVisible(root)) continue;
      const host = getHostContext(root);
      if (!host?.isUnderBaseMapGroup || getHostRefusal(host, null)) continue;
      const hasSolid = getHostSolidMeshes(root).length > 0;
      box.setFromObject(root);
      if (!isBoxNearCursor(box, camera, rect, cursor, BRUSH_EDGE_PICK_PX)) {
        continue;
      }
      const frame = getFrame(host.group);
      for (const path of getLinePaths(host, { hasSolid }) ?? []) {
        for (let i = 1; i < path.points.length; i++) {
          const hit = getSegmentScreenHit(
            frame.toWorld(path.points[i - 1]),
            frame.toWorld(path.points[i]),
            camera,
            rect,
            cursor
          );
          if (!hit || hit.distancePx > BRUSH_EDGE_PICK_PX) continue;
          if (!accept(hit.point)) continue;
          if (!best || hit.distancePx < best.distancePx) {
            best = { distancePx: hit.distancePx, host, path };
          }
        }
      }
    }
    return best;
  }

  /**
   * Edge under the cursor for the tools that work on the lines of the
   * annotations themselves (« Offset »): no paint, no template.
   *
   * @param {{clientX: number, clientY: number}} event
   * @param {object} [options]
   * @param {(host: object, info: {hasSolid: boolean}) =>
   *   Array<{points: Array<{x, y, z}>}>|null} [options.getLinePaths] -
   *   base-map-local polylines of a host that are no feature edge of it (a
   *   line without height — no solid —, the inner lines of a surface): they
   *   are picked by screen distance too
   * @returns {null
   *   | {kind: "EDGE", host: object, index: object, points: Array<{x, y, z}>,
   *       hitNormal: {x, y, z}|null, distancePx: number}
   *   | {kind: "LINE", host: object, path: object, distancePx: number}}
   *   host: {hostId, root, source, baseMapId, group, baseMap}; EDGE: a
   *   straight feature edge of the host part index (`index`), base-map-local
   *   points; hitNormal: local normal of the face under the cursor (the face
   *   the user is looking at), null over the void.
   */
  function pickEdge(event, { getLinePaths = null } = {}) {
    const camera = sceneManager?.camera;
    const dom = sceneManager?.renderer?.domElement;
    if (!camera || !dom || !sceneManager.scene || !event) return null;
    const rect = dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    mouse.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(mouse, camera);
    const clippingPlane = getActiveClippingPlane(sceneManager);
    const sceneHit = getSceneHit(clippingPlane);
    const cursor = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    const occluder = getOccluder(sceneHit?.intersect, raycaster.ray.direction);
    const screen = {
      camera,
      rect,
      cursor,
      accept: makeAccept(clippingPlane, occluder),
    };
    const { best } = pickHostEdge({
      ...screen,
      sceneHit,
      armedTemplateId: null,
      smoothAngleDeg: 0,
    });
    const line = getLinePaths ? pickHostLine(screen, getLinePaths) : null;
    if (line && (!best || line.distancePx <= best.distancePx)) {
      return { kind: "LINE", ...line };
    }
    if (!best) return null;
    return {
      kind: "EDGE",
      host: best.host,
      index: best.data.getIndex(),
      points: best.curve.points,
      hitNormal: occluder
        ? getFrame(best.host.group).dirToLocal(occluder.normal)
        : null,
      distancePx: best.distancePx,
    };
  }

  return { pick, pickEdge };
}
