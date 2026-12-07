import { useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import applyHostPartsSyncService from "../services/applyHostPartsSyncService";
import { isHostPartHostRow } from "../services/hostPartRows";
import buildHostPartsModel from "../utils/buildHostPartsModel";
import isHostPartAnnotation from "../utils/isHostPartAnnotation";
import planHostPartsSync, {
  isEmptyHostPartsPlan,
} from "../utils/planHostPartsSync";

// Changes of the hosts coalesce this long (a burst of edits = one pass).
const DEBOUNCE_MS = 200;

const isLive = (row) => Boolean(row) && !row.deletedAt;
const EMPTY = [];

/**
 * Keeps the annotations painted on the PARTS of a polygon (2D brush,
 * « Partie » mode — see constants/hostPartConstants.js) in sync with their
 * host, project-wide:
 *
 *   - a vertex of the host moved: nothing to write but the snapshot — the
 *     points are shared;
 *   - topology of the host edited (inner line drawn / removed, opening
 *     added / removed, vertex inserted, contour notched...): the children
 *     are re-attached to their part, split with it, or deleted with it;
 *   - host deleted or no longer a flat polygon: its children are deleted.
 *
 * Same design as useComponentsSync: a watcher rather than a call at every
 * commit site, writes without undo entry (undoing the edit of the host
 * re-derives the rows), the deletion of a host also cascading in
 * useDeleteAnnotations (same undo group). Skipped in read-only scopes.
 */
export default function useHostPartsSync() {
  // data

  const dispatch = useDispatch();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const { isReadOnly } = useReadOnlyScope();

  // Hosts whose children no longer match their part, with the plan as a
  // string (the "attempt").
  const pending = useLiveQuery(async () => {
    if (!projectId) return EMPTY;
    const rows = await db.annotations
      .where("projectId")
      .equals(projectId)
      .toArray();
    const childrenByHostId = new Map();
    for (const a of rows) {
      if (!isLive(a) || !isHostPartAnnotation(a)) continue;
      if (!childrenByHostId.has(a.autoCreatedFrom))
        childrenByHostId.set(a.autoCreatedFrom, []);
      childrenByHostId.get(a.autoCreatedFrom).push(a);
    }
    if (!childrenByHostId.size) return EMPTY;

    const hostById = new Map();
    for (const a of rows) {
      if (childrenByHostId.has(a.id) && isHostPartHostRow(a))
        hostById.set(a.id, a);
    }
    const pointIds = new Set();
    const add = (refs) =>
      (refs ?? []).forEach((r) => r?.id && pointIds.add(r.id));
    for (const host of hostById.values()) {
      add(host.points);
      add(host.innerPoints);
      (host.cuts ?? []).forEach((cut) => add(cut?.points));
    }
    const points = pointIds.size ? await db.points.bulkGet([...pointIds]) : [];
    const positions = new Map(
      points.filter(isLive).map((p) => [p.id, { x: p.x, y: p.y }])
    );

    const out = [];
    for (const [hostId, children] of childrenByHostId) {
      const host = hostById.get(hostId);
      const model = host ? buildHostPartsModel(host, positions) : null;
      const plan = planHostPartsSync({ model, children });
      if (!isEmptyHostPartsPlan(plan))
        out.push({ hostId, attempt: JSON.stringify(plan) });
    }
    return out.length ? out : EMPTY;
  }, [projectId]);

  // state

  const pendingRef = useRef(EMPTY);
  const timerRef = useRef(null);
  const runningRef = useRef(false);
  const rerunRef = useRef(false);
  const disposedRef = useRef(false);
  // hostId → last plan applied: the same plan coming back right after it was
  // applied means the sync does not converge on that host — left alone until
  // the host changes again.
  const lastAttemptRef = useRef(new Map());

  // helpers

  async function syncOnce() {
    const current = pendingRef.current;
    const last = lastAttemptRef.current;
    for (const hostId of [...last.keys()]) {
      if (!current.some((p) => p.hostId === hostId)) last.delete(hostId);
    }
    let changed = false;
    for (const { hostId, attempt } of current) {
      if (disposedRef.current) return;
      if (last.get(hostId) === attempt) continue;
      last.set(hostId, attempt);
      try {
        if (await applyHostPartsSyncService({ hostId })) changed = true;
      } catch (error) {
        console.warn("[hostPartsSync] sync skipped", hostId, error);
      }
    }
    if (changed) dispatch(triggerAnnotationsUpdate());
  }

  async function flush() {
    timerRef.current = null;
    if (runningRef.current) {
      rerunRef.current = true;
      return;
    }
    runningRef.current = true;
    try {
      do {
        rerunRef.current = false;
        await syncOnce();
      } while (rerunRef.current && !disposedRef.current);
    } finally {
      runningRef.current = false;
    }
  }

  // effects

  useEffect(() => {
    pendingRef.current = pending ?? EMPTY;
  }, [pending]);

  useEffect(() => {
    lastAttemptRef.current.clear();
  }, [scopeId]);

  useEffect(() => {
    if (isReadOnly || !scopeId || !pending) return undefined;
    if (!pending.length) {
      lastAttemptRef.current.clear();
      return undefined;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, DEBOUNCE_MS);
    return undefined;
  }, [pending, isReadOnly, scopeId]);

  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, []);
}
