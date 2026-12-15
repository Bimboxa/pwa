import { Box3, Matrix4, Vector3 } from "three";

import {
  setMoveAnnotationModeActive,
  setMoveAnnotationCarriedIds,
  setMoveAnnotationCopyBuffer,
  setMoveAnnotationRepeat,
} from "Features/threedEditor/threedEditorSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";

import buildMoveAnnotationGrab from "./buildMoveAnnotationGrab";
import { buildCopyGhosts, poseCopyGhosts } from "./moveCopyGhostsThreed";
import {
  getMoveAnnotationGrab,
  replayMoveOverlay,
} from "./moveAnnotationSessionStore";
import getCarriedAnnotationRoot from "../utils/getCarriedAnnotationRoot";
import { isTransformable3dType } from "../utils/annotationTransformTypes";

const ZERO_DELTA = { x: 0, y: 0, z: 0 };

// One copy per click (total of 2, the original included).
const PASTE_COPY_BUFFER = "*2";

// The point the pasted copies are held by: the centre of the carried
// objects on their base map, at their lowest level above it (bounding box
// in the base map group's LOCAL metre frame) — world space. Null when the
// objects have no geometry yet.
function getPasteAnchorWorld(group, roots) {
  group.updateWorldMatrix(true, true);
  const worldToLocal = new Matrix4().copy(group.matrixWorld).invert();
  const box = new Box3();
  const meshBox = new Box3();
  const matrix = new Matrix4();
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse((child) => {
      const geometry = child.geometry;
      if (!geometry || child.isSprite || child.visible === false) return;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
      matrix.multiplyMatrices(worldToLocal, child.matrixWorld);
      box.union(meshBox.copy(geometry.boundingBox).applyMatrix4(matrix));
    });
  }
  if (box.isEmpty()) return null;
  const anchorLocal = new Vector3(
    (box.min.x + box.max.x) / 2,
    (box.min.y + box.max.y) / 2,
    box.min.z
  );
  return group.localToWorld(anchorLocal);
}

// Ctrl/Cmd+C in the 3D editor (Dessin module): the selected annotations are
// picked up as a copy that follows the cursor — the « Déplacer » tool with
// a grab made for the user (held by the centre of the selection, see
// getPasteAnchorWorld), one copy per click (`*2`) and « Recommencer à chaque
// clic » on, so each click drops a copy until Escape. The grab is marked
// `isPaste`: it always writes at least one copy (the originals never move,
// getGrabCopyCount) and Escape leaves the tool at once. The typed buffer of
// the tool applies: `*4` drops 3 copies per click, `1.5*4` at a 1.50 m pitch.
// Returns true when the copy is in hand.
export default function startCopyPasteThreedService({
  editor,
  store,
  dispatch,
  annotations,
}) {
  if (getMoveAnnotationGrab()) return false;

  const selectedIds = (store.getState().selection.selectedItems ?? [])
    .filter((i) => i.type === "NODE" && i.nodeType === "ANNOTATION")
    .map((i) => i.nodeId ?? i.id);
  const uniqueIds = [...new Set(selectedIds)];
  if (!uniqueIds.length) return false;

  // Carried: the copiable annotations of the selection that share the base
  // map of the first one.
  const selected = uniqueIds
    .filter((id) => !isForeignFootprintId(id))
    .map((id) => (annotations ?? []).find((a) => a.id === id))
    .filter(Boolean);
  const copiable = selected.filter((a) =>
    isTransformable3dType("MOVE", a.type)
  );
  if (!copiable.length) {
    dispatch(
      setToaster({
        message: "Ce type d'annotation ne peut pas être copié en 3D",
        severity: "warning",
      })
    );
    return false;
  }
  const baseMapId = copiable[0].baseMapId;
  const carried = copiable.filter((a) => a.baseMapId === baseMapId);
  const excludedCount = uniqueIds.length - carried.length;

  const group = editor?.sceneManager?.imagesManager?.getGroup(baseMapId);
  const roots = carried
    .map((a) => getCarriedAnnotationRoot(editor, a.id))
    .filter(Boolean);
  const anchorWorld =
    group && roots.length ? getPasteAnchorWorld(group, roots) : null;
  if (!anchorWorld) {
    dispatch(
      setToaster({
        message: "Copie impossible : annotation non affichée en 3D",
        severity: "warning",
      })
    );
    return false;
  }

  // Arms the tool (mutually exclusive with the other 3D tool modes; resets
  // its buffer and options), then installs the grab.
  dispatch(setMoveAnnotationModeActive(true));
  const carriedIds = buildMoveAnnotationGrab({
    editor,
    annotationIds: carried.map((a) => a.id),
    baseMapId,
    group,
    snapPosition: anchorWorld,
    copyBuffer: PASTE_COPY_BUFFER,
    annotations,
  });
  const grab = getMoveAnnotationGrab();
  if (!carriedIds.length || !grab) {
    dispatch(setMoveAnnotationModeActive(false));
    return false;
  }
  grab.isPaste = true;
  dispatch(setMoveAnnotationCarriedIds(carriedIds));
  dispatch(setMoveAnnotationCopyBuffer(PASTE_COPY_BUFFER));
  dispatch(setMoveAnnotationRepeat(true));

  buildCopyGhosts(editor, grab, grab.carriedAnnotations);
  poseCopyGhosts(grab, ZERO_DELTA);
  editor?.renderScene?.();
  replayMoveOverlay();

  if (excludedCount > 0) {
    dispatch(
      setToaster({
        message: `${excludedCount} annotation(s) non copiée(s) : type non pris en charge ou autre fond de plan`,
        severity: "warning",
      })
    );
  }
  return true;
}
