import createAnnotationObject3D from "Features/threedEditor/js/utilsAnnotationsManager/createAnnotationObject3D";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import { BLOCK_CONTENT_FLAG } from "Features/threedEditor/js/utilsBlocksManager/blockFrame";
import {
  disposeObject,
  getCanvasResolution,
} from "Features/threedDrawing/utils/drawingOverlayLines";

import {
  getRotateCopyStepRatio,
  parseCopyCount,
  parseMoveLength,
} from "Features/annotationTransform/utils/copyBuffer";
import buildCutLineGhostObject from "Features/threedCutLines/js/buildCutLineGhostObject";
import {
  getCutLineObjects,
  subscribeCutLineObjects,
} from "Features/threedCutLines/services/cutLineObjectsStore";
import {
  applyAxisRotationToPose,
  getAxisRotationLocalMatrix,
} from "../utils/rotateAxisFrame";

// « Copie multiple » ghosts of the 3D « Déplacer » / « Tourner » tools: one
// fresh 3D object per (copy, carried annotation), built from the resolved
// annotation like
// the real objects (createAnnotationObject3D — never a clone of the real
// root: Object3D.copy serialises userData, which holds materials and dispose
// callbacks, and fat lines would leak their constructor defaults). The
// ghosts own their geometry and materials, so disposeObject is safe.
// A carried cut line (grab.isCutLine, Maillage module) is no
// AnnotationsManager object: its ghost is the rendered line's visible run
// (buildCutLineGhostObject).
//
// A ghost is a child of the base map group (local metre frame), posed from
// the carried root's grab-time pose: + i × delta (poseCopyGhosts, move) or
// turned by i × phi around the pivot (poseCopyGhostsRotated, rotate). Its
// userData is replaced by { isCopyGhost: true }: no nodeType, so picking
// ignores it and buildIndex skips it (useVertexSnap).
//
// grab.ghosts: [{ index, annotationId, object, start: Vector3, startRotZ }]
// The copy count comes from the grab's typed buffer: `copyBuffer`
// (`<distance>[*<copies>]`, move) or `angleBuffer` (`<angle>[*<copies>]`,
// rotate).

// How long the ghosts may stand in for the written copies after the drop
// before being dropped anyway (the rebuild normally lands well before).
const HOLD_FALLBACK_MS = 2500;

// A paste grab (Ctrl+C, startCopyPasteThreedService) always writes at least
// one copy: its originals never move, whatever is left of the typed buffer.
export function getGrabCopyCount(grab) {
  const count = parseCopyCount(grab?.copyBuffer ?? grab?.angleBuffer ?? "");
  return grab?.isPaste ? Math.max(count, 1) : count;
}

// Rotate grab with copies — angle (rad) of the 1st copy for a current angle
// `phi` (copy i sits at i × that step): `phi` itself (`*N`), or its share
// of the total sweep (`/N`, « répartition » — see getRotateCopyStepRatio).
export function getGrabRotateStepPhi(grab, phi) {
  return (
    phi * getRotateCopyStepRatio(grab?.angleBuffer ?? "", (phi * 180) / Math.PI)
  );
}

// Typed distance of the grab (metres), or null.
export function getGrabMoveLength(grab) {
  return parseMoveLength(grab?.copyBuffer ?? "");
}

// The content of a block instance ghost is made of clones sharing the
// geometries / materials of the block's prototypes (BlocksManager): taken
// out before the dispose, never disposed.
function disposeGhostObject(object) {
  const shared = [];
  object.traverse?.((child) => {
    if (child.userData?.[BLOCK_CONTENT_FLAG]) shared.push(child);
  });
  shared.forEach((child) => child.parent?.remove(child));
  disposeObject(object);
}

export function disposeCopyGhosts(grab) {
  if (!grab?.ghosts?.length) return;
  for (const ghost of grab.ghosts) {
    ghost.object.parent?.remove(ghost.object);
    disposeGhostObject(ghost.object);
  }
  grab.ghosts = [];
}

// Rebuilds the ghosts for the current copy count of the grab (annotations:
// the resolved list the tool holds). Disposes the previous set.
export function buildCopyGhosts(editor, grab, annotations) {
  disposeCopyGhosts(grab);
  const count = getGrabCopyCount(grab);
  if (!count) return;
  const imagesManager = editor?.sceneManager?.imagesManager;
  const group = imagesManager?.getGroup(grab.baseMapId);
  const metrics = getBaseMapForRender(
    imagesManager?.baseMapsMap?.[grab.baseMapId]
  );
  if (!group || !metrics) return;
  const resolution = getCanvasResolution(editor);

  const ghosts = [];
  for (let i = 1; i <= count; i++) {
    for (const annotationId of grab.annotationIds) {
      const startPose = grab.rootStartPoses.get(annotationId);
      const start = startPose?.position;
      const annotation = annotations?.find((a) => a.id === annotationId);
      if (!start || (!annotation && !grab.isCutLine)) continue;
      let object = null;
      try {
        object = grab.isCutLine
          ? buildCutLineGhostObject({
              annotationId,
              parentGroup: group,
              resolution,
              color: annotation?.strokeColor,
            })
          : createAnnotationObject3D(annotation, metrics, {
              resolution,
              // Async builders (OBJECT_3D: the GLB is parsed again for the
              // ghost): draw the ghost as soon as its model lands.
              onAsyncLoaded: () => editor?.renderScene?.(),
            });
      } catch (err) {
        console.warn("[threedAnnotationMove] copy ghost build failed", err);
      }
      if (!object) continue;
      // A block instance is an empty placeholder: filled like the real one.
      if (annotation?.type === "BLOCK_INSTANCE") {
        const content =
          editor?.sceneManager?.blocksManager?.createBlockContent?.(
            annotation.instanceOfBlockId
          );
        if (content) object.add(content);
      }
      object.userData = { isCopyGhost: true };
      const startRotZ = startPose.rotZ || 0;
      object.position.copy(start);
      object.rotation.z = startRotZ;
      group.add(object);
      ghosts.push({
        index: i,
        annotationId,
        object,
        start: start.clone(),
        startRotZ,
        // Full start pose (rotation about an axis off the plane's normal).
        startQuaternion: object.quaternion.clone(),
        startScale: object.scale.clone(),
      });
    }
  }
  grab.ghosts = ghosts;
}

// Poses every ghost at start + index × delta (local metres). Does not render.
export function poseCopyGhosts(grab, delta) {
  for (const ghost of grab?.ghosts ?? []) {
    ghost.object.position.set(
      ghost.start.x + delta.x * ghost.index,
      ghost.start.y + delta.y * ghost.index,
      ghost.start.z + delta.z * ghost.index
    );
  }
}

// Poses every ghost turned by index × the step of the current angle `phi`
// (rad — getGrabRotateStepPhi) about the base map plane's normal (local +Z)
// through grab.pivotLocal — same composition as applyRotateAnnotationsPose —
// or, when the grab turns about the vertical off that normal
// (grab.axisFrame, utils/rotateAxisFrame), about the vertical through
// grab.pivot. Does not render.
export function poseCopyGhostsRotated(grab, phi) {
  const pivot = grab?.pivotLocal;
  if (!pivot) return;
  const stepPhi = getGrabRotateStepPhi(grab, phi);
  for (const ghost of grab.ghosts ?? []) {
    const angle = stepPhi * ghost.index;
    if (grab.axisFrame) {
      // Axis Z off the plane's normal: the whole pose turns.
      applyAxisRotationToPose(
        ghost.object,
        {
          position: ghost.start,
          quaternion: ghost.startQuaternion,
          scale: ghost.startScale,
        },
        getAxisRotationLocalMatrix(ghost.object.parent, grab.pivot, angle)
      );
      continue;
    }
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dx = ghost.start.x - pivot.x;
    const dy = ghost.start.y - pivot.y;
    ghost.object.position.set(
      pivot.x + dx * cos - dy * sin,
      pivot.y + dx * sin + dy * cos,
      ghost.start.z
    );
    ghost.object.rotation.z = ghost.startRotZ + angle;
  }
}

// After the drop: the ghosts keep standing for the written copies until the
// AnnotationsManager has built them (annotation-ready notifications carry
// ARRAYS of ids), or the fallback delay. Takes the ghosts over from the grab.
// onReleased (optional) runs once the ghosts are released — the copies are
// built (or given up on): a surviving grab refreshes its drop targets.
// options.cutLines: the copies are cut lines — built by
// ThreedCutLineAnnotations, awaited on cutLineObjectsStore instead.
export function holdCopyGhostsUntilBuilt(
  editor,
  grab,
  newAnnotationIds,
  onReleased,
  options = {}
) {
  const ghosts = grab?.ghosts ?? [];
  grab.ghosts = [];
  if (!ghosts.length) return;
  const annotationsManager = editor?.sceneManager?.annotationsManager;
  const pending = new Set(newAnnotationIds ?? []);
  let released = false;
  let unsubscribe = null;
  let timer = null;

  const release = () => {
    if (released) return;
    released = true;
    unsubscribe?.();
    if (timer) clearTimeout(timer);
    for (const ghost of ghosts) {
      ghost.object.parent?.remove(ghost.object);
      disposeGhostObject(ghost.object);
    }
    onReleased?.();
    editor?.renderScene?.();
  };

  if (
    !pending.size ||
    (!options.cutLines && !annotationsManager?.subscribeAnnotationReady)
  ) {
    release();
    return;
  }
  const onReady = (ids) => {
    for (const id of ids) pending.delete(id);
    if (!pending.size) release();
  };
  unsubscribe = options.cutLines
    ? subscribeCutLineObjects(() =>
        onReady(getCutLineObjects().map((entry) => entry.annotationId))
      )
    : annotationsManager.subscribeAnnotationReady(onReady);
  timer = setTimeout(release, HOLD_FALLBACK_MS);
}
