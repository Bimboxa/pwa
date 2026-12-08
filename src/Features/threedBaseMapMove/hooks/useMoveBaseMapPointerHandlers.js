import { useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  setMoveBaseMapModeActive,
  setMoveBaseMapCarriedId,
  bumpSnapIndexEpoch,
} from "Features/threedEditor/threedEditorSlice";
import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import { buildIndex } from "Features/threedDrawing/hooks/useVertexSnap";
import resolveBaseMapGroupFromSnap from "../utils/resolveBaseMapGroupFromSnap";
import findBaseMapGroupsAtVertex from "../utils/findBaseMapGroupsAtVertex";
import getBaseMapGroupNormal from "../utils/getBaseMapGroupNormal";
import syncRevolutionAxesFromVerticalBaseMapService from "Features/revolutionAxes/services/syncRevolutionAxesFromVerticalBaseMapService";
import resyncRevolutionAxisPlacementsService from "Features/elevation/services/resyncRevolutionAxisPlacementsService";
import {
  collectRevolutionFollowers,
  getRevolutionFollowerSubtrees,
  poseRevolutionFollowers,
  restoreRevolutionFollowers,
} from "Features/threedEditor/js/utilsAnnotationsManager/revolutionFollowers";
import db from "App/db/db";

import {
  getLastMoveSnap,
  getMoveGrab,
  setMoveGrab,
  clearMoveGrab,
} from "../services/moveBaseMapSessionStore";

// Mirrors useDrawingPointerHandlers.
const DRAG_THRESHOLD_PX = 4;

// Restores the carried group to its grab-time position (Escape / mode exit).
function restoreCarriedGroup() {
  const grab = getMoveGrab();
  if (!grab) return;
  const editor = getActiveThreedEditor();
  const group = editor?.sceneManager?.imagesManager?.getGroup(grab.baseMapId);
  if (group) group.position.copy(grab.groupStartPosition);
  restoreRevolutionFollowers(grab.followers);
  editor?.renderScene?.();
  clearMoveGrab();
}

// (Re)builds the target-only snap index of the in-progress move, excluding
// the whole carried subtree (and its revolution followers): the carried
// geometry must never screen the drop targets, and its live pose never enters
// the index, so the rebuild is safe mid-move. Called on discrete events only
// (grab click, snap index epoch) — never on pointer move. An index frozen at
// the grab click missed every object hidden at that time and shown again
// before the drop.
function refreshMoveTargetIndex(grab) {
  const editor = getActiveThreedEditor();
  const scene = editor?.sceneManager?.scene;
  const group = editor?.sceneManager?.imagesManager?.getGroup(grab.baseMapId);
  if (!scene || !group) return;
  const { verts, adjacency } = buildIndex(scene, {
    excludeSubtree: group,
    excludeSubtrees: getRevolutionFollowerSubtrees(grab.followers),
  });
  grab.targetVerts = verts;
  grab.targetAdjacency = adjacency;
}

// Wires click + key handlers for the "Déplacer" (move base map) mode:
// 1st snapped click grabs — resolves the base map owning the snapped mesh,
// records the grabbed point and the group's start position (the overlay then
// moves the whole group, image + annotations, with the cursor); 2nd click
// drops — persists the base map `position` so the grabbed point lands
// exactly on the drop point (translation only, rotation kept) — a Shift
// axis lock (overlay snap `kind: "AXIS"`) drops like any other snap. Esc cancels
// the in-progress move, or exits the mode when nothing is grabbed. A
// press-release pair that moved past DRAG_THRESHOLD_PX is a camera drag,
// not a click.
// Revolution axes: a base map tied to an axis (the plan hosting it, or an
// elevation posed by one of its placements) drags the rest of the family
// along while carried — the plan axis root and the sibling elevations
// (revolutionFollowers); the drop then persists through the regular
// reverse sync (elevation) or resync (plan).
// "Translater selon la normale" variant (`moveBaseMapMode.normalOnly`): the
// grab records the world normal of the base map plane (`grab.normal`); the
// overlay then projects every destination on that normal through the grabbed
// point, so the drop click designates a point of the FINAL plane and the
// base map only slides along its normal.
// `annotations`: the resolved list loaded in 3D (families resolution).
export default function useMoveBaseMapPointerHandlers({ annotations } = {}) {
  const dispatch = useDispatch();

  const active = useSelector((s) => s.threedEditor.moveBaseMapMode.active);
  const normalOnly = useSelector(
    (s) => s.threedEditor.moveBaseMapMode.normalOnly
  );

  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;

  // Selected base map — tie-break of an ambiguous grab vertex (shared by
  // annotations of several base maps). Ref so the handlers don't re-attach.
  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const selectedBaseMapIdRef = useRef(selectedBaseMapId);
  useEffect(() => {
    selectedBaseMapIdRef.current = selectedBaseMapId;
  }, [selectedBaseMapId]);

  // The scene's objects changed mid-move (an object shown / hidden, a
  // reload): resync the target-only index of the in-progress move.
  const snapIndexEpoch = useSelector(
    (s) => s.threedEditor.drawingMode.snapIndexEpoch
  );
  useEffect(() => {
    const grab = getMoveGrab();
    if (active && grab) refreshMoveTargetIndex(grab);
  }, [active, snapIndexEpoch]);

  useEffect(() => {
    if (!active) return;
    const editor = getActiveThreedEditor();
    const dom = editor?.sceneManager?.renderer?.domElement;
    if (!dom) return;

    let downPos = null;
    let isDragging = false;

    function onPointerDown(e) {
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      isDragging = false;
    }

    function onPointerMove(e) {
      if (!downPos) return;
      const dx = Math.abs(e.clientX - downPos.x);
      const dy = Math.abs(e.clientY - downPos.y);
      if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) isDragging = true;
    }

    function grabAtSnap(snap) {
      let group = null;
      let baseMapId = null;
      if (snap.kind === "PLANE" && snap.baseMapId) {
        // Direct hit on a base map image plane — unambiguous.
        baseMapId = snap.baseMapId;
        group = editor?.sceneManager?.imagesManager?.getGroup(baseMapId);
      } else {
        ({ group, baseMapId } = resolveBaseMapGroupFromSnap(editor, snap));
        // Vertex shared by annotations of several base maps: prefer the
        // SELECTED base map.
        const candidates = findBaseMapGroupsAtVertex(editor, snap.position);
        if (candidates.length > 1) {
          const preferred = candidates.find(
            (c) => c.baseMapId === selectedBaseMapIdRef.current
          );
          if (preferred) ({ group, baseMapId } = preferred);
        }
      }
      if (!group || !baseMapId) {
        dispatch(
          setToaster({
            message:
              "Sélectionnez un point d'un fond de plan ou d'une de ses annotations",
          })
        );
        return;
      }

      // Normal variant: the move is constrained to the plane's normal.
      const normal = normalOnly ? getBaseMapGroupNormal(group) : null;
      if (normalOnly && !normal) {
        dispatch(
          setToaster({
            message: "Ce fond de plan n'a pas de plan image affiché en 3D",
          })
        );
        return;
      }

      // Revolution family of the carried base map: follows live, never a
      // drop target.
      const followers = collectRevolutionFollowers({
        editor,
        annotations: annotationsRef.current,
        baseMapId,
      });

      const grab = {
        baseMapId,
        startWorld: snap.position.clone(),
        groupStartPosition: group.position.clone(),
        normal,
        followers,
        targetVerts: [],
        targetAdjacency: new Map(),
      };
      // Fresh target-only snap index: a grab-time rebuild guarantees
      // up-to-date world positions whatever happened since the mode was
      // armed.
      refreshMoveTargetIndex(grab);
      setMoveGrab(grab);
      dispatch(setMoveBaseMapCarriedId(baseMapId));
    }

    async function dropAtSnap(grab, snap) {
      const group = editor?.sceneManager?.imagesManager?.getGroup(
        grab.baseMapId
      );
      if (!group) {
        clearMoveGrab();
        dispatch(setMoveBaseMapCarriedId(null));
        return;
      }
      // The overlay already placed the group (and its revolution family) so
      // the grabbed point lands on the target; re-apply from the drop snap
      // to be exact.
      const deltaWorld = {
        x: snap.position.x - grab.startWorld.x,
        y: snap.position.y - grab.startWorld.y,
        z: snap.position.z - grab.startWorld.z,
      };
      group.position.set(
        grab.groupStartPosition.x + deltaWorld.x,
        grab.groupStartPosition.y + deltaWorld.y,
        grab.groupStartPosition.z + deltaWorld.z
      );
      poseRevolutionFollowers(grab.followers, deltaWorld);
      editor.renderScene?.();

      const position = {
        x: group.position.x,
        y: group.position.y,
        z: group.position.z,
      };
      clearMoveGrab();
      dispatch(setMoveBaseMapCarriedId(null));
      try {
        await db.baseMaps.update(grab.baseMapId, { position });
        dispatch(triggerBaseMapsUpdate());
        // A moved elevation drags its revolution axes along on the plan;
        // a moved plan drags the elevations posed by the axes it hosts.
        await syncRevolutionAxesFromVerticalBaseMapService({
          baseMapId: grab.baseMapId,
          dispatch,
        });
        await resyncRevolutionAxisPlacementsService({
          planBaseMapId: grab.baseMapId,
          dispatch,
        });
      } catch (err) {
        console.error("[threedBaseMapMove] persist failed", err);
      }
      // Refresh the snap index with the moved geometry so the next grab
      // snaps at the new location.
      dispatch(bumpSnapIndexEpoch());
    }

    async function onPointerUp(e) {
      if (e.button !== 0) return;
      const wasDrag = isDragging;
      downPos = null;
      isDragging = false;
      if (wasDrag) return;

      const snap = getLastMoveSnap();
      if (!snap?.position) return;

      const grab = getMoveGrab();
      if (!grab) {
        // Grab click: a snapped vertex or a direct hit on a base map image
        // plane — a free click grabs nothing.
        if (snap.kind !== "VERTEX" && snap.kind !== "PLANE") return;
        grabAtSnap(snap);
      } else {
        await dropAtSnap(grab, snap);
      }
    }

    function onPointerCancel() {
      downPos = null;
      isDragging = false;
    }

    function onKeyDown(e) {
      if (e.key !== "Escape") return;
      if (getMoveGrab()) {
        // Cancel the in-progress move: put the group back.
        restoreCarriedGroup();
        dispatch(setMoveBaseMapCarriedId(null));
      } else {
        dispatch(setMoveBaseMapModeActive(false));
      }
    }

    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      // Leaving the mode with a base map in hand: put it back.
      restoreCarriedGroup();
    };
  }, [active, normalOnly, dispatch]);
}
