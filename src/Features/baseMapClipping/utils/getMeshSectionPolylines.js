import { Plane, Vector3 } from "three";

import { getBaseMapGroupMatrix } from "../../localScans/utils/getLocalScanMatrixInBaseMap.js";
import computePlaneSectionSegments from "../../threedEditor/js/utilsClipping/computePlaneSectionSegments.js";

import chainSectionSegments from "./chainSectionSegments.js";

// Section of meshes by the plane of a page (a posed base map): the exact
// lines where the plane goes through their triangles, as polylines on the
// page, cut to the page rectangle.
//
// meshes: THREE.Mesh[] (read in world space);
// page: {position, angleDeg, orientation, width, height (px), meterByPx}.
// → { polylines: [{points: [{x, y, joint?}], closed}], segmentCount }:
// metres from the image top-left corner (y down).
export default function getMeshSectionPolylines({ meshes, page }) {
  const matrix = getBaseMapGroupMatrix(page);
  const normal = new Vector3(0, 0, 1).transformDirection(matrix);
  const origin = new Vector3().setFromMatrixPosition(matrix);
  const plane = new Plane().setFromNormalAndCoplanarPoint(normal, origin);

  const { segments } = computePlaneSectionSegments(plane, meshes);

  // page frame: local X → u, local −Y → v, origin at the image centre
  const inverse = matrix.clone().invert();
  const widthM = page.width * page.meterByPx;
  const heightM = page.height * page.meterByPx;
  const toPage = (world) => {
    const local = world.clone().applyMatrix4(inverse);
    return { x: local.x + widthM / 2, y: heightM / 2 - local.y };
  };

  const flat = [];
  segments.forEach(({ a, b }) => {
    const clipped = clipSegmentToRect(toPage(a), toPage(b), widthM, heightM);
    if (clipped) flat.push(clipped);
  });
  return { polylines: chainSectionSegments(flat), segmentCount: flat.length };
}

// Liang–Barsky clip of a→b to [0, width] × [0, height]; null when outside.
function clipSegmentToRect(a, b, width, height) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const edges = [
    [-dx, a.x],
    [dx, width - a.x],
    [-dy, a.y],
    [dy, height - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }
  if (t1 - t0 <= 0) return null;
  return {
    a: { x: a.x + dx * t0, y: a.y + dy * t0 },
    b: { x: a.x + dx * t1, y: a.y + dy * t1 },
  };
}
