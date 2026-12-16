import {
  IDENTITY_MATRIX,
  multiply,
} from "../../vectorImport/utils/vectorGeometry.js";

const NUMBER = /[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi;
const FUNCTION = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;

export const parseNumbers = (value = "") =>
  (String(value).match(NUMBER) ?? []).map(Number);

// SVG `transform` attribute → [a, b, c, d, e, f].
export function parseSvgTransform(value) {
  let matrix = IDENTITY_MATRIX;
  if (!value) return matrix;
  FUNCTION.lastIndex = 0;
  let match;
  while ((match = FUNCTION.exec(value))) {
    const n = parseNumbers(match[2]);
    let local = null;
    if (match[1] === "matrix" && n.length === 6) local = n;
    else if (match[1] === "translate" && n.length)
      local = [1, 0, 0, 1, n[0], n[1] ?? 0];
    else if (match[1] === "scale" && n.length)
      local = [n[0], 0, 0, n[1] ?? n[0], 0, 0];
    else if (match[1] === "rotate" && n.length) {
      const angle = (n[0] * Math.PI) / 180;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const cx = n[1] ?? 0,
        cy = n[2] ?? 0;
      local = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
    } else if (match[1] === "skewX" && n.length)
      local = [1, 0, Math.tan((n[0] * Math.PI) / 180), 1, 0, 0];
    else if (match[1] === "skewY" && n.length)
      local = [1, Math.tan((n[0] * Math.PI) / 180), 0, 1, 0, 0];
    if (local) matrix = multiply(matrix, local);
  }
  return matrix;
}
