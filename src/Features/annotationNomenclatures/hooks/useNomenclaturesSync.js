import { useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import applyNomenclatureSyncService from "../services/applyNomenclatureSyncService";
import { getNomenclatureSourceLabels } from "../services/nomenclatureRows";
import { isNomenclatureTable } from "../utils/nomenclaturePredicates";
import planNomenclatureSync from "../utils/planNomenclatureSync";

// Renames coalesce this long (typing a label = one pass).
const DEBOUNCE_MS = 200;

const EMPTY = [];

/**
 * Keeps the designations of the nomenclatures in line with their sources,
 * project-wide: renaming an annotation template (or the annotation a row
 * describes, when it has no template) rewrites the row.
 *
 * Same design as useHostPartsSync: a watcher rather than a call at every
 * place a label is edited, writes without undo entry. Skipped in read-only
 * scopes.
 */
export default function useNomenclaturesSync() {
  // data

  const dispatch = useDispatch();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const { isReadOnly } = useReadOnlyScope();

  // Nomenclatures with a designation to rewrite, with the labels as a
  // string (the "attempt").
  const pending = useLiveQuery(async () => {
    if (!projectId) return EMPTY;
    const rows = await db.annotations
      .where("projectId")
      .equals(projectId)
      .toArray();
    const nomenclatures = rows.filter(
      (a) => !a.deletedAt && isNomenclatureTable(a)
    );
    if (!nomenclatures.length) return EMPTY;

    const labelsByKey = await getNomenclatureSourceLabels(
      nomenclatures.flatMap((a) =>
        (a.nomenclature?.items ?? []).map((item) => item?.key)
      )
    );
    const out = [];
    for (const row of nomenclatures) {
      const plan = planNomenclatureSync({
        table: row.table,
        nomenclature: row.nomenclature,
        labelsByKey,
      });
      if (plan) {
        out.push({
          nomenclatureId: row.id,
          attempt: JSON.stringify(plan.nomenclature.items),
        });
      }
    }
    return out.length ? out : EMPTY;
  }, [projectId]);

  // state

  const pendingRef = useRef(EMPTY);
  const timerRef = useRef(null);
  const runningRef = useRef(false);
  const rerunRef = useRef(false);
  const disposedRef = useRef(false);
  // nomenclatureId → last plan applied: the same plan coming back right
  // after it was applied means the sync does not converge — left alone
  // until something changes again.
  const lastAttemptRef = useRef(new Map());

  // helpers

  async function syncOnce() {
    const current = pendingRef.current;
    const last = lastAttemptRef.current;
    for (const id of [...last.keys()]) {
      if (!current.some((p) => p.nomenclatureId === id)) last.delete(id);
    }
    let changed = false;
    for (const { nomenclatureId, attempt } of current) {
      if (disposedRef.current) return;
      if (last.get(nomenclatureId) === attempt) continue;
      last.set(nomenclatureId, attempt);
      try {
        if (await applyNomenclatureSyncService({ nomenclatureId }))
          changed = true;
      } catch (error) {
        console.warn("[nomenclaturesSync] sync skipped", nomenclatureId, error);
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
