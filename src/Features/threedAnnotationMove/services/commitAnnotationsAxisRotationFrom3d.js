import { nanoid } from "@reduxjs/toolkit";
import { Vector3 } from "three";

import db from "App/db/db";
import { withoutUndo, withUndoGroup } from "App/db/undoManager";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { clearItemPartSelection } from "Features/selection/selectionSlice";
import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

import { createAutoNumberLabelAllocator } from "Features/annotations/services/getNextAutoNumberLabelAsync";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import getEditableMesh3d from "Features/annotationMesh3d/services/getEditableMesh3d";
import writeMesh3dService, {
  buildMesh3dWritePatch,
} from "Features/annotationMesh3d/services/writeMesh3dService";

import { restoreCarriedRootPoses } from "../utils/getCarriedAnnotationRoot";
import {
  getAxisRotationLocalMatrix,
  poseRootsAroundAxis,
} from "../utils/rotateAxisFrame";

// Write-back of a 3D « Tourner » about the VERTICAL when that axis is not
// the normal of the annotations' base map (grab.axisFrame — see
// utils/rotateAxisFrame): the turned annotation leaves its plan, which its
// 2D points cannot describe, so it is FROZEN into a mesh (`isMesh3d`, like
// after a push/pull). It keeps its id, template and listing; its parametric
// geometry is kept in `mesh3dSource` (« Réinitialiser »).
//
// grab: { annotationIds, rootStartPoses, pivot (world Vector3) }.
// phi (rad, about world up): the rotation of the annotations, or — with
// `count` > 0 (« copie multiple ») — the step of the copies: the originals
// stay, copy i is a NEW mesh annotation turned by i × phi.
//
// Not carried (out of scope of a frozen mesh): glued openings and painted
// parts of the hosts. A copy keeps the `mesh3dSource` of its source (its
// « Réinitialiser » rebuilds the source's original geometry, in place).
//
// One undo step. Returns { writtenIds, newAnnotationIds, refusedIds }
// (refused: not convertible into a mesh — left untouched).
export default async function commitAnnotationsAxisRotationFrom3d({
  editor,
  grab,
  phi,
  count = 0,
  activeLayerId,
  dispatch,
}) {
  const result = { writtenIds: [], newAnnotationIds: [], refusedIds: [] };
  const copies = Math.max(0, Math.floor(Number(count) || 0));

  // The conversion reads the LIVE objects: back to their start poses first.
  restoreCarriedRootPoses(editor, grab);
  const editables = [];
  for (const annotationId of grab.annotationIds) {
    const editable = await getEditableMesh3d({
      editor,
      annotationId,
      allowOpen: true,
      allowRaisedInnerLines: true,
    });
    if (editable) editables.push(editable);
    else result.refusedIds.push(annotationId);
  }
  // No copies: the turned roots stand for the written meshes until the
  // rebuild swaps them (no visual jump).
  if (!copies) poseRootsAroundAxis(editor, grab, phi);

  if (!editables.length) return result;

  if (!copies) {
    await withUndoGroup(async () => {
      for (const editable of editables) {
        const written = await writeMesh3dService({
          annotation: editable.annotation,
          mesh: rotateLocalMesh(editable, grab.pivot, phi),
          baseOffsetZ: editable.baseOffsetZ,
          metrics: editable.metrics,
        });
        if (written) result.writtenIds.push(editable.annotation.id);
        else result.refusedIds.push(editable.annotation.id);
      }
    });
  } else {
    const allocateAutoLabel = createAutoNumberLabelAllocator();
    const newRows = [];
    const newPoints = [];
    const sourceIdOfNew = [];
    for (let i = 1; i <= copies; i++) {
      for (const editable of editables) {
        const source = editable.annotation;
        const write = await buildMesh3dWritePatch({
          annotation: source,
          mesh: rotateLocalMesh(editable, grab.pivot, phi * i),
          baseOffsetZ: editable.baseOffsetZ,
          metrics: editable.metrics,
        });
        if (!write) continue;
        // Audit fields are re-stamped by the db hooks; meshLines (absolute
        // coords) would sit on the source.
        const row = { ...source, id: nanoid() };
        delete row.createdAt;
        delete row.updatedAt;
        delete row.createdByUserIdMaster;
        delete row.meshLines;
        for (const [key, value] of Object.entries(write.patch)) {
          if (value === undefined) delete row[key];
          else row[key] = value;
        }
        if (activeLayerId) row.layerId = activeLayerId;
        const autoLabel = await allocateAutoLabel({
          listingId: row.listingId,
          annotationTemplateId: row.annotationTemplateId,
        });
        if (autoLabel) row.label = autoLabel;
        newRows.push(row);
        newPoints.push(...write.pointRows);
        sourceIdOfNew.push(source.id);
      }
    }
    if (newRows.length) {
      // Mapping-category rows of the sources, re-keyed per copy (same as
      // createTransformedAnnotationCopiesService).
      const sourceMappingRows = await db.relAnnotationMappingCategory
        .where("annotationId")
        .anyOf(editables.map((editable) => editable.annotation.id))
        .toArray();
      const newMappingRows = [];
      newRows.forEach((row, index) => {
        for (const rel of sourceMappingRows) {
          if (rel.annotationId !== sourceIdOfNew[index]) continue;
          newMappingRows.push({ ...rel, id: nanoid(), annotationId: row.id });
        }
      });
      await withUndoGroup(async () => {
        // Projection points outside the undo stack: the annotation rows are
        // the undo step (same rule as writeMesh3dService).
        await withoutUndo(() => db.points.bulkAdd(newPoints));
        await db.transaction(
          "rw",
          [db.annotations, db.relAnnotationMappingCategory],
          async () => {
            await db.annotations.bulkAdd(newRows);
            if (newMappingRows.length)
              await db.relAnnotationMappingCategory.bulkAdd(newMappingRows);
          }
        );
      });
      result.newAnnotationIds = newRows.map((row) => row.id);
    }
  }

  dispatch(triggerAnnotationsUpdate());
  dispatch(bumpSnapIndexEpoch());
  // Faces and vertices were renumbered by the write.
  result.writtenIds.forEach((id) => dispatch(clearItemPartSelection(id)));
  if (result.newAnnotationIds.length) {
    requestSubtractOnContactSync(result.newAnnotationIds);
  }
  return result;
}

// The LOCAL mesh of an editable annotation (z relative to baseOffsetZ)
// turned by `phi` about the vertical through `pivot` (world).
function rotateLocalMesh({ mesh, baseMapGroup, baseOffsetZ }, pivot, phi) {
  const matrix = getAxisRotationLocalMatrix(baseMapGroup, pivot, phi);
  const v = new Vector3();
  return {
    ...mesh,
    vertices: mesh.vertices.map((vertex) => {
      v.set(vertex.x, vertex.y, vertex.z + baseOffsetZ).applyMatrix4(matrix);
      return { x: v.x, y: v.y, z: v.z - baseOffsetZ };
    }),
  };
}
