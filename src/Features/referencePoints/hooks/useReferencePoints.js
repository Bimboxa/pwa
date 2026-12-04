import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

const EMPTY = [];

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

// Live list of the reference points of the selected scope (soft-deleted ones
// excluded), in natural name order (R2 before R10). `enabled: false` skips
// the query (returns an empty list).
export default function useReferencePoints({ enabled = true } = {}) {
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  const points = useLiveQuery(async () => {
    if (!enabled || !projectId || !scopeId) return EMPTY;
    const records = await db.referencePoints
      .where("[projectId+scopeId]")
      .equals([projectId, scopeId])
      .toArray();
    return records
      .filter((r) => !r.deletedAt)
      .sort((a, b) => collator.compare(a.name ?? "", b.name ?? ""));
  }, [enabled, projectId, scopeId]);

  return points ?? EMPTY;
}
