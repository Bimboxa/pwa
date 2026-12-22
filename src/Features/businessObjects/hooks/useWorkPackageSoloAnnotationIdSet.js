import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

const EMPTY_SET = new Set();
const EMPTY_RESULT = { resolvedWorkPackageId: null, idSet: EMPTY_SET };

// Annotations linked to a work package (work-package SOLO of
// useAnnotationsV2): {idSet, resolvedWorkPackageId}. The set is read from the
// db, so it comes AFTER the solo id: the consumers filter on
// resolvedWorkPackageId — the package the set is resolved for (null while
// the first solo resolves, the previous package while the solo moves to
// another one, null as soon as the solo is left) — never on the redux id,
// which would blank the editors until the set is there (same rule as
// useBusinessObjectSoloAnnotations). Queries only when an id is set.
export function useWorkPackageSoloAnnotations(workPackageId) {
  const relsUpdatedAt = useSelector(
    (s) => s.businessObjects?.relsWorkPackageUpdatedAt
  );

  const result = useLiveQuery(async () => {
    if (!workPackageId) return null;
    const rels = await db.relsWorkPackageAnnotation
      .where("workPackageId")
      .equals(workPackageId)
      .toArray();
    return {
      workPackageId,
      annotationIds: rels
        .filter((r) => !r.deletedAt)
        .map((r) => r.annotationId),
    };
  }, [workPackageId, relsUpdatedAt]);

  return useMemo(() => {
    if (!workPackageId || !result) return EMPTY_RESULT;
    return {
      resolvedWorkPackageId: result.workPackageId,
      idSet: result.annotationIds.length
        ? new Set(result.annotationIds)
        : EMPTY_SET,
    };
  }, [workPackageId, result]);
}

// Set of annotationIds only (see above).
export default function useWorkPackageSoloAnnotationIdSet(workPackageId) {
  return useWorkPackageSoloAnnotations(workPackageId).idSet;
}
