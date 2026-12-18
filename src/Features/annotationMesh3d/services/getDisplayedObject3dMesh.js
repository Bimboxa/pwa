import { Matrix4 } from "three";

import { BRUSH_MAX_HOST_TRIANGLES } from "Features/meshPaint/constants/meshPaintConstants";
import {
  countSolidTriangles,
  getHostPartData,
} from "Features/meshPaint/js/buildHostPartIndexFromObject";

import { buildMesh3dFromPlanarFaces } from "../utils/buildMesh3dFromTriangles";
import {
  OBJECT3D_MAX_DISPLAYED_FACES,
  OBJECT3D_MAX_T_JUNCTION_TESTS,
} from "../utils/mesh3dConstants";

// One conversion per displayed model and per pose in its base map frame: the
// GLB hangs (once loaded) under a placeholder whose row change rebuilds it,
// but a move / rotation preview may pose it in place.
const cache = new WeakMap(); // root → { key, mesh, tooDense }

function getPoseKey(root, baseMapGroup) {
  const model = root.children?.[0];
  if (!model) return null;
  baseMapGroup.updateWorldMatrix(true, false);
  model.updateWorldMatrix(true, false);
  const local = new Matrix4()
    .copy(baseMapGroup.matrixWorld)
    .invert()
    .multiply(model.matrixWorld);
  return `${model.uuid}:${local.elements
    .map((value) => Math.round(value * 1e6) / 1e6)
    .join(",")}`;
}

function convert({ root, baseMapGroup, source, baseMap }) {
  if (countSolidTriangles(root) > BRUSH_MAX_HOST_TRIANGLES) {
    return { mesh: null, tooDense: true };
  }
  // The planar facets of the « Pinceau » part index (same cache): robust to
  // the windings, slivers and T-junctions of an imported soup.
  const islands =
    getHostPartData({
      root,
      group: baseMapGroup,
      source,
      baseMap,
    })?.getIndex()?.islands ?? [];
  if (!islands.length) return { mesh: null, tooDense: false };
  if (islands.length > OBJECT3D_MAX_DISPLAYED_FACES) {
    return { mesh: null, tooDense: true };
  }
  const rawFaces = [];
  for (const island of islands) {
    for (const polygon of island.polygons ?? []) {
      if (!(polygon?.contour?.length >= 3)) continue;
      rawFaces.push({
        contour: polygon.contour,
        holes: polygon.holes ?? [],
        normal: island.normal,
      });
    }
  }
  const mesh = buildMesh3dFromPlanarFaces(rawFaces, {
    maxTJunctionTests: OBJECT3D_MAX_T_JUNCTION_TESTS,
  });
  return { mesh: mesh?.faces?.length ? mesh : null, tooDense: false };
}

// The faces / edges of an imported model (OBJECT_3D annotation, a GLB), read
// from its DISPLAYED object: what lets one of its facets — and the edges
// around it — be selected like a face of a drawn annotation, then duplicated
// into surfaces / lines (« Dupliquer »). Display-only: a model is never
// converted into a mesh annotation, no write addresses these parts.
//
//   { mesh, tooDense }
//
// mesh: LOCAL form (base-map-local meters, absolute z), one face per planar
// facet (the islands of the « Pinceau » part index), or null — the GLB is
// not loaded yet, has no solid, or is `tooDense` (more triangles than the
// part index takes, or more facets than OBJECT3D_MAX_DISPLAYED_FACES).
//
// baseMap: imagesManager.baseMapsMap entry of the model's base map.
export default function getDisplayedObject3dMesh({
  root,
  baseMapGroup,
  source,
  baseMap,
}) {
  if (!root || !baseMapGroup || !baseMap) {
    return { mesh: null, tooDense: false };
  }
  const key = getPoseKey(root, baseMapGroup);
  if (!key) return { mesh: null, tooDense: false };
  let entry = cache.get(root);
  if (!entry || entry.key !== key) {
    entry = { key, ...convert({ root, baseMapGroup, source, baseMap }) };
    cache.set(root, entry);
  }
  return { mesh: entry.mesh, tooDense: entry.tooDense };
}
