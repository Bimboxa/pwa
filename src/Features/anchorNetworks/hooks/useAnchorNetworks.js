import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

const EMPTY = [];

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

// Live list of the anchor networks of the selected scope drawn on the base
// map `baseMapId` (soft-deleted ones excluded), in natural name order.
// `enabled: false` skips the query (returns an empty list).
export default function useAnchorNetworks(baseMapId, { enabled = true } = {}) {
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  const networks = useLiveQuery(async () => {
    if (!enabled || !projectId || !scopeId || !baseMapId) return EMPTY;
    const records = await db.anchorNetworks
      .where("[projectId+scopeId]")
      .equals([projectId, scopeId])
      .toArray();
    return records
      .filter((r) => !r.deletedAt && r.baseMapId === baseMapId)
      .sort((a, b) => collator.compare(a.name ?? "", b.name ?? ""));
  }, [enabled, projectId, scopeId, baseMapId]);

  return networks ?? EMPTY;
}
