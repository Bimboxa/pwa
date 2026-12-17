import { Raycaster, Vector2 } from "three";

import db from "App/db/db";

import { normalizedToLocal } from "Features/annotationMesh3d/utils/mesh3dFrame";
import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import { MESH_PAINT_PART_TYPES } from "Features/meshPaint/constants/meshPaintConstants";
import {
  filterIntersectionsByClipping,
  getActiveClippingPlane,
} from "Features/threedEditor/js/utilsAnnotationsManager/clippingPick";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import preferLineHits from "Features/threedEditor/js/utilsAnnotationsManager/preferLineHits";
import { filterIntersectionsByVisibility } from "Features/threedEditor/js/utilsAnnotationsManager/visibilityPick";
import locatePlanPointOnPolyline from "Features/threedFaceCut/utils/locatePlanPointOnPolyline";

import getLineBrushRange from "../utils/getLineBrushRange";

const LOADING = Symbol("loading");

// Target picking of the « Pinceau » armed with a Ligne template in the 3D
// editor, on the LINES of the scene (see ../README.md): the segment of a
// flat POLYLINE (drawn as a fat line) or of a STRIP under the cursor.
//
// A POLYLINE with a height is a wall: its faces and edges stay the business
// of the regular picker (meshPaint/services/meshBrushPick).
//
// pick(event, { armedTemplateId, edgeScopeMode }) →
//   { kind: "LINE_SEGMENT", partType: "EDGE", hostId, baseMapId,
//     pointIdA, pointIdB,        ends of the segment under the cursor
//     localGeometry: { points }, what the click covers (edge scope), in
//                                base-map-local meters — the preview
//     previewKey }
//   null: no line under the cursor (or its points are still loading —
//   `onLoaded` is called when they are there).
//
// The plan geometry of a line is read once from Dexie (the row and its
// db.points) and cached until invalidate().
export default function createLineSegmentPicker3d(sceneManager, { onLoaded }) {
  const raycaster = new Raycaster();
  const mouse = new Vector2();
  const cache = new Map();
  let disposed = false;

  async function load(hostId) {
    cache.set(hostId, LOADING);
    try {
      const row = await db.annotations.get(hostId);
      const metrics = getBaseMapForRender(
        sceneManager.imagesManager?.baseMapsMap?.[row?.baseMapId]
      );
      const refs = row && !row.deletedAt && metrics ? (row.points ?? []) : [];
      const rows = await db.points.bulkGet(refs.map((ref) => ref?.id));
      const line = [];
      refs.forEach((ref, i) => {
        const point = rows[i];
        if (!point || point.deletedAt || !Number.isFinite(point.x)) return;
        line.push({ ref, ...normalizedToLocal([point.x, point.y], metrics) });
      });
      cache.set(hostId, line.length >= 2 ? { row, line } : null);
    } catch (error) {
      console.warn("[segmentBrush] line load failed", error);
      cache.set(hostId, null);
    }
    if (!disposed) onLoaded?.();
  }

  function pick(event, { armedTemplateId, edgeScopeMode }) {
    const dom = sceneManager.renderer?.domElement;
    const rect = dom?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return null;
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, sceneManager.camera);

    const targets = [];
    sceneManager.scene.traverse((object) => {
      if (object.isMesh) targets.push(object);
    });
    const intersects = preferLineHits(
      filterIntersectionsByVisibility(
        filterIntersectionsByClipping(
          raycaster.intersectObjects(targets, false),
          getActiveClippingPlane(sceneManager)
        )
      )
    );
    const hit = intersects[0];
    if (!hit) return null;

    let root = hit.object;
    while (root && !root.userData?.nodeId) root = root.parent;
    const data = root?.userData;
    if (
      !data ||
      data.nodeType !== "ANNOTATION" ||
      data.isAnnotationMesh3d ||
      isForeignFootprintId(data.nodeId)
    )
      return null;
    const isFatLine = Boolean(hit.object.isLine2 || hit.object.isLineSegments2);
    const isLine =
      data.annotationType === "STRIP" ||
      (data.annotationType === "POLYLINE" && isFatLine);
    if (!isLine || data.annotationTemplateId === armedTemplateId) return null;

    const hostId = data.nodeId;
    if (!cache.has(hostId)) {
      load(hostId);
      return null;
    }
    const entry = cache.get(hostId);
    if (!entry || entry === LOADING) return null;
    const { row, line } = entry;
    if (row.annotationTemplateId === armedTemplateId) return null;

    const group = sceneManager.imagesManager?.getGroup?.(row.baseMapId);
    if (!group) return null;
    const local = group.worldToLocal(hit.point.clone());
    const closed = row.closeLine === true && line.length >= 3;
    // tolerance -1: always a segment, never a vertex
    const location = locatePlanPointOnPolyline(
      line,
      { x: local.x, y: local.y },
      { closeLine: closed, tolerance: -1 }
    );
    if (location?.segmentIndex == null) return null;
    const a = line[location.segmentIndex];
    const b = line[(location.segmentIndex + 1) % line.length];

    const range = getLineBrushRange(
      line.map((item) => item.ref),
      closed,
      a.ref.id,
      b.ref.id,
      edgeScopeMode
    );
    if (!range) return null;
    const byId = new Map(line.map((item) => [item.ref.id, item]));
    // drawn at the altitude of the hit: a flat line / band
    const points = range.refs.map((ref) => {
      const item = byId.get(ref.id);
      return { x: item.x, y: item.y, z: local.z };
    });
    if (range.closeLine) points.push({ ...points[0] });

    return {
      kind: "LINE_SEGMENT",
      partType: MESH_PAINT_PART_TYPES.EDGE,
      hostId,
      baseMapId: row.baseMapId,
      pointIdA: a.ref.id,
      pointIdB: b.ref.id,
      localGeometry: { points },
      previewKey: `L:${hostId}:${range.whole ? "ALL" : range.startPointId}`,
    };
  }

  return {
    pick,
    invalidate: () => cache.clear(),
    dispose: () => {
      disposed = true;
      cache.clear();
    },
  };
}
