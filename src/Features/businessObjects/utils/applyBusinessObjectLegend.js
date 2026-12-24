import blendLegendLayers from "../../legend/utils/blendLegendLayers.js";
import { getBusinessObjectLegendLayers } from "./buildBusinessObjectLegendIndex.js";

// Annotation types the legend never restyles nor dims: texts, dimensions,
// images, links, construction helpers — they are not quantified.
const UNTOUCHED_TYPES = new Set([
  "TEXT",
  "LABEL",
  "FREE_TEXT",
  "TABLE",
  "PHOTO",
  "IMAGE",
  "DETAIL",
  "BASE_MAP_LINK",
  "COTE",
  "RULER",
  "REVOLUTION_AXIS",
  "REVOLUTION_AXIS_PLACEMENT",
]);

// Look of the annotations feeding no object of the legend:
// - SOLO_DIMMED: tagged `_soloDimmed`, the consumer applies the look of the
//   annotations left out of a solo (3D: ThreedSelectionDimmer);
// - WIREFRAME / TRANSPARENT: restyled here in light grey (outline only /
//   plain), tagged `_legendUnlinked` — the 2D editor, where a solo ghost is
//   not interactive while an unlinked annotation must stay clickable (it is
//   what the link tools pick);
// - HIDDEN: dropped.
// The last three are the viewers.soloDimStyle values.
export const LEGEND_UNLINKED_STYLE = {
  SOLO_DIMMED: "SOLO_DIMMED",
  WIREFRAME: "WIREFRAME",
  TRANSPARENT: "TRANSPARENT",
  HIDDEN: "HIDDEN",
};

const UNLINKED_GREY = "#bdbdbd";

function restyleUnlinked(annotation, unlinkedStyle) {
  if (unlinkedStyle === LEGEND_UNLINKED_STYLE.SOLO_DIMMED)
    return { ...annotation, _soloDimmed: true };
  if (unlinkedStyle === LEGEND_UNLINKED_STYLE.WIREFRAME)
    return {
      ...annotation,
      fillColor: UNLINKED_GREY,
      fillOpacity: 0,
      fillType: "SOLID",
      strokeColor: UNLINKED_GREY,
      strokeOpacity: 1,
      strokeType: "SOLID",
      showLabel: false,
      _legendUnlinked: true,
    };
  return {
    ...annotation,
    fillColor: UNLINKED_GREY,
    fillType: "SOLID",
    strokeColor: UNLINKED_GREY,
    _legendUnlinked: true,
  };
}

// source annotation -> {key, result}: an annotation that did not change, with
// the same legend result, keeps the same restyled object (the 2D nodes and
// the 3D diff rebuild nothing).
const cache = new WeakMap();

// Legend of the editors (viewers.legendListingId): draws the annotations with
// the legend styles of the business objects they feed instead of their own
// colors / materials.
// - an annotation feeding one or several objects of the legend's listing
//   takes the superposition of their styles (blendLegendLayers): mixed color
//   on fill + stroke, `_legend` = the blend (textures drawn by the 2D nodes
//   and the 3D materials), no own 3D color / material;
// - the others follow `unlinkedStyle` (LEGEND_UNLINKED_STYLE), i.e. the look
//   of the annotations left out of a solo (viewers.soloDimStyle).
// Base map annotations, mesh cells and the non quantified types are left
// untouched; an annotation already dimmed by a solo stays so.
//
// keepPartHosts (2D editor): an annotation feeding no object as a whole but
// hosting linked PARTS (index.partHostIdSet, "Lien par partie") is never
// dropped — HIDDEN falls back to WIREFRAME for it — since its parts are drawn
// on its geometry.
//
// index: buildBusinessObjectLegendIndex result (null = no legend: the input
// array is returned as is). Display only.
export default function applyBusinessObjectLegend(
  annotations,
  index,
  {
    unlinkedStyle = LEGEND_UNLINKED_STYLE.SOLO_DIMMED,
    keepPartHosts = false,
  } = {}
) {
  if (!annotations || !index) return annotations;
  const result = [];
  annotations.forEach((annotation) => {
    if (
      annotation.isBaseMapAnnotation ||
      annotation.isMeshCell ||
      annotation._soloDimmed ||
      UNTOUCHED_TYPES.has(annotation.type)
    ) {
      result.push(annotation);
      return;
    }

    const blend = blendLegendLayers(
      getBusinessObjectLegendLayers(index, annotation)
    );
    let dimStyle = unlinkedStyle;
    if (!blend && unlinkedStyle === LEGEND_UNLINKED_STYLE.HIDDEN) {
      if (!keepPartHosts || !index.partHostIdSet?.has(annotation.id)) return;
      dimStyle = LEGEND_UNLINKED_STYLE.WIREFRAME;
    }

    const key = blend ? blend.key : `DIM:${dimStyle}`;
    const cached = cache.get(annotation);
    if (cached?.key === key) {
      result.push(cached.result);
      return;
    }

    const restyled = blend
      ? {
          ...annotation,
          fillColor: blend.color,
          strokeColor: blend.color,
          fillType: "SOLID",
          color3D: undefined,
          material3d: undefined,
          _legend: blend,
        }
      : restyleUnlinked(annotation, dimStyle);
    cache.set(annotation, { key, result: restyled });
    result.push(restyled);
  });
  return result;
}
