// Signature of everything the children of a component are derived from: the
// point refs of the source and of its holes (ids + arc flags — NOT the
// coordinates, the points are shared), its closure / band side / layer / base map, and the enabled
// items with the version of their template, its deleted segments. Stored on the source
// (`componentApplied.signature`) by applyComponentService so the sync
// (useComponentsSync) regenerates only when something actually changed.
//
// `items` = getComponentItems(...) of the source.
import { getRingHiddenSegmentsPointIds } from "./getComponentChildSpecs";

export function getPointRefsKey(refs) {
  return (refs ?? [])
    .map(
      (ref) =>
        `${ref?.id ?? ""}${ref?.type === "circle" ? "c" : ""}:${
          ref?.offsetTop ?? ""
        }:${ref?.offsetBottom ?? ""}`
    )
    .join(";");
}

// Same, for the holes of a POLYGON (`cuts[].points`).
export function getCutsRefsKey(cuts) {
  return (cuts ?? []).map((cut) => getPointRefsKey(cut?.points)).join("/");
}

export default function getComponentSignature({ source, items }) {
  if (!source || source.deletedAt) return null;
  const isSurface = source.type === "POLYGON";
  const hiddenKey = [
    getRingHiddenSegmentsPointIds(
      source,
      isSurface || Boolean(source.closeLine)
    ),
    ...(isSurface ? (source.cuts ?? []) : []).map((cut) =>
      getRingHiddenSegmentsPointIds(cut, true)
    ),
  ]
    .map((ids) => ids.join(","))
    .join("/");
  const itemsKey = (items ?? [])
    .filter((item) => item.enabled)
    .map(
      (item) =>
        `${item.annotationTemplateId}:${item.type}${item.stripOrientation ?? 1}${
          isSurface
            ? `[${item.onExterior ? "e" : ""}${item.onInterior ? "i" : ""}${
                item.inOpenings ? "o" : ""
              }]`
            : ""
        }@${item.template?.updatedAt ?? ""}`
    )
    .join(",");
  return [
    "v1",
    `pts:${getPointRefsKey(source.points)}`,
    `closed:${source.closeLine ? 1 : 0}`,
    `strip:${source.type === "STRIP" ? 1 : 0}:${source.stripOrientation ?? ""}`,
    `layer:${source.layerId ?? ""}`,
    `baseMap:${source.baseMapId ?? ""}`,
    `items:${itemsKey}`,
    // surface component: its holes (line components keep their signature)
    ...(isSurface ? [`cuts:${getCutsRefsKey(source.cuts)}`] : []),
    // deleted segments of the source (only when it has some)
    ...(hiddenKey.replace(/\//g, "") ? [`hidden:${hiddenKey}`] : []),
  ].join("|");
}
