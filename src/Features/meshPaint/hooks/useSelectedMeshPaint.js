import { useMemo } from "react";
import { useSelector } from "react-redux";

import { selectSelectedItem } from "Features/selection/selectionSlice";
import { selectLinkedListingSourceForSelectedScope } from "Features/listings/selectors/listingsSelectors";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import usePaintedPartsQties from "Features/meshPaint/hooks/usePaintedPartsQties";

import { getSelectedMeshPaintId } from "Features/meshPaint/utils/meshPaintPartId";

const NONE = Object.freeze({
  paintId: null,
  hostAnnotationId: null,
  part: null,
  canDelete: false,
});

/**
 * The painted part (db.meshPaints row) sub-selected on the selected host
 * annotation (selection item partId "{hostId}::MESH_PAINT::{paintId}").
 *
 * Read through usePaintedPartsQties (never useAnnotationsV2: a paint stays
 * visible while its host is hidden), own template eye ignored.
 *
 * @returns {{
 *   paintId: string|null,          // null = no painted part selected
 *   hostAnnotationId: string|null,
 *   part: Object|null,             // resolvePaintedParts item (null while
 *                                  // loading or once the paint is gone)
 *   canDelete: boolean,            // writable scope + own listing
 * }}
 */
export default function useSelectedMeshPaint() {
  // data

  const selectedItem = useSelector(selectSelectedItem);
  const paintId = getSelectedMeshPaintId(selectedItem);
  const hostAnnotationId = paintId ? selectedItem.id : null;

  const annotationTemplates = useAnnotationTemplates({ skip: !paintId });
  const painted = usePaintedPartsQties({
    enabled: Boolean(paintId),
    keepHiddenTemplates: true,
    annotationTemplates,
  });

  const { isReadOnly: isReadOnlyScope } = useReadOnlyScope();
  const linkedSourceByListingId = useSelector(
    selectLinkedListingSourceForSelectedScope
  );

  // helpers

  return useMemo(() => {
    if (!paintId) return NONE;
    const part = painted.parts.find((p) => p.id === paintId) ?? null;
    // Read-only scope, or a paint made with a template of a listing linked
    // from another scope (db guard on meshPaints.listingId).
    const isLinkedListing = Boolean(
      part?.listingId &&
      linkedSourceByListingId &&
      Object.prototype.hasOwnProperty.call(
        linkedSourceByListingId,
        part.listingId
      )
    );
    const canDelete = Boolean(part) && !isReadOnlyScope && !isLinkedListing;
    return { paintId, hostAnnotationId, part, canDelete };
  }, [
    paintId,
    hostAnnotationId,
    painted,
    isReadOnlyScope,
    linkedSourceByListingId,
  ]);
}
