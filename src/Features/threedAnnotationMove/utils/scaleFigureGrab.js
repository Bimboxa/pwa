import { Plane, Vector3 } from "three";

import { buildIndex } from "Features/threedDrawing/hooks/useVertexSnap";
import { scaleDeltaToLength } from "Features/annotationTransform/utils/copyBuffer";

import { setMoveAnnotationGrab } from "../services/moveAnnotationSessionStore";

// The scale figure (« Personnage » command, Features/scaleFigure —
// threedEditor/js/ScaleFigureManager) carried by the 3D « Déplacer » tool.
// It is no annotation: a view helper posed in WORLD metres, whose position
// lives in the scaleFigure slice (nothing written to the database). Its grab
// reuses the session store of the tool with `isScaleFigure: true` and no
// carried annotation, so the snaps / Shift lock / typed distance of the tool
// apply as they are; copies are refused.

const UP = new Vector3(0, 1, 0);
const ZERO_DELTA = { x: 0, y: 0, z: 0 };

const getManager = (editor) => editor?.sceneManager?.scaleFigureManager ?? null;

// Grab-phase snap on the figure: the cursor anywhere on its card grabs it by
// its feet. `raycaster` is set from the cursor here.
// Returns { position: Vector3 (feet, world), kind: "VERTEX",
// isScaleFigure: true } or null.
export function findScaleFigureGrabSnap(editor, mouseNdc, camera, raycaster) {
  const manager = getManager(editor);
  if (!manager?.isShown()) return null;
  raycaster.setFromCamera(mouseNdc, camera);
  if (!manager.intersectRay(raycaster)) return null;
  return {
    position: manager.getPosition(),
    kind: "VERTEX",
    isScaleFigure: true,
  };
}

// Grab-phase snap forced on the figure while it is the selection: whatever
// is under the cursor, the tool carries it (the snap circle sits on its
// feet). Null when the figure is hidden.
export function getScaleFigureFeetSnap(editor) {
  const manager = getManager(editor);
  if (!manager?.isShown()) return null;
  return {
    position: manager.getPosition(),
    kind: "VERTEX",
    isScaleFigure: true,
  };
}

// Installs the grab of the figure (moveAnnotationSessionStore). The figure is
// in no snap index, so the whole scene is a drop target.
// Returns true when grabbed.
export function buildScaleFigureGrab({ editor, copyBuffer = "" }) {
  const manager = getManager(editor);
  const start = manager?.getPosition();
  if (!start) return false;
  const { verts: targetVerts, adjacency: targetAdjacency } = buildIndex(
    editor?.sceneManager?.scene
  );
  setMoveAnnotationGrab({
    isScaleFigure: true,
    baseMapId: null,
    annotationIds: [],
    startWorld: start.clone(),
    figureStartPosition: start.clone(),
    isRevolutionAxis: false,
    isCutLine: false,
    followers: null,
    rootStartPoses: new Map(),
    targetVerts,
    targetAdjacency,
    copyBuffer,
    ghosts: [],
    carriedAnnotations: [],
    lastDelta: ZERO_DELTA,
  });
  return true;
}

// Free (unsnapped) drop point of a carried figure: it slides on the
// horizontal plane through its feet (it keeps its altitude). Null when the
// view is level with that plane.
export function intersectScaleFigureGround(grab, raycaster, target) {
  const plane = new Plane().setFromNormalAndCoplanarPoint(UP, grab.startWorld);
  return raycaster.ray.intersectPlane(plane, target);
}

// World delta bringing the feet onto `targetWorld`; options.lengthM: typed
// distance (the target only gives the direction). Returns {x, y, z}.
export function computeScaleFigureDelta(grab, targetWorld, options = {}) {
  const delta = {
    x: targetWorld.x - grab.startWorld.x,
    y: targetWorld.y - grab.startWorld.y,
    z: targetWorld.z - grab.startWorld.z,
  };
  return options.lengthM > 0
    ? scaleDeltaToLength(delta, options.lengthM)
    : delta;
}

// World position [x, y, z] of the feet for a delta of the grab.
export function getScaleFigurePositionAtDelta(grab, delta) {
  const start = grab.figureStartPosition;
  return [start.x + delta.x, start.y + delta.y, start.z + delta.z];
}

// Poses the figure at its grab-time position + `delta`. Does not render.
export function poseScaleFigure(editor, grab, delta) {
  getManager(editor)?.setPosition(getScaleFigurePositionAtDelta(grab, delta));
}

// Puts the figure back where it was grabbed (Escape / mode exit). Does not
// render.
export function restoreScaleFigure(editor, grab) {
  if (!grab?.isScaleFigure) return;
  poseScaleFigure(editor, grab, ZERO_DELTA);
}
