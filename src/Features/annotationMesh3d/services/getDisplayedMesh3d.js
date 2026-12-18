import {
  getSolidMeshesFromObject3D,
  hasCarvedSolid,
} from "Features/threedEditor/js/utilsAnnotationsManager/getSolidMeshFromObject3D";

import isAnnotationConvertibleToMesh3d from "../utils/isAnnotationConvertibleToMesh3d";
import convertObject3DToMesh3d from "./convertObject3DToMesh3d";
import getDisplayedObject3dMesh from "./getDisplayedObject3dMesh";

// One conversion per 3D object AND per solid geometry: a rebuild replaces the
// object, but the live CSG carve (subtractAnnotationGeometries) swaps the
// geometry IN PLACE on the same solid mesh — the entry remembers the
// geometries it was converted from and is redone when they changed.
const cache = new WeakMap();

const getGeometryKey = (solids) =>
  solids.map((mesh) => mesh.geometry?.uuid ?? "").join("|");

// The faces / edges of a REGULAR annotation (not an isMesh3d one yet), read
// from its DISPLAYED 3D object: what lets a face of a plain extrusion be
// selected like a mesh face, without writing anything.
//
//   { mesh, baseMapGroup, baseOffsetZ: 0, object, carved, isMeshHost,
//     hasRaisedInnerLines }
//
// Same shape as getEditableMesh3d (worldToMesh3dLocal / mesh3dLocalToWorld
// take it), but synchronous and never rebuilding the object: the mesh is the
// display AS IT IS, shrink included. Its indices only hold while that object
// lives — the part selection is dropped when the geometry changes
// (useMesh3dPartsHighlight), and a write re-locates the parts on the
// un-shrunk conversion (deleteMesh3dPartsService).
//
// Null when the annotation is a mesh already and not carved (its faces are
// addressed on the stored mesh, through the face meshes) or is not
// convertible. A flat
// one-face sheet (a one-segment PX wall, a flat polygon: its only face IS
// the annotation) is returned too — the second click selects that face, the
// cut tools lock on it, the vertex offset tool addresses it — unless
// options.allowSingleFace is false: the double-click keeps its plan gesture
// on such sheets.
//
// Open meshes (a PX polyline wall: one zero-thickness quad per segment) are
// accepted here: their faces are selectable like any other; the writes take
// them only when they opt in (getEditableMesh3d allowOpen: the face cut, the
// part deletion).
//
// A CARVED host (a subtraction carved live by the CSG: `hasSubtraction` on
// its solid) is read through the carved-soup conversion (coplanar union per
// plane, buildMesh3dFromCarvedTriangles) — for DISPLAY only: its faces are
// selectable, « Déplacer » moves its point offsets, but no write converts it
// (getEditableMesh3d keeps refusing: « Soustraire définitivement » is the
// way to a mesh). `carved` is returned so the callers gate their writes.
//
// A host whose inner lines carry heights (a raised inner point, a « Décaissé »
// zone: innerLineFaces) is read too, `hasRaisedInnerLines`: the steps and
// risers of its displayed solid are selectable faces. Its heights are
// parametric, so only the part deletion converts it (getEditableMesh3d
// allowRaisedInnerLines); the other writes keep refusing.
//
// A MESH host carved live is read the same way: the CSG collapsed its face
// meshes into one solid (collapseMesh3dHost), so no displayed face maps to a
// stored one any more — its faces are those of the carved-soup conversion,
// selectable and never written (getEditableMesh3d refuses it). `isMeshHost`
// tells it apart from a regular carved host.
//
// An imported model (OBJECT_3D, a GLB) is read only with
// options.allowObject3d — the selection, its highlight and « Dupliquer »
// (getMesh3dPartsWorld) opt in: its planar facets are faces
// (getDisplayedObject3dMesh), `isObject3d` on the result. The tools that
// write a mesh (part deletion, face cut, vertex offset, merge) never opt in:
// a model has no mesh to convert to. Null too when the model is too dense
// (isDisplayedObject3dTooDense tells that case apart).
export default function getDisplayedMesh3d(
  editor,
  annotationId,
  { allowSingleFace = true, allowObject3d = false } = {}
) {
  const sceneManager = editor?.sceneManager;
  const annotationsManager = sceneManager?.annotationsManager;
  const object = annotationsManager?.annotationsObjectsMap?.[annotationId];
  if (!object) return null;
  if (object.userData?.annotationType === "OBJECT_3D") {
    if (!allowObject3d) return null;
    const context = getObject3dContext(sceneManager, annotationId, object);
    const mesh = context ? getDisplayedObject3dMesh(context).mesh : null;
    if (!mesh) return null;
    return {
      mesh,
      baseMapGroup: context.baseMapGroup,
      baseOffsetZ: 0,
      object,
      carved: false,
      isMeshHost: false,
      hasRaisedInnerLines: false,
      isObject3d: true,
    };
  }
  const isMeshHost = Boolean(object.userData?.isAnnotationMesh3d);
  const carved = hasCarvedSolid(object);
  if (isMeshHost && !carved) return null;

  const source = annotationsManager.getAnnotationSource?.(annotationId);
  let hasRaisedInnerLines = false;
  if (isMeshHost) {
    if (!source?.isMesh3d) return null;
  } else if (!isAnnotationConvertibleToMesh3d(source)) {
    if (
      !isAnnotationConvertibleToMesh3d(source, { allowRaisedInnerLines: true })
    ) {
      return null;
    }
    hasRaisedInnerLines = true;
  }
  const baseMapGroup = sceneManager.imagesManager?.getGroup?.(source.baseMapId);
  if (!baseMapGroup) return null;

  const solids = getSolidMeshesFromObject3D(object);
  const geometryKey = getGeometryKey(solids);
  let entry = cache.get(object);
  if (!entry || entry.geometryKey !== geometryKey) {
    entry = {
      geometryKey,
      mesh: convertObject3DToMesh3d(object, baseMapGroup, {
        allowOpen: true,
        carved,
      }),
    };
    cache.set(object, entry);
  }
  const { mesh } = entry;
  if (!mesh) return null;
  if (mesh.faces.length < 2 && !allowSingleFace) return null;
  return {
    mesh,
    baseMapGroup,
    baseOffsetZ: 0,
    object,
    carved,
    isMeshHost,
    hasRaisedInnerLines,
  };
}

// Base map frame of a displayed model (getDisplayedObject3dMesh input), null
// when its base map is not in the scene.
function getObject3dContext(sceneManager, annotationId, root) {
  const source =
    sceneManager.annotationsManager.getAnnotationSource?.(annotationId) ?? null;
  const baseMapId = root.userData?.baseMapId ?? source?.baseMapId ?? null;
  const imagesManager = sceneManager.imagesManager;
  const baseMapGroup = baseMapId ? imagesManager?.getGroup?.(baseMapId) : null;
  const baseMap = baseMapId ? imagesManager?.baseMapsMap?.[baseMapId] : null;
  if (!baseMapGroup || !baseMap) return null;
  return { root, baseMapGroup, source, baseMap };
}

// Whether a displayed model (OBJECT_3D) has too many triangles / facets for
// its faces to be selected — the click says so instead of doing nothing.
export function isDisplayedObject3dTooDense(editor, annotationId) {
  const sceneManager = editor?.sceneManager;
  const object =
    sceneManager?.annotationsManager?.annotationsObjectsMap?.[annotationId];
  if (object?.userData?.annotationType !== "OBJECT_3D") return false;
  const context = getObject3dContext(sceneManager, annotationId, object);
  return context ? getDisplayedObject3dMesh(context).tooDense : false;
}

// Geometry fingerprint of a displayed mesh (vertices to the mm + face loops):
// two objects with the same signature number their faces / edges alike.
export function getMesh3dSignature(mesh) {
  if (!mesh) return "";
  const mm = (value) => Math.round(value * 1000);
  const vertices = mesh.vertices
    .map((v) => `${mm(v.x)},${mm(v.y)},${mm(v.z)}`)
    .join(";");
  const faces = mesh.faces
    .map((face) =>
      [face.loop, ...(face.holes || [])].map((loop) => loop.join(",")).join("/")
    )
    .join(";");
  return `${vertices}|${faces}`;
}
