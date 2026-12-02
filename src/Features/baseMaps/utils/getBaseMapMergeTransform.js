import areBaseMapsParallel from "../js/areBaseMapsParallel.js";
import baseMapNormalizedToWorld from "../js/baseMapNormalizedToWorld.js";
import getBaseMapToBaseMapPxMatrix from "../js/getBaseMapToBaseMapPxMatrix.js";
import worldToBaseMapNormalized from "../js/worldToBaseMapNormalized.js";

// Placement of a base map (`source`) inside the reference frame of another
// one (`target`) when the source becomes a VERSION of the target.
//
// A similarity `{ x, y, rotation, scale }` follows the contract of
// `baseMapVersion.transform` (see StaticMapContent): reference px of the
// target = T + scale · Rot(rotation) · source px, with `rotation` in degrees,
// clockwise on screen (y down), about the source origin (top-left corner).
//
// - PARALLEL base maps with a scale: the relative 3D placement is kept (the
//   offset along the normal is dropped, reported as `altitudeGapM`).
// - otherwise: default placement, the source centred on the target, not
//   turned, at the ratio of the scales (or fitted inside the target when a
//   scale is missing).

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

export const IDENTITY_SIMILARITY = { x: 0, y: 0, rotation: 0, scale: 1 };

// (-180, 180]
export function normalizeDeg(deg) {
  const r = (((Number(deg) || 0) % 360) + 360) % 360;
  return r > 180 ? r - 360 : r;
}

function getSize(baseMap) {
  return typeof baseMap?.getImageSize === "function"
    ? baseMap.getImageSize()
    : baseMap?.refWidth && baseMap?.refHeight
      ? { width: baseMap.refWidth, height: baseMap.refHeight }
      : baseMap?.image?.imageSize;
}

function getMeterByPx(baseMap) {
  const m =
    typeof baseMap?.getMeterByPx === "function"
      ? baseMap.getMeterByPx()
      : baseMap?.meterByPx;
  return Number.isFinite(m) && m > 0 ? m : null;
}

function normalizeSimilarity(t) {
  return {
    x: Number(t?.x) || 0,
    y: Number(t?.y) || 0,
    rotation: Number(t?.rotation) || 0,
    scale: Number.isFinite(t?.scale) && t.scale > 0 ? t.scale : 1,
  };
}

// p (source px) -> target px
export function applySimilarityPx(similarity, p) {
  const { x, y, rotation, scale } = normalizeSimilarity(similarity);
  const cos = Math.cos(rotation * RAD);
  const sin = Math.sin(rotation * RAD);
  return {
    x: x + scale * (p.x * cos - p.y * sin),
    y: y + scale * (p.x * sin + p.y * cos),
  };
}

// A vector (no translation), turned and scaled.
export function applySimilarityToVectorPx(similarity, v) {
  const { rotation, scale } = normalizeSimilarity(similarity);
  const cos = Math.cos(rotation * RAD);
  const sin = Math.sin(rotation * RAD);
  return {
    x: scale * (v.x * cos - v.y * sin),
    y: scale * (v.x * sin + v.y * cos),
  };
}

// outer ∘ inner: `inner` is applied first (a version transform inside its
// base map frame), then `outer` (that frame inside another one).
export function composeSimilarity(outer, inner) {
  const o = normalizeSimilarity(outer);
  const i = normalizeSimilarity(inner);
  const origin = applySimilarityPx(o, { x: i.x, y: i.y });
  return {
    x: origin.x,
    y: origin.y,
    rotation: normalizeDeg(o.rotation + i.rotation),
    scale: o.scale * i.scale,
  };
}

export function invertSimilarity(similarity) {
  const s = normalizeSimilarity(similarity);
  const inverse = { x: 0, y: 0, rotation: -s.rotation, scale: 1 / s.scale };
  const origin = applySimilarityPx(inverse, { x: -s.x, y: -s.y });
  return { ...inverse, x: origin.x, y: origin.y };
}

// The pixel affine of fitAffine2d ({a, b, c, d, e, f}: x' = a·x + b·y + c,
// y' = d·x + e·y + f), consumed by applyAffineToMesh3d & co.
export function similarityToPixelAffine(similarity) {
  const { x, y, rotation, scale } = normalizeSimilarity(similarity);
  const cos = scale * Math.cos(rotation * RAD);
  const sin = scale * Math.sin(rotation * RAD);
  return { a: cos, b: -sin, c: x, d: sin, e: cos, f: y };
}

// SVG matrix {a, b, c, d, e, f} (x' = a·x + c·y + e, y' = b·x + d·y + f) of a
// similarity -> { x, y, rotation, scale }.
export function similarityFromSvgMatrix(m) {
  const scale = Number.isFinite(m?.scale) ? m.scale : Math.hypot(m.a, m.b);
  return {
    x: m.e,
    y: m.f,
    rotation: normalizeDeg(Math.atan2(m.b, m.a) * DEG),
    scale,
  };
}

function getDefaultPlacement(source, target) {
  const sourceSize = getSize(source);
  const targetSize = getSize(target);
  if (!sourceSize?.width || !targetSize?.width) return null;
  const sourceM = getMeterByPx(source);
  const targetM = getMeterByPx(target);
  const scale =
    sourceM && targetM
      ? sourceM / targetM
      : Math.min(
          targetSize.width / sourceSize.width,
          targetSize.height / sourceSize.height
        );
  return {
    x: targetSize.width / 2 - (scale * sourceSize.width) / 2,
    y: targetSize.height / 2 - (scale * sourceSize.height) / 2,
    rotation: 0,
    scale,
  };
}

export default function getBaseMapMergeTransform({ source, target }) {
  const hasScales = Boolean(getMeterByPx(source) && getMeterByPx(target));
  const isParallel = areBaseMapsParallel(source, target);

  if (isParallel && hasScales) {
    const matrix = getBaseMapToBaseMapPxMatrix(source, target);
    if (matrix) {
      const center = baseMapNormalizedToWorld({ x: 0.5, y: 0.5 }, source);
      const onTarget = center && worldToBaseMapNormalized(center, target);
      return {
        similarity: similarityFromSvgMatrix(matrix),
        isParallel: true,
        keepsPlacement: true,
        altitudeGapM: onTarget?.offset ?? 0,
      };
    }
  }

  const similarity = getDefaultPlacement(source, target);
  if (!similarity) return null;
  return {
    similarity,
    isParallel,
    keepsPlacement: false,
    altitudeGapM: 0,
  };
}
