import computeQuadHomography, {
  applyHomography,
} from "../../orthophotos/utils/computeQuadHomography.js";
import { mat3Invert, mat3Multiply } from "../../photoPlans/utils/mat3.js";

// Rectification ("redressement") of a photo from a quadrilateral drawn on a
// REAL RECTANGLE of the photographed plane (tiles, a door, a wall panel...).
// The 4 edges are 2 pairs of vanishing lines: the homography sending the
// quad onto a rectangle removes the perspective of the whole plane.
//
// `quad` = [topLeft, topRight, bottomRight, bottomLeft] in image px.
// Returns null when the quad is degenerate, else
//   {
//     H,     // image px -> output px (row-major Array(9))
//     Hinv,  // output px -> image px
//     width, height, // output size, px
//     rect,  // { x, y, width, height } of the drawn rectangle, output px
//   }
//
// The proportions of the rectangle are unknown a priori: they are recovered
// from the quad itself (Zhang & He, "Whiteboard scanning and image
// enhancement", 2007), assuming square pixels and a principal point at the
// image centre. Without perspective (parallel edges) the focal length cannot
// be estimated and the on-screen proportions are kept.

// The output keeps what surrounds the rectangle, up to this many rectangle
// sizes on each side: close to the horizon the plane stretches to infinity.
const MAX_MARGIN_FACTOR = 4;
const DEFAULT_MAX_OUTPUT_DIM_PX = 2560;
const EPS = 1e-9;

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// width / height of the real rectangle
export function estimateQuadAspectRatio(quad, imageSize) {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const fallback =
    (distance(topLeft, topRight) + distance(bottomLeft, bottomRight)) /
    (distance(topLeft, bottomLeft) + distance(topRight, bottomRight));

  const u0 = imageSize.width / 2;
  const v0 = imageSize.height / 2;
  const toH = (p) => [p.x - u0, p.y - v0, 1];
  const m1 = toH(bottomLeft);
  const m2 = toH(bottomRight);
  const m3 = toH(topLeft);
  const m4 = toH(topRight);

  const denominator2 = dot(cross(m2, m4), m3);
  const denominator3 = dot(cross(m3, m4), m2);
  if (Math.abs(denominator2) < EPS || Math.abs(denominator3) < EPS) {
    return fallback;
  }
  const k2 = dot(cross(m1, m4), m3) / denominator2;
  const k3 = dot(cross(m1, m4), m2) / denominator3;
  // width and height directions of the rectangle, up to the focal length
  const n2 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1];
  const n3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1];

  const scale = Math.max(imageSize.width, imageSize.height);
  const hasPerspective =
    Math.abs(n2[2]) > 1e-4 / scale && Math.abs(n3[2]) > 1e-4 / scale;
  let ratio2;
  if (hasPerspective) {
    const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
    // an implausible focal length (quad not drawn on a rectangle): fallback
    if (!(f2 > (scale * 0.1) ** 2) || !(f2 < (scale * 50) ** 2)) {
      return fallback;
    }
    ratio2 =
      (n2[0] ** 2 + n2[1] ** 2 + n2[2] ** 2 * f2) /
      (n3[0] ** 2 + n3[1] ** 2 + n3[2] ** 2 * f2);
  } else {
    ratio2 = (n2[0] ** 2 + n2[1] ** 2) / (n3[0] ** 2 + n3[1] ** 2);
  }
  const ratio = Math.sqrt(ratio2);
  return Number.isFinite(ratio) && ratio > 0.02 && ratio < 50
    ? ratio
    : fallback;
}

export default function computeImageRectification({
  quad,
  imageSize,
  maxOutputDimPx = DEFAULT_MAX_OUTPUT_DIM_PX,
}) {
  if (!Array.isArray(quad) || quad.length !== 4) return null;
  if (!(imageSize?.width > 0) || !(imageSize?.height > 0)) return null;

  // unit square -> quad, inverted: image px -> unit square
  const unitToImage = computeQuadHomography(quad);
  const imageToUnit = unitToImage && mat3Invert(unitToImage);
  if (!imageToUnit) return null;

  // rectangle size, at the resolution of its longest drawn edge
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const ratio = estimateQuadAspectRatio(quad, imageSize);
  const drawnWidth = Math.max(
    distance(topLeft, topRight),
    distance(bottomLeft, bottomRight)
  );
  const drawnHeight = Math.max(
    distance(topLeft, bottomLeft),
    distance(topRight, bottomRight)
  );
  let rectWidth = drawnWidth;
  let rectHeight = rectWidth / ratio;
  if (rectHeight < drawnHeight) {
    rectHeight = drawnHeight;
    rectWidth = rectHeight * ratio;
  }
  if (!(rectWidth > 2) || !(rectHeight > 2)) return null;

  // extent of the whole photo in the rectangle frame, limited around it
  const imageToRect = mat3Multiply(
    [rectWidth, 0, 0, 0, rectHeight, 0, 0, 0, 1],
    imageToUnit
  );
  const center = {
    x: (topLeft.x + topRight.x + bottomRight.x + bottomLeft.x) / 4,
    y: (topLeft.y + topRight.y + bottomRight.y + bottomLeft.y) / 4,
  };
  const wSign = Math.sign(
    imageToRect[6] * center.x + imageToRect[7] * center.y + imageToRect[8]
  );
  const limits = {
    minX: -MAX_MARGIN_FACTOR * rectWidth,
    maxX: (1 + MAX_MARGIN_FACTOR) * rectWidth,
    minY: -MAX_MARGIN_FACTOR * rectHeight,
    maxY: (1 + MAX_MARGIN_FACTOR) * rectHeight,
  };
  const corners = [
    { x: 0, y: 0 },
    { x: imageSize.width, y: 0 },
    { x: imageSize.width, y: imageSize.height },
    { x: 0, y: imageSize.height },
  ];
  let minX = 0;
  let maxX = rectWidth;
  let minY = 0;
  let maxY = rectHeight;
  let beyondHorizon = false;
  corners.forEach((corner) => {
    const w =
      imageToRect[6] * corner.x + imageToRect[7] * corner.y + imageToRect[8];
    const point =
      Math.sign(w) === wSign && applyHomography(imageToRect, corner);
    if (!point) {
      beyondHorizon = true;
      return;
    }
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  });
  if (beyondHorizon) ({ minX, maxX, minY, maxY } = limits);
  minX = Math.max(minX, limits.minX);
  maxX = Math.min(maxX, limits.maxX);
  minY = Math.max(minY, limits.minY);
  maxY = Math.min(maxY, limits.maxY);

  const scale = Math.min(
    1,
    maxOutputDimPx / Math.max(maxX - minX, maxY - minY)
  );
  const width = Math.max(2, Math.round((maxX - minX) * scale));
  const height = Math.max(2, Math.round((maxY - minY) * scale));

  // image px -> output px: rectangle frame, then translate + scale
  const H = mat3Multiply(
    [scale, 0, -minX * scale, 0, scale, -minY * scale, 0, 0, 1],
    imageToRect
  );
  const Hinv = mat3Invert(H);
  if (!Hinv) return null;

  return {
    H,
    Hinv,
    width,
    height,
    rect: {
      x: -minX * scale,
      y: -minY * scale,
      width: rectWidth * scale,
      height: rectHeight * scale,
    },
  };
}
