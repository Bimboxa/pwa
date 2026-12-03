import { nanoid } from "@reduxjs/toolkit";
import { Matrix4, Vector3 } from "three";

import db from "App/db/db";
import { withoutUndo, withUndoGroup } from "App/db/undoManager";

import { buildMesh3dStorage } from "Features/annotationMesh3d/services/writeMesh3dService";
import buildFaceAnnotationFields from "Features/threedDrawing/utils/buildFaceAnnotationFields";

import buildPlateMesh from "../utils/buildPlateMesh";
import { getPlateArea, getPlateEdges } from "../utils/computeSurfaceLayout";
import getSurfaceLayoutLayer from "../utils/getSurfaceLayoutLayer";
import getSurfaceLayoutShade from "../utils/getSurfaceLayoutShade";

// Keys of the armed RECTANGLE draft that make no sense on a plate: a plate
// is a POLYGON annotation mesh, its dimensions live in `surfaceLayout`.
const DROPPED_DRAFT_KEYS = ["size", "sizeUnit", "bbox", "rotation"];

const round = (value, decimals = 6) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

// « Calepinage surface »: every plate of a layout (computeSurfaceLayout)
// becomes ONE annotation mesh (`isMesh3d` POLYGON) of the armed RECTANGLE
// template, lying on the host: the facets of a surface of revolution
// (buildPlateMesh) or the plane of a planar host (host.kind "PLANE",
// computePlanarLayout pieces). The plates belong to
// `target` — the base map SELECTED in the editor ({ baseMapId, group,
// layerId }), which may differ from the host's (a tank drawn on a section,
// laid out from a white page): the geometry is expressed in the target's
// local frame, the plan projection lands on the target.
//
// One batch: the plan-projection points are written outside the undo stack
// (like every annotation mesh), then the first plate goes through the
// regular creation pipeline with the others as its `siblingRows` — one
// transaction, one auto-number per plate, the template's mapping rels — in
// ONE undo step.
//
// Each plate carries `surfaceLayout`: the batch id, its host annotations,
// its place in the layout, its chart rectangle (snap targets of the next
// layout), a display shade (two neighbours never share one) and the host's
// section plane in the target's local frame (half-view display).
//
// Returns { count, cutCount, annotationIds } or { count: 0, reason }.
export default async function commitSurfaceLayoutService({
  host,
  layout,
  template,
  templateProps,
  projectId,
  metrics,
  target,
  createAnnotationFn,
}) {
  const isPlanar = host?.kind === "PLANE";
  if ((!isPlanar && !host?.chart) || !layout?.plates?.length) {
    return { count: 0, reason: "NO_LAYOUT" };
  }
  if (!template?.id || !templateProps?.annotationTemplateId) {
    return { count: 0, reason: "NO_TEMPLATE" };
  }
  if (!metrics) return { count: 0, reason: "NO_SCALE" };
  if (!createAnnotationFn) return { count: 0, reason: "NO_CREATE" };

  if (!target?.baseMapId || !target.group) {
    return { count: 0, reason: "NO_TARGET" };
  }

  const chart = isPlanar ? null : host.chart;
  const { baseMapId } = target;
  const layerId =
    target.layerId ??
    (baseMapId === host.baseMapId ? (host.layerId ?? null) : null);

  // Lathe frame / host base map frame → local frame of the target base map.
  target.group.updateWorldMatrix(true, false);
  host.group.updateWorldMatrix(true, false);
  const worldToTarget = new Matrix4().copy(target.group.matrixWorld).invert();
  const latheToTarget = isPlanar
    ? null
    : new Matrix4().copy(worldToTarget).multiply(host.latheToWorld);
  const hostToTarget = new Matrix4()
    .copy(worldToTarget)
    .multiply(host.group.matrixWorld);
  // Plane of the host's base map (the section plane of a half-view).
  const planePoint = new Vector3(0, 0, 0).applyMatrix4(hostToTarget);
  const planeNormal = new Vector3(0, 0, 1)
    .transformDirection(hostToTarget)
    .normalize();
  const sectionPlane = {
    point: [planePoint.x, planePoint.y, planePoint.z].map((c) => round(c)),
    normal: [planeNormal.x, planeNormal.y, planeNormal.z].map((c) => round(c)),
  };

  // Plates per row: the shade of the plate closing a turn depends on it.
  const countByRow = new Map();
  for (const plate of layout.plates) {
    countByRow.set(plate.row, (countByRow.get(plate.row) ?? 0) + 1);
  }
  const colsByRow = new Map();
  for (const plate of layout.plates) {
    const cols = colsByRow.get(plate.row) ?? [];
    cols.push(plate.col);
    colsByRow.set(plate.row, cols);
  }
  for (const cols of colsByRow.values()) cols.sort((a, b) => a - b);
  // Radius range per row: how deep the plates of a row overlap.
  const rowByIndex = new Map(
    (layout.rows ?? []).map((row) => [row.index, row])
  );

  const listingId = template.listingId ?? templateProps.listingId ?? null;
  const batchId = nanoid();
  const v = new Vector3();

  // Plate of a surface of revolution: one face per facet of the host.
  const buildRevolutionPlate = (plate) => {
    const latheMesh = buildPlateMesh(chart, plate);
    if (!latheMesh) return null;
    const [low0, high0] = getPlateEdges(chart, plate, plate.s0);
    const [low1, high1] = getPlateEdges(chart, plate, plate.s1);
    return {
      mesh: {
        vertices: latheMesh.vertices.map((p) => {
          v.set(p.x, p.y, p.z).applyMatrix4(latheToTarget);
          return { x: v.x, y: v.y, z: v.z };
        }),
        faces: latheMesh.faces,
      },
      fields: {
        sectionPlane,
        shade: getSurfaceLayoutShade({
          row: plate.row,
          index: colsByRow.get(plate.row).indexOf(plate.col),
          count: countByRow.get(plate.row),
          closed: chart.isFullTurn,
        }),
        // Render layer: two overlapping plates never share one.
        layer: layout.overlap
          ? getSurfaceLayoutLayer({
              index: colsByRow.get(plate.row).indexOf(plate.col),
              count: countByRow.get(plate.row),
              closed: chart.isFullTurn,
              rMin: rowByIndex.get(plate.row)?.rMin,
              rMax: rowByIndex.get(plate.row)?.rMax,
            })
          : 0,
        areaM2: round(getPlateArea(chart, plate), 4),
        // Chart rectangle: abscissas along the chained profile (from its
        // lowest end) and the angles of its 4 corners.
        s0: round(plate.s0),
        s1: round(plate.s1),
        phi: [low0, high0, low1, high1].map((phi) => round(phi, 9)),
      },
    };
  };

  // Plate of a planar host: one face per piece of its cell (contour +
  // holes), vertices welded.
  const buildPlanarPlate = (plate) => {
    const vertices = [];
    const indexByKey = new Map();
    const vertexIndex = ([x, y]) => {
      const key = `${Math.round(x * 1e6)}_${Math.round(y * 1e6)}`;
      let index = indexByKey.get(key);
      if (index === undefined) {
        const p = host.toLocal([x, y]);
        v.set(p.x, p.y, p.z).applyMatrix4(hostToTarget);
        index = vertices.length;
        vertices.push({ x: v.x, y: v.y, z: v.z });
        indexByKey.set(key, index);
      }
      return index;
    };
    const faces = [];
    for (const piece of plate.pieces) {
      const [loop, ...holes] = piece.map((ring) => [
        ...new Set(ring.map(vertexIndex)),
      ]);
      if (loop.length < 3) continue;
      faces.push({ loop, holes: holes.filter((hole) => hole.length >= 3) });
    }
    if (!faces.length) return null;
    return {
      mesh: { vertices, faces },
      fields: {
        planar: true,
        // Checkerboard: neighbours of a row / of a column never match.
        shade: getSurfaceLayoutShade({
          row: plate.row,
          index: ((plate.col % 2) + 2) % 2,
          count: 2,
          closed: false,
        }),
        areaM2: round(plate.area, 4),
      },
    };
  };

  const draftProps = { ...templateProps };
  for (const key of DROPPED_DRAFT_KEYS) delete draftProps[key];

  const pointRows = [];
  const rows = [];
  for (const plate of layout.plates) {
    const built = isPlanar
      ? buildPlanarPlate(plate)
      : buildRevolutionPlate(plate);
    if (!built) continue;
    const storage = buildMesh3dStorage({
      mesh: built.mesh,
      baseOffsetZ: 0,
      metrics,
      baseMapId,
      projectId,
      listingId,
    });
    if (!storage) continue;
    pointRows.push(...storage.pointRows);

    rows.push({
      id: nanoid(),
      offsetZ: storage.offsetZ,
      mesh3d: storage.mesh3d,
      points: storage.points,
      cuts: storage.cuts,
      mesh3dPlanIsSegment: storage.mesh3dPlanIsSegment,
      surfaceLayout: {
        batchId,
        hostAnnotationIds: host.annotationIds,
        hostBaseMapId: host.baseMapId,
        row: plate.row,
        col: plate.col,
        isCut: Boolean(plate.isCut),
        overlap: Boolean(layout.overlap),
        lx: layout.lx,
        ly: layout.ly,
        ...built.fields,
      },
    });
  }
  if (!rows.length) return { count: 0, reason: "NO_GEOMETRY" };

  const [first, ...siblings] = rows;
  const fields = buildFaceAnnotationFields({
    classifiedShape: "POLYGON",
    classificationFields: {
      type: "POLYGON",
      offsetZ: first.offsetZ,
      height: 0,
    },
    templateProps: draftProps,
  });
  const now = new Date().toISOString();
  const annotation = {
    projectId,
    listingId,
    annotationTemplateId: draftProps.annotationTemplateId,
    baseMapId,
    ...(layerId ? { layerId } : {}),
    createdAt: now,
    updatedAt: now,
    ...fields,
    isMesh3d: true,
    ...first,
  };

  await withoutUndo(() => db.points.bulkAdd(pointRows));
  const created = await withUndoGroup(() =>
    createAnnotationFn(annotation, { siblingRows: siblings })
  );
  if (!created) return { count: 0, reason: "CREATE_FAILED" };

  return {
    count: rows.length,
    cutCount: rows.filter((row) => row.surfaceLayout.isCut).length,
    annotationIds: rows.map((row) => row.id),
  };
}
