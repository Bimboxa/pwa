import { useLiveQuery } from "dexie-react-hooks";
import { useSelector } from "react-redux";

import db from "App/db/db";

import sortAnnotationGroups from "../utils/sortAnnotationGroups";

const EMPTY = [];

// Annotation groups of the selected scope (or of `scopeId`), in display
// order (fractional orderIndex). `enabled: false` skips the query.
export default function useAnnotationGroups({
  scopeId: scopeIdProp,
  enabled = true,
} = {}) {
  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const scopeId = scopeIdProp ?? selectedScopeId;

  const groups = useLiveQuery(async () => {
    if (!enabled || !scopeId) return EMPTY;
    const rows = await db.annotationGroups
      .where("scopeId")
      .equals(scopeId)
      .toArray();
    return sortAnnotationGroups(rows.filter((r) => !r.deletedAt));
  }, [scopeId, enabled]);

  return groups ?? EMPTY;
}
