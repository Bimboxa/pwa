import { Box3, Group, Mesh, Sphere, Vector3 } from "three";

import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup, withoutUndo } from "App/db/undoManager";

import {
  asClosedCutter,
  isAnnotationSubtractionBakeable,
} from "Features/annotationMesh3d/services/bakeAnnotationSubtractionsService";
import convertObject3DToMesh3d from "Features/annotationMesh3d/services/convertObject3DToMesh3d";
import writeMesh3dService, {
  buildMesh3dStorage,
} from "Features/annotationMesh3d/services/writeMesh3dService";
import { getMesh3dSignedVolume } from "Features/annotationMesh3d/utils/getMesh3dQties";
import getMesh3dSolidPart from "Features/annotationMesh3d/utils/getMesh3dSolidPart";
import isAnnotationConvertibleToMesh3d from "Features/annotationMesh3d/utils/isAnnotationConvertibleToMesh3d";
import isMesh3dClosed, {
  isMesh3dOriented,
} from "Features/annotationMesh3d/utils/isMesh3dClosed";
import { mesh3dToLocal } from "Features/annotationMesh3d/utils/mesh3dFrame";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import { asClosedSolidOperand } from "Features/annotations/constants/shape3DConfig";
import isHollowSubtractionHost from "Features/annotations/utils/isHollowSubtractionHost";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import { copyMeshPaintsForSplit } from "Features/meshPaint/services/copyMeshPaintsService";
import getSplitPieceProps from "Features/surfaceCut/utils/getSplitPieceProps";
import buildAnnotationSolidObjectsAsync from "Features/threedEditor/js/utilsAnnotationsManager/buildAnnotationSolidObjectsAsync";
import buildMergedWorldSolid, {
  MERGED_SOLID_MATERIAL,
} from "Features/threedEditor/js/utilsAnnotationsManager/buildMergedWorldSolid";
import createAnnotationObject3D from "Features/threedEditor/js/utilsAnnotationsManager/createAnnotationObject3D";
import createBaseMapFrameGroup from "Features/threedEditor/js/utilsAnnotationsManager/createBaseMapFrameGroup";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import {
  getSoupVolume,
  toNonIndexedArea,
  toNonIndexedVolume,
} from "Features/threedEditor/js/utilsAnnotationsManager/getSoupMeasures";
import {
  MIN_REMOVED_AREA_M2,
  MIN_REMOVED_VOLUME_M3,
} from "Features/threedEditor/js/utilsAnnotationsManager/getSubtractionRemovedMeasure";
import { isObjectChainVisible } from "Features/threedEditor/js/utilsAnnotationsManager/visibilityPick";
import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

import getPlanarSoupPlane from "../utils/getPlanarSoupPlane";
import getPlaneCrossing, { PLANE_CROSSING } from "../utils/getPlaneCrossing";
import getSurfaceCrossing from "../utils/getSurfaceCrossing";
import imprintMesh3dByContact, {
  CONTACT_TOLERANCE_M,
  doMesh3dsCross,
} from "../utils/imprintMesh3dByContact";
import splitSolidByBrush, {
  buildHalfSpaceGeometry,
  dropZeroThicknessMembranes,
  weldSoupPositions,
} from "../utils/splitSolidByBrush";
import splitSolidBySurface, {
  readOpenSurface,
} from "../utils/splitSolidBySurface";

// « Couper » (3D): the selected annotation — the CUTTER — cuts every
// annotation displayed in the 3D scene that it intercepts.
//
// - A PLANAR cutter (a flat polygon, a sheet drawn in 3D, a single-segment
//   sheet wall: every triangle of its 3D object in one plane) cuts like a
//   blade limited to its footprint: a host is cut in two — the part on each
//   side of the plane — only when the plane goes THROUGH it, i.e. the whole
//   section of the host lies inside the footprint. A host the footprint
//   stops inside is left alone (skipped: NOT_CROSSED).
// - An OPEN SURFACE that is not flat (a curved or multi-segment sheet wall,
//   a swept sheet, an open mesh) cuts like a blade as well: the part of the
//   host on each side of the surface, only when the surface goes THROUGH it —
//   its boundary never runs inside the host (splitSolidBySurface).
// - A VOLUME cutter cuts along its envelope: the part of the host inside the
//   volume, and the part outside.
// - A VOLUME cutter that only TOUCHES a host (a staircase standing against a
//   wall: faces lying on each other, nothing going through) leaves its
//   IMPRINT on it: the outline of the contact area becomes edges of the mesh
//   of the host, which stays ONE annotation (imprintMesh3dByContact — no
//   boolean, two coincident faces are its worst case).
//
// Each cut host becomes TWO `isMesh3d` annotations: the larger piece keeps
// the row (id, relations, mesh paints), the other one is created with its
// fields (surfaceCut's getSplitPieceProps). Nothing is removed, the cutter is
// left as it is, and no relation is kept: the cut is frozen in the geometry.
// ONE undo step for the whole command.
//
// Only what the scene shows is cut: the built objects of AnnotationsManager
// whose object chain is visible (a hidden annotation is never built, a
// hidden base map hides its group). A host carrying openings or taking part
// in a live subtraction is skipped (HOST): the relation would point at one
// piece only.
//
// cutter: the selected annotation (resolved). editor: the active ThreedEditor.
//
// Returns { status: "done", cutCount, imprintCount,
//           skipped: { NOT_CROSSED, HOST, FAILED } }
//       | { status: "refused", reason } (CUT_REFUSED_REASONS).

export const CUT_REFUSED_REASONS = {
  NO_EDITOR: "NO_EDITOR",
  CUTTER_NOT_BUILT: "CUTTER_NOT_BUILT",
  CUTTER_OPEN: "CUTTER_OPEN",
};

const HOST_TYPES = ["POLYGON", "RECTANGLE", "POLYLINE", "STRIP"];

// A cut piece is a frozen shape (a cut revolution keeps its facets), not a
// mesh drawn by hand: same cap as the permanent subtraction of a generated
// shape.
const MAX_FACES = 8000;

// Solid host: the two pieces must add up to the host (a boolean gone wrong
// loses or doubles a part).
const VOLUME_TOLERANCE_RATIO = 1e-2;

const YIELD_EVERY = 4;
const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));

const refused = (reason) => ({ status: "refused", reason });

// A cut piece (WORLD soup) as a face mesh in the frame of its base map. The
// faces are rebuilt around the centre of the piece: the 2D union of the
// coplanar triangles snaps on a grid sized on the largest coordinate, and far
// from the origin of the base map that grid tears the vertices two faces
// share — the mesh then never reads as closed.
function convertPieceToMesh3d(geometry, frame, { hollow }) {
  const piece = new Mesh(geometry, MERGED_SOLID_MATERIAL);
  piece.userData = { role: "SOLID", hasSubtraction: true };
  piece.updateMatrixWorld(true);
  geometry.computeBoundingBox();
  const center = frame.worldToLocal(
    geometry.boundingBox.getCenter(new Vector3())
  );
  const centered = new Group();
  centered.position.copy(center);
  frame.add(centered);
  centered.updateMatrixWorld(true);
  const mesh = convertObject3DToMesh3d(piece, centered, {
    carved: true,
    allowOpen: hollow,
    maxFaces: MAX_FACES,
  });
  frame.remove(centered);
  if (!mesh) return null;
  return {
    ...mesh,
    vertices: mesh.vertices.map((vertex) => ({
      x: vertex.x + center.x,
      y: vertex.y + center.y,
      z: vertex.z + center.z,
    })),
  };
}

// The face mesh of an annotation as the imprint reads it: { mesh (LOCAL, z
// above baseOffsetZ), baseOffsetZ } or null. An `isMesh3d` annotation gives
// its stored mesh (its faces keep their index: the painted parts follow), a
// plain extrusion is converted from the object built here (never shrunk).
export async function readFaceMesh(
  annotationId,
  built,
  metrics,
  { allowOpen }
) {
  const row = await db.annotations.get(annotationId);
  if (!row || row.deletedAt) return null;
  if (row.isMesh3d) {
    const mesh = mesh3dToLocal(row.mesh3d, metrics);
    return mesh.faces.length
      ? { mesh, baseOffsetZ: Number(row.offsetZ) || 0 }
      : null;
  }
  if (!isAnnotationConvertibleToMesh3d(row)) return null;
  const mesh = convertObject3DToMesh3d(built.object, built.frame, {
    allowOpen,
  });
  if (!mesh || (allowOpen && !isMesh3dOriented(getMesh3dSolidPart(mesh)))) {
    return null;
  }
  return { mesh, baseOffsetZ: 0 };
}

export function disposeTree(object) {
  object?.traverse?.((child) => {
    try {
      child.userData?.dispose?.();
    } catch {
      /* ignore */
    }
    if (child.geometry) child.geometry.dispose();
    if (child.material && child.material !== MERGED_SOLID_MATERIAL) {
      child.material.dispose?.();
    }
  });
}

// What « Couper » may cut: the annotations the permanent subtraction freezes
// into a mesh, plus the POLYGON prisms whose faces are parametric (inner
// zones moved as blocks, height cuts) — a cut reads the built solid, whatever
// drove its faces — and the RECTANGLE ones (bbox + rotation: a prism or a flat
// sheet like a POLYGON, which the cut turns into a POLYGON mesh).
function isCuttableHost(annotation) {
  if (!annotation?.id || isForeignFootprintId(annotation.id)) return false;
  if (!HOST_TYPES.includes(annotation.type)) return false;
  if (annotation.isOpening || annotation.isMeshCell) return false;
  if (annotation.isBaseMapAnnotation) return false;
  if (isAnnotationSubtractionBakeable(annotation)) return true;
  return (
    ["POLYGON", "RECTANGLE"].includes(annotation.type) &&
    !annotation.shape3D?.key
  );
}

// Ids (among `ids`) of the annotations carrying openings or taking part in
// a subtraction, as host or as cutter.
export async function getRelatedIds(ids) {
  if (!ids.length) return new Set();
  const [openings, asSource, asTarget] = await Promise.all([
    db.relAnnotationOpenings.where("hostAnnotationId").anyOf(ids).toArray(),
    db.relAnnotationSubtractions
      .where("sourceAnnotationId")
      .anyOf(ids)
      .toArray(),
    db.relAnnotationSubtractions
      .where("targetAnnotationId")
      .anyOf(ids)
      .toArray(),
  ]);
  const related = new Set();
  for (const rel of openings) {
    if (!rel.deletedAt) related.add(rel.hostAnnotationId);
  }
  for (const rel of asSource) {
    if (!rel.deletedAt) related.add(rel.sourceAnnotationId);
  }
  for (const rel of asTarget) {
    if (!rel.deletedAt) related.add(rel.targetAnnotationId);
  }
  return related;
}

export default async function cutAnnotationsByAnnotationService({
  cutter,
  editor,
  dispatch,
}) {
  const manager = editor?.sceneManager?.annotationsManager;
  const baseMapsById = editor?.sceneManager?.imagesManager?.baseMapsMap;
  if (!cutter?.id || !manager || !baseMapsById) {
    return refused(CUT_REFUSED_REASONS.NO_EDITOR);
  }
  const getBaseMap = (id) =>
    baseMapsById instanceof Map ? baseMapsById.get(id) : baseMapsById[id];

  // No render-only tweak (footprint shrink, « Delta offset 3D » lift), nor
  // the camera-driven half-view of a revolution.
  const options = {
    ...(manager.getBuildOptions?.() ?? {}),
    antiAliasingShrink: false,
  };
  const hostOptions = {
    ...options,
    revolutionSection: undefined,
    revolutionSectionByAxisId: undefined,
    revolutionSectionFill: false,
  };

  const frames = [];
  const geometries = [];
  const track = (geometry) => {
    if (geometry) geometries.push(geometry);
    return geometry;
  };
  const buildInFrame = (annotation, baseMap, metrics, buildOptions) => {
    const object = createAnnotationObject3D(
      { ...annotation, _noAntiAliasingShrink: true },
      metrics,
      buildOptions
    );
    if (!object) return null;
    const frame = createBaseMapFrameGroup(getBaseMapTransform(baseMap));
    frame.add(object);
    frame.updateMatrixWorld(true);
    frames.push(frame);
    return { object, frame };
  };

  try {
    // 1. The cutter: a plane (+ footprint), an open surface, or closed
    // volume brushes.
    const cutterSource = manager.getAnnotationSource?.(cutter.id) ?? cutter;
    const cutterBaseMap = getBaseMap(cutterSource.baseMapId);
    const cutterMetrics = getBaseMapForRender(cutterBaseMap);
    if (!cutterMetrics) return refused(CUT_REFUSED_REASONS.CUTTER_NOT_BUILT);
    const cutterBuilt = buildInFrame(
      cutterSource,
      cutterBaseMap,
      cutterMetrics,
      hostOptions
    );
    const cutterSolid = cutterBuilt
      ? buildMergedWorldSolid(cutterBuilt.object)
      : null;
    if (!cutterSolid) return refused(CUT_REFUSED_REASONS.CUTTER_NOT_BUILT);
    track(cutterSolid.geometry);
    const footprintPositions =
      cutterSolid.geometry.getAttribute("position").array;
    const plane = getPlanarSoupPlane(footprintPositions);

    let volumeBrushes = null;
    let cutterBox = null;
    let surface = null;
    const closedCutter = plane ? null : asClosedCutter(cutterSource);
    if (
      closedCutter &&
      isHollowSubtractionHost(asClosedSolidOperand(closedCutter))
    ) {
      if (!readOpenSurface(footprintPositions)) {
        return refused(CUT_REFUSED_REASONS.CUTTER_OPEN);
      }
      surface = cutterSolid.geometry;
      surface.computeBoundingBox();
      cutterBox = surface.boundingBox.clone();
    } else if (closedCutter) {
      const objects = (
        await buildAnnotationSolidObjectsAsync(
          { ...closedCutter, _noAntiAliasingShrink: true },
          cutterMetrics,
          options
        )
      ).filter(Boolean);
      volumeBrushes = [];
      cutterBox = new Box3();
      for (const object of objects) {
        const frame = createBaseMapFrameGroup(
          getBaseMapTransform(cutterBaseMap)
        );
        frame.add(object);
        frame.updateMatrixWorld(true);
        frames.push(frame);
        const solid = buildMergedWorldSolid(object);
        if (!solid) continue;
        track(solid.geometry);
        if (Math.abs(getSoupVolume(solid.geometry)) < MIN_REMOVED_VOLUME_M3) {
          continue;
        }
        solid.geometry.computeBoundingBox();
        cutterBox.union(solid.geometry.boundingBox);
        volumeBrushes.push(solid.geometry);
      }
      if (!volumeBrushes.length) {
        return refused(CUT_REFUSED_REASONS.CUTTER_OPEN);
      }
    }

    // The faces of a volume cutter (WORLD), for the hosts it only touches.
    let cutterWorldMesh = null;
    if (volumeBrushes) {
      try {
        const read = await readFaceMesh(cutter.id, cutterBuilt, cutterMetrics, {
          allowOpen: false,
        });
        if (read) {
          cutterWorldMesh = {
            vertices: read.mesh.vertices.map((vertex) =>
              cutterBuilt.frame.localToWorld(
                new Vector3(vertex.x, vertex.y, vertex.z + read.baseOffsetZ)
              )
            ),
            faces: read.mesh.faces,
          };
        }
      } catch (error) {
        console.warn(
          "[cutAnnotationsByAnnotationService] cutter faces not read: no imprint",
          error
        );
      }
    }
    const contactBox = cutterWorldMesh
      ? cutterBox.clone().expandByScalar(CONTACT_TOLERANCE_M)
      : cutterBox;

    // 2. The hosts: what the scene shows, the cutter aside.
    const hosts = [];
    for (const [id, object] of Object.entries(
      manager.annotationsObjectsMap ?? {}
    )) {
      if (id === cutter.id || !object || !isObjectChainVisible(object))
        continue;
      const source = manager.getAnnotationSource?.(id);
      if (isCuttableHost(source)) hosts.push(source);
    }
    const relatedIds = await getRelatedIds(hosts.map((host) => host.id));

    // 3. Plan every cut before writing anything.
    const skipped = { NOT_CROSSED: 0, HOST: 0, FAILED: 0 };
    const plans = [];
    let tested = 0;
    for (const host of hosts) {
      const baseMap = getBaseMap(host.baseMapId);
      const metrics = getBaseMapForRender(baseMap);
      if (!metrics) continue;
      try {
        const built = buildInFrame(host, baseMap, metrics, hostOptions);
        const hostSolid = built ? buildMergedWorldSolid(built.object) : null;
        if (!hostSolid) continue;
        track(hostSolid.geometry);
        const hostGeometry = track(
          dropZeroThicknessMembranes(hostSolid.geometry)
        );
        hostGeometry.computeBoundingBox();
        const hollow = isHollowSubtractionHost(host);

        let brushes = volumeBrushes;
        if (surface) {
          const crossing = hollow
            ? PLANE_CROSSING.THROUGH
            : getSurfaceCrossing({
                hostGeometry,
                surfaceGeometry: surface,
              });
          if (
            crossing === PLANE_CROSSING.NONE ||
            !hostGeometry.boundingBox.intersectsBox(cutterBox)
          ) {
            continue;
          }
          if (crossing === PLANE_CROSSING.PARTIAL) {
            skipped.NOT_CROSSED += 1;
            continue;
          }
        } else if (plane) {
          const crossing = getPlaneCrossing({
            hostPositions: hostGeometry.getAttribute("position").array,
            plane,
            footprintPositions,
          });
          if (crossing === PLANE_CROSSING.NONE) continue;
          if (crossing === PLANE_CROSSING.PARTIAL) {
            skipped.NOT_CROSSED += 1;
            continue;
          }
          const sphere = hostGeometry.boundingBox.getBoundingSphere(
            new Sphere()
          );
          brushes = [track(buildHalfSpaceGeometry(plane, sphere))];
        } else if (!hostGeometry.boundingBox.intersectsBox(contactBox)) {
          continue;
        }

        // A volume that touches the host without going through it leaves
        // its imprint — the boolean is left out.
        if (cutterWorldMesh) {
          const read = await readFaceMesh(host.id, built, metrics, {
            allowOpen: true,
          });
          if (read) {
            const cutterMesh = {
              vertices: cutterWorldMesh.vertices.map((vertex) => {
                const local = built.frame.worldToLocal(vertex.clone());
                return {
                  x: local.x,
                  y: local.y,
                  z: local.z - read.baseOffsetZ,
                };
              }),
              faces: cutterWorldMesh.faces,
            };
            const imprint = doMesh3dsCross(read.mesh, cutterMesh)
              ? null
              : imprintMesh3dByContact(read.mesh, cutterMesh);
            tested += 1;
            if (tested % YIELD_EVERY === 0) await yieldToBrowser();
            if (imprint) {
              if (relatedIds.has(host.id)) skipped.HOST += 1;
              else {
                plans.push({
                  hostId: host.id,
                  imprint: imprint.mesh,
                  baseOffsetZ: read.baseOffsetZ,
                  metrics,
                });
              }
              continue;
            }
          }
        }

        const split = surface
          ? splitSolidBySurface(hostGeometry, surface, { hollow })
          : splitSolidByBrush(hostGeometry, brushes, { hollow });
        tested += 1;
        if (tested % YIELD_EVERY === 0) await yieldToBrowser();
        if (split?.notCrossed) {
          // The surface stops inside the host, or merely touches it.
          if (split.entered) skipped.NOT_CROSSED += 1;
          continue;
        }
        if (!split) {
          skipped.FAILED += 1;
          continue;
        }
        // Float32 noise of the booleans: twin vertices along the cut.
        track(weldSoupPositions(split.inside, { plane }));
        track(weldSoupPositions(split.outside, { plane }));

        const measure = (geometry) =>
          hollow
            ? toNonIndexedArea(geometry)
            : Math.abs(toNonIndexedVolume(geometry));
        const minPiece = hollow ? MIN_REMOVED_AREA_M2 : MIN_REMOVED_VOLUME_M3;
        const pieces = [split.inside, split.outside]
          .map((geometry) => ({ geometry, measure: measure(geometry) }))
          .sort((a, b) => b.measure - a.measure);
        // One side is empty: the cutter does not really enter the host.
        if (pieces[1].measure < minPiece) continue;

        if (relatedIds.has(host.id)) {
          skipped.HOST += 1;
          continue;
        }
        if (!hollow) {
          const total = Math.abs(getSoupVolume(hostGeometry));
          const sum = pieces[0].measure + pieces[1].measure;
          if (Math.abs(sum - total) > VOLUME_TOLERANCE_RATIO * total) {
            console.warn(
              `[cutAnnotationsByAnnotationService] ${host.id}: the pieces do not add up to the host (${sum} vs ${total} m³)`
            );
            skipped.FAILED += 1;
            continue;
          }
        }

        const meshes = pieces.map(({ geometry }) =>
          convertPieceToMesh3d(geometry, built.frame, { hollow })
        );
        const isValid = (mesh) =>
          mesh?.faces?.length > 0 &&
          (hollow || (isMesh3dClosed(mesh) && getMesh3dSignedVolume(mesh) > 0));
        if (!meshes.every(isValid)) {
          console.warn(
            `[cutAnnotationsByAnnotationService] ${host.id}: a piece could not be read as a face mesh`
          );
          skipped.FAILED += 1;
          continue;
        }
        plans.push({ hostId: host.id, meshes, metrics });
      } catch (error) {
        console.warn(
          `[cutAnnotationsByAnnotationService] ${host.id} skipped`,
          error
        );
        skipped.FAILED += 1;
      }
    }
    if (!plans.length) {
      return { status: "done", cutCount: 0, imprintCount: 0, skipped };
    }

    // 4. Write them as ONE undo step.
    let cutCount = 0;
    let imprintCount = 0;
    await withUndoGroup(async () => {
      for (const plan of plans) {
        try {
          if (plan.imprint) {
            if (await writeImprint(plan)) imprintCount += 1;
            else skipped.FAILED += 1;
          } else if (await writeCut(plan)) cutCount += 1;
          else skipped.FAILED += 1;
        } catch (error) {
          console.error(
            `[cutAnnotationsByAnnotationService] ${plan.hostId}: write failed`,
            error
          );
          skipped.FAILED += 1;
        }
      }
    });
    if (cutCount || imprintCount) {
      dispatch?.(triggerAnnotationsUpdate());
      dispatch?.(bumpSnapIndexEpoch());
    }
    return { status: "done", cutCount, imprintCount, skipped };
  } finally {
    frames.forEach((frame) => disposeTree(frame));
    geometries.forEach((geometry) => geometry.dispose?.());
  }
}

// The host keeps its row: its mesh gains the edges of the imprint (a plain
// extrusion becomes an `isMesh3d` annotation, like under the « Crayon »).
async function writeImprint({ hostId, imprint, baseOffsetZ, metrics }) {
  const row = await db.annotations.get(hostId);
  if (!row || row.deletedAt) return false;
  const written = await writeMesh3dService({
    annotation: row,
    mesh: imprint,
    baseOffsetZ,
    metrics,
  });
  return Boolean(written);
}

// The larger piece replaces the host's geometry, the other one becomes a new
// annotation carrying the host's fields.
async function writeCut({ hostId, meshes, metrics }) {
  const row = await db.annotations.get(hostId);
  if (!row || row.deletedAt) return false;

  const storage = buildMesh3dStorage({
    mesh: meshes[1],
    baseOffsetZ: 0,
    metrics,
    baseMapId: row.baseMapId,
    projectId: row.projectId,
    listingId: row.listingId,
  });
  if (!storage) return false;

  const kept = await writeMesh3dService({
    annotation: row,
    mesh: meshes[0],
    baseOffsetZ: 0,
    metrics,
  });
  if (!kept) return false;
  // « Réinitialiser » would bring the whole original back over the other
  // piece: a cut piece has no reset.
  if (kept.mesh3dSource) {
    await db.annotations.update(hostId, { mesh3dSource: undefined });
  }

  const { pointRows, ...fields } = storage;
  await withoutUndo(() => db.points.bulkAdd(pointRows));
  const props = getSplitPieceProps(kept);
  delete props.mesh3dSource;
  const piece = {
    ...props,
    id: nanoid(),
    type: "POLYGON",
    isMesh3d: true,
    height: 0,
    ...fields,
  };
  await db.annotations.add(piece);
  if (piece.listingId) {
    const listing = await db.listings.get(piece.listingId);
    if (listing?.sortedAnnotationIds) {
      await db.listings.update(piece.listingId, {
        sortedAnnotationIds: [...listing.sortedAnnotationIds, piece.id],
      });
    }
  }

  // Painted parts (« Pinceau ») follow their piece.
  try {
    await copyMeshPaintsForSplit({
      sourceHostId: hostId,
      newHostIds: [piece.id],
      metrics,
    });
  } catch (error) {
    console.warn(
      "[cutAnnotationsByAnnotationService] mesh paints not distributed",
      error
    );
  }
  return true;
}
