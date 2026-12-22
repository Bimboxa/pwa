// ---------------------------------------------------------------------------
// Templateless annotations — drawn from the "Dessin" tool (hotkey D): no
// annotation template. Two populations, told apart by `listingId`:
// - scope-level (no listing): they belong to a base map + a scope only
//   (`baseMapId` + `scopeId`) — the « Annotations sans gabarit » row of the
//   Dessin module;
// - listing-bound: drawn while an object of a located business-objects
//   listing is active, they carry that listing's id (+ scopeId) and are the
//   object's main annotations — the « Sans gabarit » row of the listing.
// Both carry their own style.
//
// Solo / eye reuse the template mechanisms (soloAnnotationTemplateId,
// scopeVisibility.hiddenAnnotationTemplateIds) through sentinel template ids:
// the global one for the scope-level rows, `<global>:<listingId>` per
// listing for the listing-bound ones (getTemplatelessTemplateKey).
// ---------------------------------------------------------------------------

export const TEMPLATELESS_TEMPLATE_ID = "__TEMPLATELESS__";

// Cut lines (Features/threedCutLines, type CUT_LINE) are template-less
// scope-level rows too, but they get their own eye: the « Lignes de coupe »
// row of PopperMapListings toggles this sentinel, not the templateless one.
export const CUT_LINES_TEMPLATE_ID = "__CUT_LINES__";

export function isCutLineAnnotation(annotation) {
  return annotation?.type === "CUT_LINE";
}

// Block instances (Features/blocks, type BLOCK_INSTANCE) are template-less
// scope-level rows as well (isTemplateless + scopeId, no listing: they pass
// the same scope / export rules), but they are not « Dessin » draws: they
// get their own eye sentinel and stay out of the « Sans gabarit » rows.
export const BLOCK_INSTANCES_TEMPLATE_ID = "__BLOCK_INSTANCES__";

export function isBlockInstanceAnnotation(annotation) {
  return annotation?.type === "BLOCK_INSTANCE";
}

// Level planes (Features/levelPlanes, POLYGON flagged `isLevelPlane`) are
// template-less scope-level rows too: they get their own eye sentinel (the
// eye of the level planes manager) and stay out of the « Sans gabarit » rows.
export const LEVEL_PLANES_TEMPLATE_ID = "__LEVEL_PLANES__";

export function isLevelPlaneAnnotation(annotation) {
  return Boolean(annotation?.isLevelPlane);
}

export const TEMPLATELESS_LABEL = "Sans gabarit";

export const DEFAULT_TEMPLATELESS_DRAWING_SHAPE = "POLYLINE";

export function isTemplatelessAnnotation(annotation) {
  return Boolean(annotation?.isTemplateless);
}

// Sentinel template id of the templateless annotations: the global one, or
// the per-listing one of a business-objects listing's « Sans gabarit » row.
export function getTemplatelessTemplateKey(listingId) {
  return listingId
    ? `${TEMPLATELESS_TEMPLATE_ID}:${listingId}`
    : TEMPLATELESS_TEMPLATE_ID;
}

// Is `key` one of the templateless sentinels (global or per listing)?
export function isTemplatelessTemplateKey(key) {
  return typeof key === "string" && key.startsWith(TEMPLATELESS_TEMPLATE_ID);
}

// Template id used by the solo / hidden filters: the sentinel for templateless
// annotations (per listing when they carry one).
export function getAnnotationTemplateKey(annotation) {
  if (annotation?.annotationTemplateId) return annotation.annotationTemplateId;
  if (isCutLineAnnotation(annotation)) return CUT_LINES_TEMPLATE_ID;
  if (isBlockInstanceAnnotation(annotation)) return BLOCK_INSTANCES_TEMPLATE_ID;
  if (isLevelPlaneAnnotation(annotation)) return LEVEL_PLANES_TEMPLATE_ID;
  return isTemplatelessAnnotation(annotation)
    ? getTemplatelessTemplateKey(annotation.listingId)
    : undefined;
}

// Scope-level templateless annotations of a scope (no listing), among rows
// read straight from Dexie. The listing-bound ones follow their listing.
export function isTemplatelessAnnotationInScope(annotation, scopeId) {
  return (
    isTemplatelessAnnotation(annotation) &&
    !isBlockInstanceAnnotation(annotation) &&
    !isLevelPlaneAnnotation(annotation) &&
    !annotation.listingId &&
    Boolean(scopeId) &&
    annotation.scopeId === scopeId
  );
}

// Templateless annotations drawn on the objects of a business-objects
// listing (« Sans gabarit » row of the listing).
export function isListingTemplatelessAnnotation(annotation, listingId) {
  return (
    isTemplatelessAnnotation(annotation) &&
    Boolean(listingId) &&
    annotation.listingId === listingId
  );
}

// Revolution axes and their placements belong to a base map + a scope too
// (no listing, no template — see isLegacyStyleRevolutionHelper; the types are
// inlined to keep this file import-free).
// Same model for the section marks drawn from the Fonds de plan module
// (BASE_MAP_LINK without a template — see baseMapLinkPredicates).
function isScopeBoundRevolutionHelper(annotation) {
  return (
    (annotation?.type === "REVOLUTION_AXIS" ||
      annotation?.type === "REVOLUTION_AXIS_PLACEMENT" ||
      annotation?.type === "BASE_MAP_LINK") &&
    !annotation.annotationTemplateId
  );
}

// Every listing-less annotation of a scope (scope-level templateless draws +
// revolution axes / placements), among rows read straight from Dexie: what
// the scope level services (Krto zip, duplicate, clear, purge) must carry
// along with the listings' annotations. The listing-bound templateless rows
// follow their listing there.
export function isScopeBoundAnnotationInScope(annotation, scopeId) {
  return (
    Boolean(scopeId) &&
    annotation?.scopeId === scopeId &&
    ((isTemplatelessAnnotation(annotation) && !annotation.listingId) ||
      isScopeBoundRevolutionHelper(annotation))
  );
}

// Key of the per-template session maps (selectedToolKeyByTemplateId,
// draftPropsByTemplateId) for a templateless draft.
export function getTemplatelessDraftKey(drawingShape) {
  return `DRAW:${drawingShape}`;
}

// Same, from a draft: its template id, or the templateless key.
export function getDraftSessionKey(draft) {
  if (draft?.annotationTemplateId) return draft.annotationTemplateId;
  // « Crayon » draft (Features/pencil — key inlined, this file is
  // import-free): its own last tool and style, apart from the line ones.
  if (isTemplatelessAnnotation(draft) && draft.isPencil) return "DRAW:PENCIL";
  // Level plane draft (Features/levelPlanes — key inlined too): its own last
  // tool and props, apart from the surface ones.
  if (isTemplatelessAnnotation(draft) && draft.isLevelPlane)
    return "DRAW:LEVEL_PLANE";
  if (isTemplatelessAnnotation(draft) && draft.drawingShape)
    return getTemplatelessDraftKey(draft.drawingShape);
  return null;
}
