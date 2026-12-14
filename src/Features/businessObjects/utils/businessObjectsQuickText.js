import { nanoid } from "nanoid";

import buildBusinessObjectsTree, {
  getBusinessObjectsTreeDisplayMeta,
} from "./buildBusinessObjectsTree.js";
import {
  assignSiblingSortIndexes,
  getBusinessObjectUnitToken,
  parseBusinessObjectLineBody,
} from "./businessObjectsQuickEdit.js";
import { getBusinessObjectUnitText } from "./getBusinessObjectQtyKind.js";
import { DEFAULT_BUSINESS_OBJECT_COLOR } from "../constants/businessObjectEntityModel.js";

// ---------------------------------------------------------------------------
// « Création rapide » text of a business-objects listing (creation dialog of
// the toolbar).
//
// Same grammar as the quick edit of the panel (businessObjectsQuickEdit: one
// row per line, one TAB per level, trailing (unit) → object row, [unit] / []
// → title row), plus a leading reference to an existing object: `[n]`, its
// hierarchical number when the text was generated ("1", "1.2", "1.3.1").
//
//   [1] Gros œuvre []
//   \t[1.1] Cuvelage [m²]
//   \t\tRadier (m²)          ← no reference: a new object
//   [2] Joints (ml)
//
// Unlike the quick edit, the objects are matched by reference only and
// NOTHING is deleted: an object whose line is removed stays as it is.
// ---------------------------------------------------------------------------

const REF_REGEX = /^\[\s*(\d+(?:\.\d+)*)\s*\]\s*/;

// → { text, refToId: {n: id}, colorByRef: {n: color} }
export function serializeBusinessObjectsToQuickText(businessObjects) {
  const flatTree = buildBusinessObjectsTree(businessObjects ?? []);
  const metas = getBusinessObjectsTreeDisplayMeta(flatTree);
  const refToId = {};
  const colorByRef = {};

  const text = flatTree
    .map(({ businessObject, depth }, index) => {
      const ref = metas[index].number;
      refToId[ref] = businessObject.id;
      if (businessObject.color) colorByRef[ref] = businessObject.color;
      const token = getBusinessObjectUnitToken(businessObject.unit);
      const suffix = businessObject.isTitle
        ? ` [${token ?? ""}]`
        : token
          ? ` (${token})`
          : "";
      return `${"\t".repeat(depth)}[${ref}] ${businessObject.label}${suffix}`;
    })
    .join("\n");

  return { text, refToId, colorByRef };
}

// One entry per line of the text (blank ones included, so the entries face
// the lines): {lineIndex, kind: "OBJECT" | "BLANK", ref|null, label,
// unit|null, isTitle, depth, parentLineIndex|null, error|null}.
// Depth jumps are clamped to parent+1; a line in error hosts no child.
export function parseBusinessObjectsQuickText(text) {
  const stack = []; // [{depth, lineIndex}]

  return (text ?? "").split("\n").map((rawLine, lineIndex) => {
    const body = rawLine.trim();
    if (!body) {
      return {
        lineIndex,
        kind: "BLANK",
        ref: null,
        label: "",
        unit: null,
        isTitle: false,
        depth: 0,
        parentLineIndex: null,
        error: null,
      };
    }

    // leading whitespace → depth (1 tab = 1 level, 2 spaces = 1 level)
    const leading = rawLine.match(/^[\t ]*/)[0];
    let depth = 0;
    let spaces = 0;
    for (const ch of leading) {
      if (ch === "\t") depth += 1;
      else spaces += 1;
    }
    depth += Math.floor(spaces / 2);

    const refMatch = body.match(REF_REGEX);
    const ref = refMatch ? refMatch[1] : null;
    const rest = refMatch ? body.slice(refMatch[0].length) : body;
    const { label, unit, isTitle } = parseBusinessObjectLineBody(rest);

    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    const parent = stack[stack.length - 1] ?? null;
    const clampedDepth = parent ? Math.min(depth, parent.depth + 1) : 0;
    const error = label ? null : "libellé manquant";
    if (!error) stack.push({ depth: clampedDepth, lineIndex });

    return {
      lineIndex,
      kind: "OBJECT",
      ref,
      label,
      unit,
      isTitle,
      depth: clampedDepth,
      parentLineIndex: parent?.lineIndex ?? null,
      error,
    };
  });
}

const EMPTY_COUNTS = {
  created: 0,
  renamed: 0,
  moved: 0,
  recolored: 0,
  unitChanged: 0,
  titleChanged: 0,
  reordered: 0,
};

const sameColor = (a, b) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();

/*
 * Diff between the objects the text was generated from and the parsed lines.
 *
 * - lines: parseBusinessObjectsQuickText(text);
 * - lineColors: colour of each line (same indexes), read when `hasColor`;
 * - refToId: references of serializeBusinessObjectsToQuickText;
 * - listing: null while the listing does not exist yet (its ids are set on
 *   the additions when the plan is applied).
 *
 * Returns {plan: {additions, updates, deletionIds: []}, errors, counts,
 * hasChanges} — errors: [{lineIndex, message}], the plan is empty while
 * there is one.
 */
export function buildBusinessObjectsQuickTextDiff({
  listing,
  businessObjects,
  lines,
  lineColors,
  refToId,
  hasColor,
}) {
  const objectById = {};
  (businessObjects ?? []).forEach((o) => {
    objectById[o.id] = o;
  });
  const objectLines = (lines ?? []).filter((l) => l.kind === "OBJECT");

  const errors = [];
  const emptyResult = () => ({
    plan: { additions: [], updates: [], deletionIds: [] },
    errors,
    counts: { ...EMPTY_COUNTS },
    hasChanges: false,
  });

  // --- references -----------------------------------------------------------

  const idByLine = {}; // lineIndex -> object id (existing or new)
  const usedRefs = new Set();
  objectLines.forEach((line) => {
    if (line.error) {
      errors.push({ lineIndex: line.lineIndex, message: line.error });
      return;
    }
    if (line.ref === null) {
      idByLine[line.lineIndex] = nanoid();
      return;
    }
    const id = refToId?.[line.ref];
    if (!id || !objectById[id]) {
      errors.push({
        lineIndex: line.lineIndex,
        message: `référence [${line.ref}] inconnue`,
      });
    } else if (usedRefs.has(line.ref)) {
      errors.push({
        lineIndex: line.lineIndex,
        message: `référence [${line.ref}] en double`,
      });
    } else {
      usedRefs.add(line.ref);
      idByLine[line.lineIndex] = id;
    }
  });
  if (errors.length > 0) return emptyResult();

  const isExisting = (line) => line.ref !== null;
  const parentIdOfLine = (line) =>
    line.parentLineIndex != null ? idByLine[line.parentLineIndex] : null;

  // No cycle can come out of the text: the parent of a line is always
  // another line, so every chain of parents ends at the root.

  // --- additions & patches (document order: parents first) -------------------

  const counts = { ...EMPTY_COUNTS };
  const additionById = {};
  const patchById = {};

  objectLines.forEach((line) => {
    const id = idByLine[line.lineIndex];
    const parentId = parentIdOfLine(line);
    const lineColor = hasColor ? lineColors?.[line.lineIndex] : null;

    if (!isExisting(line)) {
      additionById[id] = {
        id,
        listingId: listing?.id ?? null,
        projectId: listing?.projectId ?? null,
        scopeId: listing?.scopeId ?? null,
        parentId,
        label: line.label,
        color:
          lineColor ??
          objectById[parentId]?.color ??
          additionById[parentId]?.color ??
          DEFAULT_BUSINESS_OBJECT_COLOR,
        // no suffix on the line = explicitly unit-less (null)
        unit: line.unit ?? null,
        ...(line.isTitle ? { isTitle: true } : {}),
        sortIndex: null, // assigned by the sibling pass below
      };
      counts.created += 1;
      return;
    }

    const object = objectById[id];
    const patch = {};
    if (line.label !== object.label) {
      patch.label = line.label;
      counts.renamed += 1;
    }
    // compared as display texts: a legacy "S" row and its "(m²)" line match
    if ((line.unit ?? "") !== getBusinessObjectUnitText(object.unit)) {
      patch.unit = line.unit ?? null;
      counts.unitChanged += 1;
    }
    if (Boolean(line.isTitle) !== Boolean(object.isTitle)) {
      patch.isTitle = Boolean(line.isTitle);
      counts.titleChanged += 1;
    }
    if ((parentId ?? null) !== (object.parentId ?? null)) {
      patch.parentId = parentId ?? null;
      counts.moved += 1;
    }
    if (lineColor && !sameColor(lineColor, object.color)) {
      patch.color = lineColor;
      counts.recolored += 1;
    }
    if (Object.keys(patch).length > 0) patchById[id] = patch;
  });

  // --- sibling order ----------------------------------------------------------

  const linesByParentId = new Map(); // parent id ("ROOT" for null) -> [line]
  objectLines.forEach((line) => {
    const key = parentIdOfLine(line) ?? "ROOT";
    if (!linesByParentId.has(key)) linesByParentId.set(key, []);
    linesByParentId.get(key).push(line);
  });

  // last key of the children left out of the text, per parent: without any
  // anchor in the text, the new keys go after them
  const lastLeftOutKeyByParentId = {};
  const idsInText = new Set(Object.values(idByLine));
  Object.values(objectById).forEach((o) => {
    if (idsInText.has(o.id) || !o.sortIndex) return;
    const key = o.parentId ?? "ROOT";
    const last = lastLeftOutKeyByParentId[key];
    if (!last || String(o.sortIndex) > last)
      lastLeftOutKeyByParentId[key] = String(o.sortIndex);
  });

  for (const [parentKey, siblingLines] of linesByParentId) {
    const entries = siblingLines.map((line) => {
      const id = idByLine[line.lineIndex];
      const object = isExisting(line) ? objectById[id] : null;
      // stable candidates: existing objects that keep their parent
      const keptParent = object && patchById[id]?.parentId === undefined;
      return {
        id,
        isCandidate: Boolean(keptParent),
        oldSortIndex: object?.sortIndex ?? "",
      };
    });
    assignSiblingSortIndexes(
      entries,
      (entry, sortIndex) => {
        if (additionById[entry.id]) {
          additionById[entry.id].sortIndex = sortIndex;
          return;
        }
        if (!patchById[entry.id]) patchById[entry.id] = {};
        patchById[entry.id].sortIndex = sortIndex;
        if (entry.isCandidate) counts.reordered += 1;
      },
      { startKey: lastLeftOutKeyByParentId[parentKey] }
    );
  }

  // --- result -----------------------------------------------------------------

  const additions = Object.values(additionById);
  const updates = Object.entries(patchById).map(([id, patch]) => ({
    id,
    patch,
  }));

  return {
    plan: { additions, updates, deletionIds: [] },
    errors,
    counts,
    hasChanges: additions.length > 0 || updates.length > 0,
  };
}
