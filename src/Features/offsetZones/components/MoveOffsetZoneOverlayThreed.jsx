import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";

import {
  selectOffsetZoneMove,
  setOffsetZoneMoveGrabbed,
  setOffsetZoneMoveLiveOffset,
  stopOffsetZoneMove,
} from "../offsetZoneMoveSlice";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import { Quaternion, Raycaster, Vector2, Vector3 } from "three";

import {
  cancelOffsetZoneMove,
  commitOffsetZoneMove,
  previewOffsetZoneMove,
} from "../services/offsetZoneMoveService";
import getNormalLineParam from "../utils/getNormalLineParam";

// « Déplacer » (M) on an offset zone, 3D editor — pointer logic (renders
// nothing: the helper is SectionOffsetZoneMoveHelper, in the drawing helper).
//
// The zone slides ALONG THE NORMAL of its base map, never in its plane (on an
// elevation: no change of height). First click: start point, on the zone;
// the pointer then drives the shift (closest point of the normal line through
// the start point to the pointer ray); second click: commit. The helper shows
// the shift in meters and lets it be typed. Escape cancels.
//
// The listeners sit on the canvas itself: a drag still orbits the camera,
// only a still click is taken (and kept from the editor's own picking).

const CLICK_MOVE_TOLERANCE_PX = 4;
const round3 = (value) => Math.round(value * 1000) / 1000;

export default function MoveOffsetZoneOverlayThreed() {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const move = useSelector(selectOffsetZoneMove);
  const { active, zoneId, baseMapId } = move;

  // Latest values for the DOM listeners (registered once per activation).
  const stateRef = useRef(move);
  stateRef.current = move;
  // { origin, normal } of the normal line through the start point (world).
  const lineRef = useRef(null);

  // helpers

  function applyLive(value) {
    previewOffsetZoneMove(store.getState(), value);
  }

  function commit(value) {
    lineRef.current = null;
    commitOffsetZoneMove({ state: store.getState(), dispatch, value });
  }

  function cancel() {
    lineRef.current = null;
    cancelOffsetZoneMove({ state: store.getState(), dispatch });
  }

  // effect — pointer and keyboard, while the tool is armed

  useEffect(() => {
    if (!active) return undefined;
    const editor = getActiveThreedEditor();
    const dom = editor?.sceneManager?.renderer?.domElement;
    const camera = editor?.sceneManager?.camera;
    const group = editor?.sceneManager?.imagesManager?.getGroup(baseMapId);
    if (!dom || !camera || !group) {
      dispatch(stopOffsetZoneMove());
      return undefined;
    }
    // The start point of a previous activation is gone.
    lineRef.current = null;

    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const normal = new Vector3();
    const quaternion = new Quaternion();
    let downAt = null;

    const getRay = (event) => {
      const rect = dom.getBoundingClientRect();
      ndc.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray;
    };

    // Unit normal of the base map (its local +Z), in world space.
    const getNormal = () => {
      group.updateWorldMatrix(true, false);
      group.getWorldQuaternion(quaternion);
      return normal.set(0, 0, 1).applyQuaternion(quaternion).normalize();
    };

    // Start point: where the pointer ray meets the plane of the zone (the
    // base map plane shifted by the current offset); the centre of that
    // plane when the view is edge-on.
    const grab = (event) => {
      const ray = getRay(event);
      const n = getNormal().clone();
      const planePoint = group
        .getWorldPosition(new Vector3())
        .addScaledVector(n, stateRef.current.startOffset);
      const denom = n.dot(ray.direction);
      let origin = planePoint;
      if (Math.abs(denom) > 1e-4) {
        const s = n.dot(planePoint.clone().sub(ray.origin)) / denom;
        if (Number.isFinite(s) && s > 0) {
          origin = ray.origin.clone().addScaledVector(ray.direction, s);
        }
      }
      lineRef.current = { origin, normal: n };
      dispatch(setOffsetZoneMoveGrabbed(true));
    };

    const getOffsetAt = (event) => {
      const line = lineRef.current;
      if (!line) return null;
      const ray = getRay(event);
      const t = getNormalLineParam({
        origin: line.origin,
        normal: line.normal,
        rayOrigin: ray.origin,
        rayDirection: ray.direction,
      });
      if (t == null) return null;
      return round3(stateRef.current.startOffset + t);
    };

    const handlePointerDown = (event) => {
      downAt = { x: event.clientX, y: event.clientY };
    };

    const handlePointerMove = (event) => {
      if (!stateRef.current.grabbed || event.buttons !== 0) return;
      const value = getOffsetAt(event);
      if (value == null) return;
      applyLive(value);
      dispatch(setOffsetZoneMoveLiveOffset(value));
    };

    // Capture phase, on the parent: the click never reaches the editor's
    // own picking. A drag (orbit / pan) is left alone.
    const handleClick = (event) => {
      if (event.target !== dom) return;
      const moved =
        downAt &&
        Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) >
          CLICK_MOVE_TOLERANCE_PX;
      downAt = null;
      if (moved || event.button !== 0) return;
      event.stopPropagation();
      event.preventDefault();
      if (!stateRef.current.grabbed) {
        grab(event);
        return;
      }
      const value = getOffsetAt(event);
      commit(value ?? stateRef.current.liveOffset);
    };

    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      cancel();
    };

    const host = dom.parentElement ?? dom;
    dom.addEventListener("pointerdown", handlePointerDown);
    dom.addEventListener("pointermove", handlePointerMove);
    host.addEventListener("click", handleClick, true);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      dom.removeEventListener("pointerdown", handlePointerDown);
      dom.removeEventListener("pointermove", handlePointerMove);
      host.removeEventListener("click", handleClick, true);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, zoneId, baseMapId]);

  // render — the helper lives in the drawing helper
  // (SectionOffsetZoneMoveHelper).

  return null;
}
