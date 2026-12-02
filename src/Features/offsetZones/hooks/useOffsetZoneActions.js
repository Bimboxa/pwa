import { useDispatch } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { clearSelection } from "Features/selection/selectionSlice";

import useDeleteAnnotation from "Features/annotations/hooks/useDeleteAnnotation";

import db from "App/db/db";

import updateOffsetZoneOffsetService from "../services/updateOffsetZoneOffsetService";
import { getZoneOffset } from "../utils/offsetZonePredicates";

// Actions of an offset zone, shared by its edit toolbar and its properties.
export default function useOffsetZoneActions(zone) {
  const dispatch = useDispatch();
  const deleteAnnotation = useDeleteAnnotation();

  // data

  const zoneId = zone?.id ?? null;
  const baseMapId = zone?.baseMapId ?? null;
  const label = zone?.label ?? "";
  const zoneOffset = getZoneOffset(zone);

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
    if (!Number.isFinite(next) || next === zoneOffset) return;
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
