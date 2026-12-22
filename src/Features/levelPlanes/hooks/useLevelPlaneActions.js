import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { clearSelection } from "Features/selection/selectionSlice";

import useDeleteAnnotation from "Features/annotations/hooks/useDeleteAnnotation";

import db from "App/db/db";

import {
  getLevelPlaneHeight,
  getLevelPlaneKind,
  getLevelPlaneKindConfig,
  getLevelPlaneStyle,
} from "../utils/levelPlanePredicates";

// Edits of level planes, shared by the edit toolbar, the properties and the
// manager. Every handler takes the plane it writes.
export default function useLevelPlaneActions() {
  const dispatch = useDispatch();
  const deleteAnnotation = useDeleteAnnotation();

  // helpers

  async function update(planeId, changes) {
    await db.annotations.update(planeId, changes);
    dispatch(triggerAnnotationsUpdate());
  }

  // handlers

  async function commitLabel(plane, nextLabel) {
    if (!plane?.id) return;
    const next = String(nextLabel ?? "").trim();
    if (!next || next === (plane.label ?? "")) return;
    await update(plane.id, { label: next });
  }

  // The kind drives the color of the plane: both are written together.
  async function commitKind(plane, nextKind) {
    if (!plane?.id) return;
    const kind = getLevelPlaneKindConfig(nextKind).key;
    if (kind === getLevelPlaneKind(plane)) return;
    const { fillColor, strokeColor } = getLevelPlaneStyle(kind);
    await update(plane.id, { levelPlaneKind: kind, fillColor, strokeColor });
  }

  async function commitHeight(plane, nextHeight) {
    if (!plane?.id) return;
    const next = Number(String(nextHeight ?? "").replace(",", "."));
    if (!Number.isFinite(next) || next === getLevelPlaneHeight(plane)) return;
    await update(plane.id, { offsetZ: next });
  }

  async function deletePlane(plane, { wasSelected = false } = {}) {
    if (!plane?.id) return;
    await deleteAnnotation(plane.id);
    if (wasSelected) dispatch(clearSelection());
  }

  return { commitLabel, commitKind, commitHeight, deletePlane };
}
