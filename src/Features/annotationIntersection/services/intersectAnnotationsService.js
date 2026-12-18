import { Vector3 } from "three";

import db from "App/db/db";
import { withUndoGroup, withoutUndo } from "App/db/undoManager";

import {
  disposeTree,
  getRelatedIds,
  readFaceMesh,
} from "Features/annotationCut/services/cutAnnotationsByAnnotationService";
import { isRevolutionBakeHost } from "Features/annotationMesh3d/services/bakeAnnotationSubtractionsService";
import convertObject3DToMesh3d from "Features/annotationMesh3d/services/convertObject3DToMesh3d";
import { buildMesh3dWritePatch } from "Features/annotationMesh3d/services/writeMesh3dService";
import getMesh3dSolidPart from "Features/annotationMesh3d/utils/getMesh3dSolidPart";
import isMesh3dClosed, {
  isMesh3dOriented,
} from "Features/annotationMesh3d/utils/isMesh3dClosed";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import { getShape3DKey } from "Features/annotations/constants/shape3DConfig";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import { clearItemPartSelection } from "Features/selection/selectionSlice";
import buildMergedWorldSolid from "Features/threedEditor/js/utilsAnnotationsManager/buildMergedWorldSolid";
import createAnnotationObject3D from "Features/threedEditor/js/utilsAnnotationsManager/createAnnotationObject3D";
import createBaseMapFrameGroup from "Features/threedEditor/js/utilsAnnotationsManager/createBaseMapFrameGroup";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

import imprintMesh3dByIntersection from "../utils/imprintMesh3dByIntersection";

// « Intersection » (3D): every selected annotation gets, as edges of its
// mesh, the curve along which its surface goes through the surface of the
// other selected annotations. Each annotation stays ONE annotation (an
// `isMesh3d` one: a plain extrusion is converted, like under the « Crayon »)
// — nothing is cut apart, nothing is removed, no relation is written. The
// part of a face lying on each side of the curve can then be selected and
// deleted.
//
// Two steps, so the tool can show the curve before anything is written:
// - planAnnotationIntersections: reads the annotations and works out every
//   mesh (nothing written) + the curves in WORLD space, for the preview;
// - commitAnnotationIntersections: writes the planned meshes — ONE undo
//   step, one write per table.
//
// A PARAMETRIC shape (a revolution, a swept profile, a shell… — what
// isAnnotationConvertibleToMesh3d refuses) always takes part as a surface
// the others are crossed by. It is modified only with `convertParametric`:
// its 3D object is then frozen into a mesh (« Réinitialiser » brings the
// parametric shape back) and gets the curve like the others; otherwise it is
// left untouched (skipped: NOT_EDITABLE).
//
// An annotation carrying openings or taking part in a live subtraction is
// left out altogether (HOST): its displayed solid is not the one built here.

export const INTERSECT_REFUSED_REASONS = {
  NO_EDITOR: "NO_EDITOR",
  TOO_FEW: "TOO_FEW",
};

export const INTERSECT_TYPES = ["POLYGON", "RECTANGLE", "POLYLINE", "STRIP"];

// Beyond this many faces a host is a generated shape the face-by-face split
// would crawl on (same cap as the permanent subtraction of a generated
// shape).
const MAX_HOST_FACES = 8000;

const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));

const refused = (reason) => ({ status: "refused", reason });

export function isIntersectable(annotation) {
  if (!annotation?.id || isForeignFootprintId(annotation.id)) return false;
  if (!INTERSECT_TYPES.includes(annotation.type)) return false;
  if (annotation.isOpening || annotation.isMeshCell) return false;
  return !annotation.isBaseMapAnnotation;
}

// The triangles of a built object as a WORLD face mesh (one face each): the
// surface of an annotation whose faces are not edited.
function readWorldSoup(object) {
  const solid = buildMergedWorldSolid(object);
  if (!solid) return null;
  const array = solid.geometry.getAttribute("position").array;
  const vertices = [];
  const faces = [];
  for (let i = 0; i + 8 < array.length; i += 9) {
    const base = vertices.length;
    for (let k = 0; k < 3; k++) {
      vertices.push(
        new Vector3(
          array[i + 3 * k],
          array[i + 3 * k + 1],
          array[i + 3 * k + 2]
        )
      );
    }
    faces.push({ loop: [base, base + 1, base + 2], holes: [] });
  }
  solid.geometry.dispose();
  return faces.length ? { vertices, faces } : null;
}

// A parametric shape frozen into a face mesh ({ mesh, baseOffsetZ }), or
// null: an unresolved revolution (its object is the fallback polyline wall),
// a shape beyond the face cap, an open soup whose faces disagree.
export function readParametricMesh(source, built) {
  if (source.isMesh3d) return null;
  if (
    getShape3DKey(source.shape3D) === "REVOLUTION" &&
    !isRevolutionBakeHost(source)
  ) {
    return null;
  }
  const mesh = convertObject3DToMesh3d(built.object, built.frame, {
    allowOpen: true,
    maxFaces: MAX_HOST_FACES,
  });
  if (!mesh?.faces?.length) return null;
  if (!isMesh3dClosed(mesh) && !isMesh3dOriented(getMesh3dSolidPart(mesh))) {
    return null;
  }
  return { mesh, baseOffsetZ: 0 };
}

// annotations: the selected annotations (resolved). editor: the active
// ThreedEditor. convertParametric: see above.
//
// Returns { status: "done", plans, curves, danglingCount, parametricCount,
//           skipped: { NOT_EDITABLE, HOST, NO_CROSSING, FAILED } }
//       | { status: "refused", reason } (INTERSECT_REFUSED_REASONS).
// plans: [{ hostId, mesh, baseOffsetZ, metrics }] for
// commitAnnotationIntersections. curves: [{ points: [Vector3] (WORLD),
// closed }]. parametricCount: the parametric shapes among the annotations
// (converted or not).
export async function planAnnotationIntersections({
  annotations,
  editor,
  convertParametric = false,
}) {
  const manager = editor?.sceneManager?.annotationsManager;
  const baseMapsById = editor?.sceneManager?.imagesManager?.baseMapsMap;
  if (!manager || !baseMapsById) {
    return refused(INTERSECT_REFUSED_REASONS.NO_EDITOR);
  }
  const getBaseMap = (id) =>
    baseMapsById instanceof Map ? baseMapsById.get(id) : baseMapsById[id];

  const candidates = (annotations ?? []).filter(isIntersectable);
  if (candidates.length < 2) return refused(INTERSECT_REFUSED_REASONS.TOO_FEW);

  // No render-only tweak (footprint shrink, « Delta offset 3D » lift), nor
  // the camera-driven half-view of a revolution.
  const options = {
    ...(manager.getBuildOptions?.() ?? {}),
    antiAliasingShrink: false,
    revolutionSection: undefined,
    revolutionSectionByAxisId: undefined,
    revolutionSectionFill: false,
  };

  const skipped = { NOT_EDITABLE: 0, HOST: 0, NO_CROSSING: 0, FAILED: 0 };
  const result = (extra) => ({
    status: "done",
    plans: [],
    curves: [],
    danglingCount: 0,
    parametricCount: 0,
    skipped,
    ...extra,
  });
  const frames = [];
  try {
    // 1. Read every annotation: its editable face mesh (LOCAL) when it has
    // one, and its surface in WORLD space for the others.
    const relatedIds = await getRelatedIds(candidates.map(({ id }) => id));
    const participants = [];
    let parametricCount = 0;
    for (const annotation of candidates) {
      if (relatedIds.has(annotation.id)) {
        skipped.HOST += 1;
        continue;
      }
      try {
        const source =
          manager.getAnnotationSource?.(annotation.id) ?? annotation;
        const baseMap = getBaseMap(source.baseMapId);
        const metrics = getBaseMapForRender(baseMap);
        if (!metrics) {
          skipped.FAILED += 1;
          continue;
        }
        const object = createAnnotationObject3D(
          { ...source, _noAntiAliasingShrink: true },
          metrics,
          options
        );
        if (!object) {
          skipped.FAILED += 1;
          continue;
        }
        const frame = createBaseMapFrameGroup(getBaseMapTransform(baseMap));
        frame.add(object);
        frame.updateMatrixWorld(true);
        frames.push(frame);
        const built = { object, frame };

        let read = await readFaceMesh(annotation.id, built, metrics, {
          allowOpen: true,
        });
        if (read && read.mesh.faces.length > MAX_HOST_FACES) read = null;
        if (!read && !source.isMesh3d) {
          parametricCount += 1;
          if (convertParametric) read = readParametricMesh(source, built);
        }
        if (read) {
          participants.push({
            id: annotation.id,
            frame,
            metrics,
            read,
            world: {
              vertices: read.mesh.vertices.map((vertex) =>
                frame.localToWorld(
                  new Vector3(vertex.x, vertex.y, vertex.z + read.baseOffsetZ)
                )
              ),
              faces: read.mesh.faces,
            },
          });
          continue;
        }
        const world = readWorldSoup(object);
        if (!world) {
          skipped.FAILED += 1;
          continue;
        }
        skipped.NOT_EDITABLE += 1;
        participants.push({ id: annotation.id, frame, metrics, world });
      } catch (error) {
        console.warn(
          `[intersectAnnotationsService] ${annotation.id} not read`,
          error
        );
        skipped.FAILED += 1;
      }
    }
    if (participants.length < 2) return result({ parametricCount });

    // 2. Work out every mesh.
    const plans = [];
    const curves = [];
    let danglingCount = 0;
    for (const host of participants) {
      if (!host.read) continue;
      try {
        const { baseOffsetZ } = host.read;
        const others = participants
          .filter((other) => other !== host)
          .map((other) => ({
            vertices: other.world.vertices.map((vertex) => {
              const local = host.frame.worldToLocal(vertex.clone());
              return { x: local.x, y: local.y, z: local.z - baseOffsetZ };
            }),
            faces: other.world.faces,
          }));
        const imprint = imprintMesh3dByIntersection(host.read.mesh, others);
        await yieldToBrowser();
        if (!imprint) {
          skipped.NO_CROSSING += 1;
          continue;
        }
        danglingCount += imprint.danglingCount;
        for (const path of imprint.paths) {
          curves.push({
            closed: path.closed,
            points: path.points.map((p) =>
              host.frame.localToWorld(new Vector3(p.x, p.y, p.z + baseOffsetZ))
            ),
          });
        }
        plans.push({
          hostId: host.id,
          mesh: imprint.mesh,
          baseOffsetZ,
          metrics: host.metrics,
        });
      } catch (error) {
        console.warn(`[intersectAnnotationsService] ${host.id} skipped`, error);
        skipped.FAILED += 1;
      }
    }
    return result({ plans, curves, danglingCount, parametricCount });
  } finally {
    frames.forEach((frame) => disposeTree(frame));
  }
}

// Writes the planned meshes as ONE undo step, with one write per table: the
// rows and their fresh plan points are all built first, so the live queries
// fire once instead of once per annotation.
//
// Returns the number of annotations written.
export async function commitAnnotationIntersections({ plans, dispatch }) {
  if (!plans?.length) return 0;
  const rows = await db.annotations.bulkGet(plans.map((plan) => plan.hostId));
  const writes = [];
  for (let i = 0; i < plans.length; i++) {
    const row = rows[i];
    if (!row || row.deletedAt) continue;
    const { mesh, baseOffsetZ, metrics } = plans[i];
    const write = await buildMesh3dWritePatch({
      annotation: row,
      mesh,
      baseOffsetZ,
      metrics,
    });
    if (write) writes.push({ id: row.id, ...write });
  }
  if (!writes.length) return 0;

  // The point rows stay out of the undo stack (writeMesh3dService): the
  // annotation rows alone restore the previous geometry.
  await withoutUndo(() =>
    db.points.bulkAdd(writes.flatMap((write) => write.pointRows))
  );
  await withUndoGroup(() =>
    db.transaction("rw", db.annotations, async () => {
      for (const { id, patch } of writes) {
        await db.annotations.update(id, patch);
      }
    })
  );

  // Faces were appended: a part selection made before would be read against
  // the previous mesh.
  writes.forEach(({ id }) => dispatch?.(clearItemPartSelection(id)));
  dispatch?.(triggerAnnotationsUpdate());
  dispatch?.(bumpSnapIndexEpoch());
  return writes.length;
}
