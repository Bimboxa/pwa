import { useDispatch, useSelector, useStore } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { clearSelection } from "Features/selection/selectionSlice";
import { selectOffsetZoneMove } from "../offsetZoneMoveSlice";

import useDeleteAnnotation from "Features/annotations/hooks/useDeleteAnnotation";

import db from "App/db/db";

import { commitOffsetZoneMove } from "../services/offsetZoneMoveService";
import updateOffsetZoneOffsetService from "../services/updateOffsetZoneOffsetService";
import { getZoneOffset } from "../utils/offsetZonePredicates";

// Actions of an offset zone, shared by its edit toolbar and its properties.
export default function useOffsetZoneActions(zone) {
  const dispatch = useDispatch();
  const store = useStore();
  const deleteAnnotation = useDeleteAnnotation();

  // data

  const zoneId = zone?.id ?? null;
  const baseMapId = zone?.baseMapId ?? null;
  const label = zone?.label ?? "";
  // « Déplacer » armed on this zone (3D editor): the shift shown is the
  // live one, and a typed shift ends the move.
  const move = useSelector(selectOffsetZoneMove);
  const isMoving = Boolean(zoneId) && move.active && move.zoneId === zoneId;
  const zoneOffset = isMoving ? move.liveOffset : getZoneOffset(zone);

  const memberCount = useLiveQuery(async () => {
    if (!zoneId || !baseMapId) return 0;
    return db.annotations
      .where("baseMapId")
      .equals(baseMapId)
      .filter((a) => !a.deletedAt && a.offsetZoneId === zoneId)
      .count();
  }, [zoneId, baseMapId]);

  // handlers

  async function commitLabel(nextLabel) {
    if (!zoneId) return;
    const next = String(nextLabel ?? "").trim();
    if (next === label) return;
    await db.annotations.update(zoneId, { label: next });
    dispatch(triggerAnnotationsUpdate());
  }

  async function commitOffset(nextOffset) {
    if (!zoneId) return;
    const next = Number(String(nextOffset ?? "").replace(",", "."));
    if (!Number.isFinite(next)) return;
    if (isMoving) {
      await commitOffsetZoneMove({
        state: store.getState(),
        dispatch,
        value: next,
      });
      return;
    }
    // Compared with the stored shift, not with the one displayed.
    const stored = getZoneOffset(await db.annotations.get(zoneId));
    if (next === stored) return;
    await updateOffsetZoneOffsetService({
      zoneId,
      zoneOffset: next,
      dispatch,
    });
  }

  async function deleteZone() {
    if (!zoneId) return;
    await deleteAnnotation(zoneId);
    dispatch(clearSelection());
  }

  return {
    label,
    zoneOffset,
    memberCount: memberCount ?? 0,
    commitLabel,
    commitOffset,
    deleteZone,
  };
}
