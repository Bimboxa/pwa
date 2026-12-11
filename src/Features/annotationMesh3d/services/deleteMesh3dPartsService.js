import {
  deleteMesh3dFaces,
  mergeMesh3dFacesAtEdge,
} from "../utils/editMesh3dParts";
import { hasCarvedSolid } from "Features/threedEditor/js/utilsAnnotationsManager/getSolidMeshFromObject3D";

import { MESH3D_EDGE_PART, MESH3D_FACE_PART } from "../utils/mesh3dPartIds";
import remapMesh3dParts from "../utils/remapMesh3dParts";
import getDisplayedMesh3d from "./getDisplayedMesh3d";
import getEditableMesh3d from "./getEditableMesh3d";
import loadStoredMesh3d from "./loadStoredMesh3d";
import writeMesh3dService from "./writeMesh3dService";

// Deletes the selected parts of an annotation mesh.
//
// - faces: removed from the mesh, which stays open where they were;
// - an edge (only when no face is selected): dissolved, the two coplanar
//   faces it separates become one again — the reverse of a drawn line. An
//   edge between two planes holds the solid together and is left alone.
//
// A REGULAR annotation (parts selected on its displayed object, see
// getDisplayedMesh3d) is converted first: the parts are re-located on the
// un-shrunk conversion, and the annotation is stored as a mesh — an open
// surface (a PX polyline wall) included (allowOpen), and so is a surface
// whose inner zones carry heights (allowRaisedInnerLines: the displayed
// steps are frozen in the mesh). `editor` (the active 3D
// editor) is only needed for that case.
//
// parts: parsed part ids (parseMesh3dPartId). Returns
//   { ok: true } | { ok: false, reason: "LAST_FACE" | "EDGE_NOT_MERGEABLE" |
//   "NOT_FOUND" | "CARVED" }.
// "CARVED": the mesh's displayed object was carved live by a subtraction
// (display-only, see getEditableMesh3d) — the stored faces the parts point
// at are not the ones on screen.
// The part selection is cleared on success (writeMesh3dService): the write
// renumbers the mesh.
export default async function deleteMesh3dPartsService({
  annotationId,
  parts,
  dispatch,
  editor,
}) {
  let ctx = await loadStoredMesh3d(annotationId);
  if (ctx && editor) {
    const object =
      editor.sceneManager?.annotationsManager?.annotationsObjectsMap?.[
        annotationId
      ];
    if (object?.userData?.isAnnotationMesh3d && hasCarvedSolid(object)) {
      return { ok: false, reason: "CARVED" };
    }
  }
  if (!ctx && editor && parts?.length) {
    // Read the displayed mesh BEFORE getEditableMesh3d rebuilds the object.
    const displayed = getDisplayedMesh3d(editor, annotationId);
    const editable = displayed
      ? await getEditableMesh3d({
          editor,
          annotationId,
          allowOpen: true,
          allowRaisedInnerLines: true,
        })
      : null;
    if (editable?.isConversion) {
      ctx = editable;
      parts = remapMesh3dParts(displayed.mesh, editable.mesh, parts);
    }
  }
  if (!ctx || !parts?.length) return { ok: false, reason: "NOT_FOUND" };

  const faceIndices = parts
    .filter((part) => part.partType === MESH3D_FACE_PART)
    .map((part) => part.faceIndex)
    .filter((i) => ctx.mesh.faces[i]);
  const edges = parts.filter((part) => part.partType === MESH3D_EDGE_PART);

  let mesh = null;
  if (faceIndices.length) {
    mesh = deleteMesh3dFaces(ctx.mesh, faceIndices);
    if (!mesh) return { ok: false, reason: "LAST_FACE" };
  } else if (edges.length) {
    // One edge at a time: each merge renumbers the mesh, so the next edge is
    // looked up again by the POSITIONS of its two vertices.
    mesh = ctx.mesh;
    let merged = 0;
    for (const edge of edges) {
      const pa = ctx.mesh.vertices[edge.a];
      const pb = ctx.mesh.vertices[edge.b];
      if (!pa || !pb) continue;
      const find = (p) =>
        mesh.vertices.findIndex(
          (q) =>
            Math.abs(q.x - p.x) < 1e-9 &&
            Math.abs(q.y - p.y) < 1e-9 &&
            Math.abs(q.z - p.z) < 1e-9
        );
      const a = find(pa);
      const b = find(pb);
      if (a < 0 || b < 0) continue; // already gone with a previous merge
      const next = mergeMesh3dFacesAtEdge(mesh, a, b);
      if (!next) continue;
      mesh = next;
      merged++;
    }
    if (!merged) return { ok: false, reason: "EDGE_NOT_MERGEABLE" };
  } else {
    return { ok: false, reason: "NOT_FOUND" };
  }

  const written = await writeMesh3dService({
    annotation: ctx.annotation,
    mesh,
    baseOffsetZ: ctx.baseOffsetZ,
    metrics: ctx.metrics,
    dispatch,
  });
  if (!written) return { ok: false, reason: "NOT_FOUND" };
  return { ok: true };
}
