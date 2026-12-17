// Reads the vector paths of a PDF page from its pdf.js operator list
// (`page.getOperatorList()`): what is stroked or filled, with its colours,
// its line width and its layer (optional content group). Text, images,
// shadings and clipping paths are left out — the image of the page carries
// them.
//
// pdf.js v5 format: every path arrives as ONE `constructPath` operator,
// `[paintOp, [Float32Array | null], minMax]`, the buffer being a flat list
// of DRAW_* codes followed by their coordinates (rectangles are already
// expanded). Colours arrive as `[r, g, b]` (0–255) whatever the colour space
// of the file.
//
// Pure (node-tested): the operator list, the OPS table and the viewport
// transform are given. Coordinates are returned in the viewport frame at
// scale 1 (page points, Y down, page rotation applied).
//
// Returns { paths, hasLayers }, a path being
//   { rings: [Float32Array of x, y], closed: [boolean], layer,
//     strokeColor: "#rrggbb" | null, fillColor: "#rrggbb" | null,
//     lineWidth, bounds: [minX, minY, maxX, maxY], size }
// `strokeColor` / `fillColor` are null when the path is not stroked / filled.

// DrawOPS of pdf.js (not exported by the library).
const DRAW_MOVE_TO = 0;
const DRAW_LINE_TO = 1;
const DRAW_CURVE_TO = 2;
const DRAW_CLOSE_PATH = 3;

export const NO_LAYER_NAME = "Sans calque";

const MIN_CURVE_STEPS = 2;
const MAX_CURVE_STEPS = 16;
// one chord every ~3 page points of control polygon
const CURVE_STEP_LENGTH = 3;

const multiply = (m1, m2) => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];

const toHex = (args) =>
  "#" +
  [args[0], args[1], args[2]]
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, "0")
    )
    .join("");

export default function extractPdfPageVectors({
  fnArray,
  argsArray,
  OPS,
  viewportTransform,
  getLayerName = () => null,
}) {
  const strokeOps = new Set([OPS.stroke, OPS.closeStroke]);
  const fillOps = new Set([OPS.fill, OPS.eoFill]);
  const bothOps = new Set([
    OPS.fillStroke,
    OPS.eoFillStroke,
    OPS.closeFillStroke,
    OPS.closeEOFillStroke,
  ]);

  let state = {
    ctm: [1, 0, 0, 1, 0, 0],
    lineWidth: 1,
    strokeColor: "#000000",
    fillColor: "#000000",
  };
  const stateStack = [];
  const layerStack = [];
  let hasLayers = false;
  const paths = [];

  const getLayer = () => {
    for (let i = layerStack.length - 1; i >= 0; i--)
      if (layerStack[i]) return layerStack[i];
    return NO_LAYER_NAME;
  };

  const addPath = (buffer, stroked, filled) => {
    const matrix = multiply(viewportTransform, state.ctm);
    const [a, b, c, d, e, f] = matrix;
    const rings = [];
    const closed = [];
    let ring = null;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    // current point, in the viewport frame
    let cx = 0,
      cy = 0;
    const push = (x, y) => {
      ring.push(x, y);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      cx = x;
      cy = y;
    };
    const endRing = (isClosed) => {
      if (ring && ring.length >= 4) {
        rings.push(new Float32Array(ring));
        closed.push(isClosed);
      }
      ring = null;
    };
    for (let i = 0; i < buffer.length; ) {
      const op = buffer[i++];
      if (op === DRAW_MOVE_TO) {
        endRing(false);
        ring = [];
        const x = buffer[i++],
          y = buffer[i++];
        push(a * x + c * y + e, b * x + d * y + f);
      } else if (op === DRAW_LINE_TO) {
        const x = buffer[i++],
          y = buffer[i++];
        if (!ring) ring = [];
        push(a * x + c * y + e, b * x + d * y + f);
      } else if (op === DRAW_CURVE_TO) {
        const control = [];
        for (let k = 0; k < 3; k++) {
          const x = buffer[i++],
            y = buffer[i++];
          control.push(a * x + c * y + e, b * x + d * y + f);
        }
        if (!ring) ring = [];
        const [x1, y1, x2, y2, x3, y3] = control;
        const x0 = cx,
          y0 = cy;
        const length =
          Math.hypot(x1 - x0, y1 - y0) +
          Math.hypot(x2 - x1, y2 - y1) +
          Math.hypot(x3 - x2, y3 - y2);
        const steps = Math.max(
          MIN_CURVE_STEPS,
          Math.min(MAX_CURVE_STEPS, Math.ceil(length / CURVE_STEP_LENGTH))
        );
        for (let k = 1; k <= steps; k++) {
          const t = k / steps,
            u = 1 - t;
          push(
            u * u * u * x0 +
              3 * u * u * t * x1 +
              3 * u * t * t * x2 +
              t * t * t * x3,
            u * u * u * y0 +
              3 * u * u * t * y1 +
              3 * u * t * t * y2 +
              t * t * t * y3
          );
        }
      } else if (op === DRAW_CLOSE_PATH) {
        endRing(true);
      } else break; // unknown code: stop reading this path
    }
    endRing(false);
    if (!rings.length) return;
    paths.push({
      rings,
      closed,
      layer: getLayer(),
      strokeColor: stroked ? state.strokeColor : null,
      fillColor: filled ? state.fillColor : null,
      lineWidth:
        state.lineWidth * ((Math.hypot(a, b) + Math.hypot(c, d)) / 2 || 1),
      bounds: [minX, minY, maxX, maxY],
      size: Math.max(maxX - minX, maxY - minY),
    });
  };

  for (let index = 0; index < fnArray.length; index++) {
    const fn = fnArray[index];
    const args = argsArray[index];
    switch (fn) {
      case OPS.beginMarkedContent:
        layerStack.push(null);
        break;
      case OPS.beginMarkedContentProps: {
        const name =
          args?.[0] === "OC" && args[1] ? getLayerName(args[1]) : null;
        if (name) hasLayers = true;
        layerStack.push(name || null);
        break;
      }
      case OPS.endMarkedContent:
        layerStack.pop();
        break;
      case OPS.save:
        stateStack.push({ ...state });
        break;
      case OPS.restore:
        if (stateStack.length) state = stateStack.pop();
        break;
      case OPS.transform:
        if (args?.length >= 6) state.ctm = multiply(state.ctm, args);
        break;
      // A form (block of a CAD drawing) has its own matrix and restores the
      // graphics state when it ends.
      case OPS.paintFormXObjectBegin:
        stateStack.push({ ...state });
        if (args?.[0]?.length >= 6) state.ctm = multiply(state.ctm, args[0]);
        break;
      case OPS.paintFormXObjectEnd:
        if (stateStack.length) state = stateStack.pop();
        break;
      case OPS.setLineWidth:
        if (typeof args?.[0] === "number") state.lineWidth = args[0];
        break;
      case OPS.setStrokeRGBColor:
        if (args?.length >= 3) state.strokeColor = toHex(args);
        break;
      case OPS.setFillRGBColor:
        if (args?.length >= 3) state.fillColor = toHex(args);
        break;
      // patterns, shadings: not a plain colour
      case OPS.setStrokeColorN:
      case OPS.setStrokeTransparent:
        state.strokeColor = null;
        break;
      case OPS.setFillColorN:
      case OPS.setFillTransparent:
        state.fillColor = null;
        break;
      case OPS.constructPath: {
        const paintOp = args?.[0];
        const buffer = args?.[1]?.[0];
        if (!buffer?.length) break;
        const both = bothOps.has(paintOp);
        const stroked =
          (both || strokeOps.has(paintOp)) && Boolean(state.strokeColor);
        const filled =
          (both || fillOps.has(paintOp)) && Boolean(state.fillColor);
        if (stroked || filled) addPath(buffer, stroked, filled);
        break;
      }
      default:
        break;
    }
  }
  return { paths, hasLayers };
}
