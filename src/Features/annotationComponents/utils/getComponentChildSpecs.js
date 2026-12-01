import { getRingSegmentFlagPointIds } from "Features/annotations/utils/segmentFlags";

import {
  COMPONENT_ITEM_TYPE_POLYGON,
  COMPONENT_ITEM_TYPE_STRIP,
} from "../constants/componentConstants";

const CUT_PART_PREFIX = "cut:";

// `componentElementPart` of the children following the hole `index`.
export function getCutPart(index) {
  return `${CUT_PART_PREFIX}${index}`;
}

// Reconciliation key of a child: its template + the ring it follows.
export function getComponentChildKey({ key, part }) {
  return part ? `${key}|${part}` : key;
}

export function getComponentChildKeyOfRow(row) {
  return getComponentChildKey({
    key: row?.componentElementKey,
    part: row?.componentElementPart,
  });
}

const getRefs = (refs) => (refs ?? []).filter((ref) => ref?.id);
const copyRefs = (refs) => refs.map((ref) => ({ ...ref }));

// Start point ids of the DELETED segments of a ring of the source
// (annotations/utils/segmentFlags): `holder` = the source (drawn line /
// exterior contour) or one of its cuts.
export function getRingHiddenSegmentsPointIds(holder, closed) {
  return [
    ...(getRingSegmentFlagPointIds(
      holder,
      "hiddenSegmentsIdx",
      "hiddenSegmentsPointIds",
      holder?.points,
      { closed }
    ) ?? []),
  ];
}

// Holes of a POLYGON source, with their index in `source.cuts`.
function getCutRings(source) {
  const rings = [];
  (source.cuts ?? []).forEach((cut, index) => {
    const refs = getRefs(cut?.points);
    if (refs.length >= 3)
      rings.push({
        index,
        refs,
        hidden: getRingHiddenSegmentsPointIds(cut, true),
      });
  });
  return rings;
}

/**
 * The children a component source generates (see
 * constants/componentConstants.js), as plain geometry specs — one per
 * generated annotation, in item order:
 *
 *   { key, part, template, type, points, cuts?, closeLine,
 *     hiddenSegmentsPointIds, ring?, stripOrientation? }
 *
 *   - `key` / `part` → `componentElementKey` / `componentElementPart`;
 *   - `points` (and `cuts` for a surface covering the whole source) are
 *     COPIES of the point refs of the source: same db.points ids;
 *   - `hiddenSegmentsPointIds` (also on each cut of `cuts` that has some) =
 *     the segments DELETED on the ring of the source the child follows: a
 *     child never brings back a segment removed from its source;
 *   - line source: `stripOrientation` = side of the item relative to the
 *     band of the source (to multiply by the side of the source);
 *   - surface source: `ring` = "EXTERIOR" | "HOLE" for the closed lines, and
 *     `stripOrientation` = side of the item relative to the SURFACE (1 =
 *     surface side) — the caller turns it into an absolute side from the
 *     winding of the ring.
 *
 * `items` = getComponentItems(...) of the source: only the enabled ones
 * generate. Pure: shared by applyComponentService (rows to write) and
 * useComponentsSync (drift detection).
 */
export default function getComponentChildSpecs({ source, items }) {
  if (!source) return [];
  const enabledItems = (items ?? []).filter((item) => item.enabled);
  const refs = getRefs(source.points);

  // --- line source: one child per item, on the drawn line

  if (source.type !== "POLYGON") {
    if (refs.length < 2) return [];
    const hidden = getRingHiddenSegmentsPointIds(
      source,
      Boolean(source.closeLine)
    );
    return enabledItems
      .filter((item) => item.type !== COMPONENT_ITEM_TYPE_POLYGON)
      .map((item) => ({
        key: item.annotationTemplateId,
        part: null,
        template: item.template,
        type: item.type,
        points: copyRefs(refs),
        closeLine: Boolean(source.closeLine),
        hiddenSegmentsPointIds: [...hidden],
        ...(item.type === COMPONENT_ITEM_TYPE_STRIP
          ? { stripOrientation: item.stripOrientation ?? 1 }
          : {}),
      }));
  }

  // --- surface source: exterior contour, holes

  if (refs.length < 3) return [];
  const cutRings = getCutRings(source);
  const exteriorHidden = getRingHiddenSegmentsPointIds(source, true);
  const specs = [];

  for (const item of enabledItems) {
    const base = { key: item.annotationTemplateId, template: item.template };

    if (item.type === COMPONENT_ITEM_TYPE_POLYGON) {
      if (item.inOpenings) {
        // one surface per hole
        for (const { index, refs: cutRefs, hidden } of cutRings)
          specs.push({
            ...base,
            part: getCutPart(index),
            type: COMPONENT_ITEM_TYPE_POLYGON,
            points: copyRefs(cutRefs),
            closeLine: false,
            hiddenSegmentsPointIds: [...hidden],
          });
      } else {
        // the drawn surface, holes included
        specs.push({
          ...base,
          part: null,
          type: COMPONENT_ITEM_TYPE_POLYGON,
          points: copyRefs(refs),
          cuts: cutRings.map(({ refs: cutRefs, hidden }) => ({
            points: copyRefs(cutRefs),
            ...(hidden.length ? { hiddenSegmentsPointIds: [...hidden] } : {}),
          })),
          closeLine: false,
          hiddenSegmentsPointIds: [...exteriorHidden],
        });
      }
      continue;
    }

    const strip =
      item.type === COMPONENT_ITEM_TYPE_STRIP
        ? { stripOrientation: item.stripOrientation ?? 1 }
        : {};
    if (item.onExterior)
      specs.push({
        ...base,
        part: null,
        type: item.type,
        points: copyRefs(refs),
        closeLine: true,
        hiddenSegmentsPointIds: [...exteriorHidden],
        ring: "EXTERIOR",
        ...strip,
      });
    if (item.onInterior)
      for (const { index, refs: cutRefs, hidden } of cutRings)
        specs.push({
          ...base,
          part: getCutPart(index),
          type: item.type,
          points: copyRefs(cutRefs),
          closeLine: true,
          hiddenSegmentsPointIds: [...hidden],
          ring: "HOLE",
          ...strip,
        });
  }
  return specs;
}
