import {
  selectOffsetZoneMove,
  stopOffsetZoneMove,
} from "../offsetZoneMoveSlice";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import updateOffsetZoneOffsetService from "./updateOffsetZoneOffsetService";

// End of « Déplacer » (M) on an offset zone (3D editor), shared by the
// pointer overlay, the drawing helper, the « Décalage » field of the zone and
// the exits of the tool (Escape, X of the helper, second click on the
// command). `state`: the Redux state when the action is taken.

const round3 = (value) => Math.round(value * 1000) / 1000;

function applyLive({ baseMapId, zoneId }, value) {
  getActiveThreedEditor()?.sceneManager?.imagesManager?.setZoneOffsetLive?.(
    baseMapId,
    zoneId,
    value
  );
}

/** Live preview of the armed move (not written). */
export function previewOffsetZoneMove(state, value) {
  const move = selectOffsetZoneMove(state);
  if (move?.active) applyLive(move, value);
}

/** Leaves the tool: the zone goes back where it was when the tool was armed. */
export function cancelOffsetZoneMove({ state, dispatch }) {
  const move = selectOffsetZoneMove(state);
  if (!move?.active) return;
  applyLive(move, move.startOffset);
  dispatch(stopOffsetZoneMove());
}

/** Leaves the tool and writes `value` (meters) as the shift of the zone. */
export async function commitOffsetZoneMove({ state, dispatch, value }) {
  const move = selectOffsetZoneMove(state);
  if (!move?.active) return;
  const next = round3(Number(value));
  dispatch(stopOffsetZoneMove());
  if (!Number.isFinite(next) || next === move.startOffset) {
    applyLive(move, move.startOffset);
    return;
  }
  applyLive(move, next);
  await updateOffsetZoneOffsetService({
    zoneId: move.zoneId,
    zoneOffset: next,
    dispatch,
  });
}
