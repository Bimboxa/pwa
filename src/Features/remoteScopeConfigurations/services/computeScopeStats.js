import db from "App/db/db";

import getScopeRelevantListings from "Features/krtoFile/utils/getScopeRelevantListings";
import { isScopeBoundAnnotationInScope } from "Features/annotations/utils/templatelessAnnotations";

// Key content indicators of a scope, sent as metadata with a saved
// configuration (Push body) and displayed as badges on dashboard scope rows.
// Counts match what the user sees in the app, not the raw zip content:
// - annotationsCount: non-deleted annotations, excluding technical
//   pseudo-annotations (base-map annotations, profile-template
//   annotations) and the annotations hosted on the base
//   maps of the folders hidden in the scope. Bg-image text annotations are
//   synthesized at read time (no db row) so a Dexie count naturally excludes
//   them.
// - baseMapsCount: non-deleted real baseMaps — isDetail baseMaps (rendered on
//   the fly from PDFs, hidden from pickers) and the base maps of the hidden
//   folders (scope.baseMapsSettings.disabledListingIds) are excluded.
// - aiCostMicros: total cost of the scope's AI sessions (db.aiSessions),
//   in micro-euros — "IA - 12.00€" chip of the dashboard scope rows.
// The listing perimeter is the one createKrtoZip exports (shared util).
export default async function computeScopeStats(scopeId) {
  const scope = await db.scopes.get(scopeId);
  if (!scope) throw new Error(`Scope ${scopeId} not found`);
  const projectId = scope.projectId;
  const disabledListingIds = new Set(
    scope.baseMapsSettings?.disabledListingIds ?? []
  );

  const allProjectListings = await db.listings
    .where("projectId")
    .equals(projectId)
    .toArray();
  const relevantListings = getScopeRelevantListings(
    allProjectListings,
    scopeId
  );
  const listingIds = new Set(relevantListings.map((l) => l.id));

  const profileTemplateIds = new Set(
    (
      await db.annotationTemplates
        .where("projectId")
        .equals(projectId)
        .toArray()
    )
      .filter((t) => t.isProfile)
      .map((t) => t.id)
  );

  const allBaseMaps = (
    await db.baseMaps.where("projectId").equals(projectId).toArray()
  ).filter((bm) => !bm.deletedAt);
  // Base maps of the hidden folders: their annotations do not exist for the
  // scope either.
  const disabledBaseMapIds = new Set(
    allBaseMaps
      .filter((bm) => disabledListingIds.has(bm.listingId))
      .map((bm) => bm.id)
  );

  const annotationsCount = (
    await db.annotations.where("projectId").equals(projectId).toArray()
  ).filter(
    (a) =>
      !a.deletedAt &&
      (listingIds.has(a.listingId) ||
        isScopeBoundAnnotationInScope(a, scopeId)) &&
      !a.isBaseMapAnnotation &&
      !profileTemplateIds.has(a.annotationTemplateId) &&
      !disabledBaseMapIds.has(a.baseMapId)
  ).length;

  const baseMapsCount = allBaseMaps.filter(
    (bm) =>
      !bm.isDetail &&
      listingIds.has(bm.listingId) &&
      !disabledListingIds.has(bm.listingId)
  ).length;

  const aiCostMicros = (
    await db.aiSessions
      .where("[projectId+scopeId]")
      .equals([projectId, scopeId])
      .toArray()
  )
    .filter((s) => !s.deletedAt)
    .reduce((sum, s) => sum + (s.cost?.micros ?? 0), 0);

  return { annotationsCount, baseMapsCount, aiCostMicros };
}
