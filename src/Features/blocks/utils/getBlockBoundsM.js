import getAnnotationBBox from "../../annotations/utils/getAnnotationBbox.js";

import { originPxToBlockPoint } from "./blockLocalFrame.js";

// Bounding box of the members of a block, in METERS in the block frame:
// origin = the block insertion point, axes = the origin base map image axes
// (y down) turned by the rotation of the block's local frame
// (`originRotationDeg`, utils/blockLocalFrame.js — the box then bounds the
// turned boxes of the members).
//   members: annotations resolved in PIXELS on the origin base map
//   originPx: {x, y} insertion point in the same pixel frame
//   meterByPx: scale of the origin base map
// Returns {minX, minY, maxX, maxY} or null (no measurable member / no scale).
export default function getBlockBoundsM({
  members,
  originPx,
  meterByPx,
  originRotationDeg,
}) {
  if (!originPx || !(meterByPx > 0)) return null;
  const rotation = Number(originRotationDeg) || 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const member of members ?? []) {
    const bbox = getAnnotationBBox(member);
    if (
      !bbox ||
      !Number.isFinite(bbox.x) ||
      !Number.isFinite(bbox.y) ||
      !Number.isFinite(bbox.width) ||
      !Number.isFinite(bbox.height)
    )
      continue;
    [
      { x: bbox.x, y: bbox.y },
      { x: bbox.x + bbox.width, y: bbox.y },
      { x: bbox.x + bbox.width, y: bbox.y + bbox.height },
      { x: bbox.x, y: bbox.y + bbox.height },
    ].forEach((pointPx) => {
      const pointM = originPxToBlockPoint({
        pointPx,
        originPx,
        originRotationDeg: rotation,
        meterByPx,
      });
      minX = Math.min(minX, pointM.x);
      minY = Math.min(minY, pointM.y);
      maxX = Math.max(maxX, pointM.x);
      maxY = Math.max(maxY, pointM.y);
    });
  }
  if (minX === Infinity) return null;
  return { minX, minY, maxX, maxY };
}
