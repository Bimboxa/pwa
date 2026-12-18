import { Matrix4, Object3D, Vector3 } from "three";

import isAnnotationConvertibleToMesh3d from "Features/annotationMesh3d/utils/isAnnotationConvertibleToMesh3d";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";

import getCarriedAnnotationRoot from "./getCarriedAnnotationRoot";

// Rotation axis of the 3D « Tourner » tool
// (threedEditor.rotateAnnotationMode.axisDirection).
//
// "NORMAL": the normal of the annotation's base map (local +Z) — the
// rotation stays in the plan, written as 2D points.
// "Z": the vertical (world up). On a horizontal base map it IS the normal:
// same path as "NORMAL". On a vertical / sloped base map the annotation
// leaves its plan: the grab then carries an `axisFrame`, the live pose turns
// the whole root (applyAxisRotationToPose) and the commit freezes the
// annotation into a mesh (commitAnnotationsAxisRotationFrom3d).
export const ROTATE_AXIS_Z = "Z";
export const ROTATE_AXIS_NORMAL = "NORMAL";

// Three.js world up = the user's Z axis (getUserAxesWorldDirections).
const WORLD_UP = new Vector3(0, 1, 0);
const PARALLEL_EPS = 1e-6;

function isBaseMapHorizontal(group) {
  group.updateWorldMatrix(true, false);
  const normal = new Vector3(0, 0, 1).transformDirection(group.matrixWorld);
  return 1 - Math.abs(normal.dot(WORLD_UP)) < PARALLEL_EPS;
}

// Annotations a rotation off their plan can be written for: a mesh already,
// or a solid the mesh conversion accepts (getEditableMesh3d has the last
// word at the commit).
export function canRotateAnnotationOffPlan(annotation) {
  return Boolean(
    annotation?.isMesh3d ||
    isAnnotationConvertibleToMesh3d(annotation, {
      allowRaisedInnerLines: true,
    })
  );
}

// Sets the bearing frame of a rotate grab for `axisDirection`:
//   grab.axisFrame    Object3D at the pivot whose local +Z is the vertical
//                     and local X the user X axis — or null when the
//                     rotation happens about the base map normal (bearings
//                     then live in the base map group's local frame);
//   grab.bearingPivot the pivot in that bearing frame.
// A cut line always turns about its base map normal.
// Returns false when the vertical axis is asked for annotations that cannot
// leave their plan (the grab is left on the base map normal).
export function setRotateGrabAxis(grab, { group, axisDirection, yawDeg }) {
  grab.axisFrame = null;
  grab.bearingPivot = grab.pivotLocal;
  if (
    axisDirection !== ROTATE_AXIS_Z ||
    grab.isCutLine ||
    !group ||
    isBaseMapHorizontal(group)
  ) {
    return true;
  }
  if (!(grab.carriedAnnotations ?? []).every(canRotateAnnotationOffPlan)) {
    return false;
  }
  const ex = getUserAxesWorldDirections(yawDeg)[0].dir.clone().normalize();
  const ey = new Vector3().crossVectors(WORLD_UP, ex);
  const frame = new Object3D();
  frame.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(ex, ey, WORLD_UP)
  );
  frame.position.copy(grab.pivot);
  frame.updateMatrixWorld(true);
  grab.axisFrame = frame;
  grab.bearingPivot = { x: 0, y: 0, z: 0 };
  return true;
}

// The frame the bearings of a rotate grab are measured in (its XY plane is
// the rotation plane): the axis frame, else the base map group.
export function getRotateBearingFrame(editor, grab) {
  if (grab.axisFrame) return grab.axisFrame;
  const group = editor?.sceneManager?.imagesManager?.getGroup(grab.baseMapId);
  if (group) group.updateWorldMatrix(true, false);
  return group ?? null;
}

// Rotation of `phi` (rad) about the vertical through `pivot` (world),
// expressed in the LOCAL frame of `parent` (the base map group the carried
// roots and the stored meshes live in).
export function getAxisRotationLocalMatrix(parent, pivot, phi) {
  parent.updateWorldMatrix(true, false);
  const world = new Matrix4()
    .makeTranslation(pivot.x, pivot.y, pivot.z)
    .multiply(new Matrix4().makeRotationAxis(WORLD_UP, phi))
    .multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  return new Matrix4()
    .copy(parent.matrixWorld)
    .invert()
    .multiply(world)
    .multiply(parent.matrixWorld);
}

// Poses `object` at its start pose ({position, quaternion, scale}, local)
// carried by `localMatrix`.
export function applyAxisRotationToPose(object, start, localMatrix) {
  new Matrix4()
    .compose(start.position, start.quaternion, start.scale)
    .premultiply(localMatrix)
    .decompose(object.position, object.quaternion, object.scale);
}

// Poses the carried roots of a grab turned by `phi` about the vertical
// through grab.pivot. Does not render.
export function poseRootsAroundAxis(editor, grab, phi) {
  for (const id of grab.annotationIds) {
    const root = getCarriedAnnotationRoot(editor, id);
    const start = grab.rootStartPoses.get(id);
    if (!root?.parent || !start?.quaternion) continue;
    applyAxisRotationToPose(
      root,
      start,
      getAxisRotationLocalMatrix(root.parent, grab.pivot, phi)
    );
  }
}
