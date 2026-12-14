import { parseMesh3dPartId } from "../../annotationMesh3d/utils/mesh3dPartIds.js";

// What the "Sélection" link tool acts on, read from the selection slice
// (selectedItems / selectedPartIds):
//
//   {annotationIds, meshParts, segments, innerLineIds, unsupportedCount}
//
// - sub-parts selected (faces / edges of a 3D object, segments or inner
//   lines of a 2D annotation): the parts only — the annotation holding them
//   is NOT linked as a whole;
//   meshParts: parsed mesh part ids (mesh3dPartIds);
//   segments: [{annotationId, index}] (contour segments "…::SEG::i");
//   innerLineIds: [{annotationId, innerLineId}];
//   unsupportedCount: parts of another kind (opening segments, inner zones,
//   height cuts…), left out;
// - else: the selected annotations (annotationIds).
//
// Pure module (node --test friendly): keep the imports relative with .js.
export default function getSelectionLinkTargets({
  selectedItems,
  selectedPartIds,
} = {}) {
  const out = {
    annotationIds: [],
    meshParts: [],
    segments: [],
    innerLineIds: [],
    unsupportedCount: 0,
  };
  const items = (selectedItems ?? []).filter(
    (item) => item?.type === "NODE" && item.nodeId
  );
  const first = items[0];
  const partIds = selectedPartIds?.length
    ? selectedPartIds
    : first?.partId
      ? [first.partId]
      : [];

  if (partIds.length === 0) {
    out.annotationIds = [
      ...new Set(
        items
          .filter((item) => !item.nodeType || item.nodeType === "ANNOTATION")
          .map((item) => item.nodeId)
      ),
    ];
    return out;
  }

  for (const partId of partIds) {
    const meshPart = parseMesh3dPartId(partId);
    if (meshPart) {
      out.meshParts.push(meshPart);
      continue;
    }
    const [annotationId, kind, ...rest] = String(partId).split("::");
    const key = rest.join("::");
    if (kind === "SEG" && Number.isInteger(Number(key)) && key !== "") {
      out.segments.push({ annotationId, index: Number(key) });
    } else if (kind === "INNER_LINE" && key) {
      out.innerLineIds.push({ annotationId, innerLineId: key });
    } else {
      out.unsupportedCount += 1;
    }
  }
  return out;
}

export function hasSelectionLinkTargets(targets) {
  return Boolean(
    targets &&
    (targets.annotationIds.length ||
      targets.meshParts.length ||
      targets.segments.length ||
      targets.innerLineIds.length)
  );
}
