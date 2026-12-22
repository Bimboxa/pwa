import {
  getDefaultQtyFormula,
  getQtyFormulaKey,
  parseQtyFormula,
} from "./qtyFormula.js";

// 3D display of the annotations feeding a business object through one
// annotation template ("Affichage 3D" of the template card, "Quantités"
// tab) — applied by the 3D viewer while the object is SOLO (the annotation
// gets `_view3d`, see useBusinessObjectSoloAnnotations / useAnnotationsV2):
//
//   surface     — the usual geometry (wall strip, slab…)
//   topEdge     — POLYLINE: fat line along the top horizontal edge
//   bottomEdge  — POLYLINE: fat line along the bottom horizontal edge (a
//                 thick CM wall: along its axis, top / bottom level);
//                 STRIP: fat line along its main (drawn) line
//   outline     — POLYGON: fat line along the contour (outer ring + holes)
//
// A wall/floor junction is read by soloing a quantity linked to the walls
// with bottomEdge only; a perimeter by soloing one linked to the slab with
// outline only.
//
// Default view = what the QUANTITY measures (getDefaultTemplateView3d): a
// linear formula (uses L, and none of S / S_VPP / H — e.g. "L", "L * 1.1")
// shows the measured line only — bottom edge of a POLYLINE wall, main line of
// a STRIP, outline of a POLYGON / RECTANGLE —, anything else the surface.
//
// Storage: businessObject.templateViews3d = [{annotationTemplateId, surface,
// topEdge, bottomEdge, outline}] — same approach as qtyFormulas: only the
// views edited by the user are stored, a view equal to the default one drops
// its entry (no Dexie bump, whitelisted in useUpdateBusinessObject, remapped
// by the Krto import); annotationTemplateId null = annotations without
// template. A stored entry always wins over the default.

export const DEFAULT_TEMPLATE_VIEW3D = Object.freeze({
  surface: true,
  topEdge: false,
  bottomEdge: false,
  outline: false,
});

const LINE_TEMPLATE_VIEW3D = Object.freeze({
  surface: false,
  topEdge: false,
  bottomEdge: true,
  outline: false,
});

const OUTLINE_TEMPLATE_VIEW3D = Object.freeze({
  surface: false,
  topEdge: false,
  bottomEdge: false,
  outline: true,
});

const LINEAR_VIEW3D_BY_TYPE = {
  POLYLINE: LINE_TEMPLATE_VIEW3D,
  STRIP: LINE_TEMPLATE_VIEW3D,
  POLYGON: OUTLINE_TEMPLATE_VIEW3D,
  RECTANGLE: OUTLINE_TEMPLATE_VIEW3D,
};

const VIEW_KEYS = ["surface", "topEdge", "bottomEdge", "outline"];

// True when the formula measures a line: it uses L and nothing that turns
// the result into a surface (S, S_VPP, or H as in "L * H").
export function isLinearQtyFormula(formula) {
  const parsed = parseQtyFormula(formula);
  if (!parsed.isValid) return false;
  const variables = parsed.variables ?? [];
  return (
    variables.includes("L") &&
    !variables.some((name) => name === "S" || name === "S_VPP" || name === "H")
  );
}

// Default view of the annotations of one type feeding an object through the
// given formula (the effective one: custom, else deduced from the unit).
export function getDefaultTemplateView3d({ formula, annotationType } = {}) {
  const linearView = LINEAR_VIEW3D_BY_TYPE[annotationType];
  if (linearView && isLinearQtyFormula(formula)) return { ...linearView };
  return { ...DEFAULT_TEMPLATE_VIEW3D };
}

// Full view (every key a boolean) from a stored / edited item. Nothing shown
// at all is not a view: it falls back to the default one.
export function normalizeTemplateView3d(
  item,
  defaultView = DEFAULT_TEMPLATE_VIEW3D
) {
  const view = {};
  VIEW_KEYS.forEach((key) => {
    view[key] = Boolean(item?.[key]);
  });
  if (!VIEW_KEYS.some((key) => view[key])) return { ...defaultView };
  return view;
}

export function isDefaultTemplateView3d(
  view,
  defaultView = DEFAULT_TEMPLATE_VIEW3D
) {
  const normalized = normalizeTemplateView3d(view, defaultView);
  return VIEW_KEYS.every(
    (key) => normalized[key] === Boolean(defaultView[key])
  );
}

// {[getQtyFormulaKey(annotationTemplateId)]: view} of the views stored on
// the object (the ones edited by the user), null when it has none.
export function getTemplateViews3dByTemplateId(businessObject) {
  const items = businessObject?.templateViews3d;
  if (!Array.isArray(items) || items.length === 0) return null;
  const byTemplateId = {};
  let hasView = false;
  items.forEach((item) => {
    if (!item || typeof item !== "object") return;
    if (!VIEW_KEYS.some((key) => item[key])) return;
    byTemplateId[getQtyFormulaKey(item.annotationTemplateId)] =
      normalizeTemplateView3d(item);
    hasView = true;
  });
  return hasView ? byTemplateId : null;
}

// View of one template: the stored one, else the given default.
export function getTemplateView3d(
  businessObject,
  annotationTemplateId,
  defaultView = DEFAULT_TEMPLATE_VIEW3D
) {
  const byTemplateId = getTemplateViews3dByTemplateId(businessObject);
  return (
    byTemplateId?.[getQtyFormulaKey(annotationTemplateId)] ?? {
      ...defaultView,
    }
  );
}

// Effective quantity formula of (object, template): the custom one when
// valid, else the one deduced from the unit (the hours ratio unit of a task).
export function getBusinessObjectTemplateFormula(
  businessObject,
  annotationTemplateId
) {
  const templateId = annotationTemplateId ?? null;
  const custom = (
    Array.isArray(businessObject?.qtyFormulas) ? businessObject.qtyFormulas : []
  ).find((item) => (item?.annotationTemplateId ?? null) === templateId);
  if (custom && parseQtyFormula(custom.formula).isValid) return custom.formula;
  return getDefaultQtyFormula(
    businessObject?.hoursRatioUnit ?? businessObject?.unit
  );
}

// View applied in 3D to one annotation feeding the object: stored view of
// its template, else the default of its formula and type.
export function resolveAnnotationView3d(businessObject, annotation) {
  return getTemplateView3d(
    businessObject,
    annotation?.annotationTemplateId,
    getDefaultTemplateView3d({
      formula: getBusinessObjectTemplateFormula(
        businessObject,
        annotation?.annotationTemplateId
      ),
      annotationType: annotation?.type,
    })
  );
}

// Next businessObject.templateViews3d after editing the view of one template:
// a view equal to the default one drops the entry.
export function setTemplateView3dForTemplate(
  templateViews3d,
  annotationTemplateId,
  view,
  defaultView = DEFAULT_TEMPLATE_VIEW3D
) {
  const others = removeTemplateView3d(templateViews3d, annotationTemplateId);
  if (isDefaultTemplateView3d(view, defaultView)) return others;
  return [
    ...others,
    {
      annotationTemplateId: annotationTemplateId ?? null,
      ...normalizeTemplateView3d(view, defaultView),
    },
  ];
}

// Next templateViews3d without the given template (template unlinked).
export function removeTemplateView3d(templateViews3d, annotationTemplateId) {
  const templateId = annotationTemplateId ?? null;
  return (Array.isArray(templateViews3d) ? templateViews3d : []).filter(
    (item) => (item?.annotationTemplateId ?? null) !== templateId
  );
}
