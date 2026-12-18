import { Vector3 } from "three";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import {
  disposeTree,
  getRelatedIds,
  readFaceMesh,
} from "Features/annotationCut/services/cutAnnotationsByAnnotationService";
import writeMesh3dService from "Features/annotationMesh3d/services/writeMesh3dService";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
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
// deleted. ONE undo step for the whole command.
//
// A selected annotation whose faces cannot be edited (a revolution, a swept
// profile, a shell…) still takes part as a surface the others are crossed
// by, read from the triangles of its 3D object; it is left untouched
// (skipped: NOT_EDITABLE). An annotation carrying openings or taking part in
// a live subtraction is left out altogether (HOST): its displayed solid is
// not the one built here.
//
// annotations: the selected annotations (resolved). editor: the active
// ThreedEditor.
//
// Returns { status: "done", modifiedCount, danglingCount,
//           skipped: { NOT_EDITABLE, HOST, NO_CROSSING, FAILED } }
//       | { status: "refused", reason } (INTERSECT_REFUSED_REASONS).

export const INTERSECT_REFUSED_REASONS = {
  NO_EDITOR: "NO_EDITOR",
  TOO_FEW: "TOO_FEW",
};

export const INTERSECT_TYPES = ["POLYGON", "RECTANGLE", "POLYLINE", "STRIP"];

// Beyond this many faces a host is a generated shape the face-by-face split
// would crawl on.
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
// surface of an annotation whose faces are not editable.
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

export default async function intersectAnnotationsService({
  annotations,
  editor,
  dispatch,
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
  const frames = [];
  try {
    // 1. Read every annotation: its editable face mesh (LOCAL) when it has
    // one, and its surface in WORLD space for the others.
    const relatedIds = await getRelatedIds(candidates.map(({ id }) => id));
    const participants = [];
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

        const read = await readFaceMesh(
          annotation.id,
          { object, frame },
          metrics,
          { allowOpen: true }
        );
        if (read && read.mesh.faces.length <= MAX_HOST_FACES) {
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
    if (participants.length < 2) {
      return { status: "done", modifiedCount: 0, danglingCount: 0, skipped };
    }

    // 2. Plan every mesh before writing anything.
    const plans = [];
    let danglingCount = 0;
    for (const host of participants) {
      if (!host.read) continue;
      try {
        const others = participants
          .filter((other) => other !== host)
          .map((other) => ({
            vertices: other.world.vertices.map((vertex) => {
              const local = host.frame.worldToLocal(vertex.clone());
              return {
                x: local.x,
                y: local.y,
                z: local.z - host.read.baseOffsetZ,
              };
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
        plans.push({ host, mesh: imprint.mesh });
      } catch (error) {
        console.warn(`[intersectAnnotationsService] ${host.id} skipped`, error);
        skipped.FAILED += 1;
      }
    }
    if (!plans.length) {
      return { status: "done", modifiedCount: 0, danglingCount, skipped };
    }

    // 3. Write them as ONE undo step.
    let modifiedCount = 0;
    await withUndoGroup(async () => {
      for (const { host, mesh } of plans) {
        try {
          const row = await db.annotations.get(host.id);
          const written =
            row && !row.deletedAt
              ? await writeMesh3dService({
                  annotation: row,
                  mesh,
                  baseOffsetZ: host.read.baseOffsetZ,
                  metrics: host.metrics,
                })
              : null;
          if (written) {
            modifiedCount += 1;
            // Faces were appended: a part selection made before would be
            // read against the previous mesh.
            dispatch?.(clearItemPartSelection(host.id));
          } else skipped.FAILED += 1;
        } catch (error) {
          console.error(
            `[intersectAnnotationsService] ${host.id}: write failed`,
            error
          );
          skipped.FAILED += 1;
        }
      }
    });
    if (modifiedCount) {
      dispatch?.(triggerAnnotationsUpdate());
      dispatch?.(bumpSnapIndexEpoch());
    }
    return { status: "done", modifiedCount, danglingCount, skipped };
  } finally {
    frames.forEach((frame) => disposeTree(frame));
  }
}
