import { Vector3 } from "three";

import db from "App/db/db";

import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import { hasCarvedSolid } from "Features/threedEditor/js/utilsAnnotationsManager/getSolidMeshFromObject3D";
import getAnnotationVerticalLift from "Features/threedEditor/js/utilsAnnotationsManager/getAnnotationVerticalLift";
import ensureUnshrunkHostObject from "Features/meshPaint/services/ensureUnshrunkHostObject";

import isAnnotationConvertibleToMesh3d from "../utils/isAnnotationConvertibleToMesh3d";
import getMesh3dSolidPart from "../utils/getMesh3dSolidPart";
import { isMesh3dOriented } from "../utils/isMesh3dClosed";
import { mesh3dToLocal } from "../utils/mesh3dFrame";
import convertObject3DToMesh3d from "./convertObject3DToMesh3d";

// Everything a 3D tool needs to edit the mesh of an annotation:
//
//   {
//     annotation,    // db row
//     mesh,          // LOCAL mesh, z relative to baseOffsetZ
//     baseOffsetZ,   // altitude the local z is measured from
//     metrics,       // base map render metrics (normalized <-> local)
//     baseMapGroup,  // three.js group of the base map (local <-> world)
//     isConversion,  // true when the annotation is not an isMesh3d one YET
//     isShrunk,      // the conversion read a SHRUNK object (unshrink: false)
//   }
//
// An isMesh3d annotation returns its stored mesh — unless its displayed
// object was carved live by a subtraction (hasCarvedSolid: the CSG collapsed
// its face meshes, so no displayed face maps to a stored one): null, the
// host is read-only (its faces stay selectable, see getDisplayedMesh3d)
// until « Soustraire définitivement » writes the carved mesh. A regular annotation is converted IN MEMORY from its live 3D
// object — nothing is written until the tool commits through
// writeMesh3dService. Null when not editable.
//
// unshrink (default true): the conversion reads the FINAL, un-shrunk object
// (ensureUnshrunkHostObject: the « Réduire le crénelage » inset must never
// be baked into a written mesh): a shrunk host is exempted for the session
// and rebuilt first, so the converted faces may sit up to 10 mm away from a
// point picked on the displayed object — callers locate faces from such
// points with locateFaceNearHit, not locatePathOnMesh3d. Only the path that
// really writes asks for it; a probe (which face, is there a dig sheet,
// which candidate the path cuts) passes false and reads the displayed
// object as is (`isShrunk`), so a host the tool never touches keeps its
// shrink.
//
// allowOpen (default false): a regular annotation whose solid is an OPEN
// surface of several faces (a PX polyline wall extruded by « Extruder »: one
// zero-thickness quad per segment) is converted too, provided its faces are
// consistently oriented (isMesh3dOriented) — the face cut and the part
// deletion opt in, the tools that need a solid (merge, push/pull) keep the
// default and get null for it.
//
// allowInlineExtrusion (default false): the swept sheet of a POLYLINE with an
// inline profile is converted too (isAnnotationConvertibleToMesh3d) — the
// « Crayon » opts in, with allowOpen (the sheet is an open surface).
//
// allowRaisedInnerLines (default false): a surface whose inner lines carry
// heights (a raised inner point, a « Décaissé » zone) is converted too — the
// part deletion opts in: the displayed steps and risers are frozen in the
// mesh, the parametric heights are kept in mesh3dSource (« Réinitialiser »).
export default async function getEditableMesh3d({
  editor,
  annotationId,
  unshrink = true,
  allowOpen = false,
  allowInlineExtrusion = false,
  allowRaisedInnerLines = false,
}) {
  const sceneManager = editor?.sceneManager;
  const annotation = await db.annotations.get(annotationId);
  if (!sceneManager || !annotation || annotation.deletedAt) return null;

  const baseMap =
    sceneManager.imagesManager?.baseMapsMap?.[annotation.baseMapId];
  const metrics = getBaseMapForRender(baseMap);
  const baseMapGroup = sceneManager.imagesManager?.getGroup?.(
    annotation.baseMapId
  );
  if (!metrics || !baseMapGroup) return null;

  if (annotation.isMesh3d) {
    const object =
      sceneManager.annotationsManager?.annotationsObjectsMap?.[annotationId];
    if (object?.userData?.isAnnotationMesh3d && hasCarvedSolid(object)) {
      return null;
    }
    const mesh = mesh3dToLocal(annotation.mesh3d, metrics);
    if (!mesh.faces.length) return null;
    return {
      annotation,
      mesh,
      // The displayed mesh sits at the render lift: offsetZ plus, while the
      // anti-aliasing toggle is on, the template « Delta offset 3D ».
      baseOffsetZ: getAnnotationVerticalLift(
        annotation,
        sceneManager.annotationsManager?.getBuildOptions?.()
      ),
      metrics,
      baseMapGroup,
      isConversion: false,
      isShrunk: false,
    };
  }

  if (
    !isAnnotationConvertibleToMesh3d(annotation, {
      allowInlineExtrusion,
      allowRaisedInnerLines,
    })
  ) {
    return null;
  }
  const ready = await ensureUnshrunkHostObject({
    editor,
    annotationId,
    exempt: unshrink,
  });
  const object =
    sceneManager.annotationsManager?.annotationsObjectsMap?.[annotationId];
  const mesh = convertObject3DToMesh3d(object, baseMapGroup, { allowOpen });
  // The sheets of zero-thickness zones hang on edges of the solid: they are
  // left out of the orientation check.
  if (!mesh || (allowOpen && !isMesh3dOriented(getMesh3dSolidPart(mesh)))) {
    return null;
  }
  return {
    annotation,
    mesh,
    baseOffsetZ: 0,
    metrics,
    baseMapGroup,
    isConversion: true,
    isShrunk: Boolean(ready?.shrunk),
  };
}

// World point -> LOCAL mesh coordinates of an editable mesh (and back). The
// rendered geometry sits baseOffsetZ above the mesh's own z.
export function worldToMesh3dLocal(point, { baseMapGroup, baseOffsetZ }) {
  const local = baseMapGroup.worldToLocal(
    new Vector3(point.x, point.y, point.z)
  );
  return {
    x: local.x,
    y: local.y,
    z: local.z - baseOffsetZ,
  };
}

export function mesh3dLocalToWorld(point, { baseMapGroup, baseOffsetZ }) {
  return baseMapGroup.localToWorld(
    new Vector3(point.x, point.y, point.z + baseOffsetZ)
  );
}
