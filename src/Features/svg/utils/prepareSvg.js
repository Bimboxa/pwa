import {
  IDENTITY_MATRIX,
  multiply,
  transform,
} from "../../vectorImport/utils/vectorGeometry.js";
import createVectorDrawingBuilder from "../../vectorImport/utils/createVectorDrawingBuilder.js";
import { MAX_VECTOR_OBJECTS } from "../../vectorImport/utils/vectorDrawingLimits.js";
import measureTextWidth from "../../vectorImport/utils/measureTextWidth.js";
import parseSvgXml, { elementChildren } from "./parseSvgXml.js";
import { parseNumbers, parseSvgTransform } from "./svgTransform.js";
import { parseSvgPath } from "./svgPath.js";
import {
  getOwnDeclarations,
  parseSvgLength,
  parseSvgOpacity,
  parseSvgPaint,
  parseSvgStyleSheet,
} from "./svgStyle.js";
import {
  GROUP_TAGS,
  NON_RENDERED_TAGS,
  getSvgLayerEntries,
} from "./svgLayers.js";

const SHAPE_TAGS = new Set([
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
]);
const HATCH_FALLBACK_COLOR = "#808080";
const INITIAL_STATE = {
  fill: "#000000",
  stroke: null,
  strokeWidth: 1,
  fillOpacity: 1,
  strokeOpacity: 1,
  opacity: 1,
  color: "#000000",
  fontSize: 16,
  textAnchor: "start",
  hidden: false,
};

export function decodeSvg(input) {
  const text =
    typeof input === "string" ? input : new TextDecoder("utf-8").decode(input);
  return text.replace(/^\uFEFF/, "");
}

function signedArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function isInside(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

// Basic shapes share the path sampler through their equivalent path data.
function shapePathData(node, length) {
  const a = node.attrs;
  const n = (name, axis) => length(a[name], axis) || 0;
  if (node.tag === "path") return a.d ?? "";
  if (node.tag === "line")
    return `M${n("x1", "x")} ${n("y1", "y")}L${n("x2", "x")} ${n("y2", "y")}`;
  if (node.tag === "polyline" || node.tag === "polygon") {
    const numbers = parseNumbers(a.points);
    if (numbers.length < 4) return "";
    numbers.length -= numbers.length % 2;
    return `M${numbers.join(" ")}${node.tag === "polygon" ? "Z" : ""}`;
  }
  if (node.tag === "rect") {
    const x = n("x", "x"),
      y = n("y", "y"),
      w = n("width", "x"),
      h = n("height", "y");
    if (!(w > 0 && h > 0)) return "";
    let rx = a.rx != null ? n("rx", "x") : a.ry != null ? n("ry", "y") : 0;
    let ry = a.ry != null ? n("ry", "y") : rx;
    rx = Math.min(Math.max(rx, 0), w / 2);
    ry = Math.min(Math.max(ry, 0), h / 2);
    if (!rx || !ry) return `M${x} ${y}h${w}v${h}h${-w}Z`;
    return (
      `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}` +
      `v${h - 2 * ry}a${rx} ${ry} 0 0 1 ${-rx} ${ry}` +
      `h${2 * rx - w}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}` +
      `v${2 * ry - h}a${rx} ${ry} 0 0 1 ${rx} ${-ry}Z`
    );
  }
  const cx = n("cx", "x"),
    cy = n("cy", "y");
  const rx = node.tag === "circle" ? n("r", "x") : n("rx", "x");
  const ry = node.tag === "circle" ? rx : n("ry", "y");
  if (!(rx > 0 && ry > 0)) return "";
  return (
    `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0` +
    `a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`
  );
}

function collectText(node, out = []) {
  for (const child of node.children) {
    if (typeof child === "string") out.push(child);
    else if (child.tag === "tspan" || child.tag === "a")
      collectText(child, out);
  }
  return out;
}

const cleanText = (value) => value.replace(/\s+/g, " ").trim();

// Parses an SVG document into the neutral vector drawing, in the SVG's own
// user units with Y pointing down. `bounds` is the viewBox, so the frame
// matches a native rasterization of the file.
export default function prepareSvg(input) {
  const root = parseSvgXml(decodeSvg(input));
  if (!root) throw new Error("Le fichier n’est pas un SVG valide.");

  const builder = createVectorDrawingBuilder({
    tooDetailedMessage:
      "Ce SVG est trop détaillé. Importez une sélection plus petite.",
  });
  const { skip, warn } = builder;

  // document index: ids and style sheets
  const byId = new Map();
  let css = "";
  (function index(node) {
    if (node.attrs.id && !byId.has(node.attrs.id))
      byId.set(node.attrs.id, node);
    if (node.tag === "style")
      css += node.children.filter((c) => typeof c === "string").join("\n");
    for (const child of elementChildren(node)) index(child);
  })(root);
  const rules = parseSvgStyleSheet(css);
  if (/@import|@media|[>+~[]/.test(css.replace(/\/\*[\s\S]*?\*\//g, "")))
    warn("Feuilles de style complexes : styles partiellement appliqués");

  // viewport
  const viewBoxNumbers = parseNumbers(root.attrs.viewBox);
  const width = parseSvgLength(root.attrs.width),
    height = parseSvgLength(root.attrs.height);
  let viewBox = null;
  if (
    viewBoxNumbers.length === 4 &&
    viewBoxNumbers[2] > 0 &&
    viewBoxNumbers[3] > 0
  )
    viewBox = {
      minX: viewBoxNumbers[0],
      minY: viewBoxNumbers[1],
      maxX: viewBoxNumbers[0] + viewBoxNumbers[2],
      maxY: viewBoxNumbers[1] + viewBoxNumbers[3],
    };
  else if (
    width > 0 &&
    height > 0 &&
    !/%/.test(`${root.attrs.width}${root.attrs.height}`)
  )
    viewBox = { minX: 0, minY: 0, maxX: width, maxY: height };
  const reference = {
    x: viewBox ? viewBox.maxX - viewBox.minX : 0,
    y: viewBox ? viewBox.maxY - viewBox.minY : 0,
  };

  const resolveState = (node, parent) => {
    const own = getOwnDeclarations(node, rules);
    const state = { ...parent };
    if (own.color != null)
      state.color = parseSvgPaint(own.color) ?? state.color;
    if (own["font-size"] != null) {
      const size = parseSvgLength(own["font-size"], {
        reference: parent.fontSize,
        fontSize: parent.fontSize,
      });
      if (size > 0) state.fontSize = size;
    }
    const length = (value) =>
      parseSvgLength(value, {
        reference: Math.hypot(reference.x, reference.y) / Math.SQRT2,
        fontSize: state.fontSize,
      });
    if (own.fill != null && own.fill !== "inherit")
      state.fill = parseSvgPaint(own.fill, state.color);
    if (own.stroke != null && own.stroke !== "inherit")
      state.stroke = parseSvgPaint(own.stroke, state.color);
    if (own["stroke-width"] != null) {
      const strokeWidth = length(own["stroke-width"]);
      if (strokeWidth >= 0) state.strokeWidth = strokeWidth;
    }
    if (own["fill-opacity"] != null)
      state.fillOpacity = parseSvgOpacity(own["fill-opacity"]);
    if (own["stroke-opacity"] != null)
      state.strokeOpacity = parseSvgOpacity(own["stroke-opacity"]);
    if (own["text-anchor"] != null) state.textAnchor = own["text-anchor"];
    // opacity is not inherited: it compounds down the tree
    state.opacity = parent.opacity * parseSvgOpacity(own.opacity);
    if (own.visibility != null)
      state.hidden = ["hidden", "collapse"].includes(own.visibility);
    return { state, displayNone: own.display === "none" };
  };

  const paintColor = (paint) => {
    if (!paint) return null;
    if (typeof paint === "string") return paint;
    // paint server: a pattern becomes the app hatching in its ink color
    const server = byId.get(paint.url);
    if (server?.tag === "pattern") {
      let color = null;
      (function find(node) {
        for (const child of elementChildren(node)) {
          if (color) return;
          const own = getOwnDeclarations(child, rules);
          const paint =
            parseSvgPaint(own.stroke) ?? parseSvgPaint(own.fill ?? "none");
          if (typeof paint === "string") color = paint;
          else find(child);
        }
      })(server);
      return color ?? HATCH_FALLBACK_COLOR;
    }
    warn("Dégradés remplacés par une couleur unie");
    return HATCH_FALLBACK_COLOR;
  };
  const isPattern = (paint) =>
    typeof paint === "object" && byId.get(paint?.url)?.tag === "pattern";

  let visited = 0;
  const addObject = (object, node, layer, elementId) => {
    const added = builder.addObject({
      ...object,
      layer,
      elementId: node.attrs.id ?? elementId ?? "",
      sourceType: node.tag,
    });
    const layerRow = builder.getLayer(layer);
    // Swatch of the layer: its first ink that shows on a white sheet.
    if (added && (layerRow.count === 1 || layerRow.color === "#ffffff"))
      layerRow.color = object.color;
  };

  const emitShape = (node, state, matrix, layer, elementId) => {
    const length = (value, axis) =>
      parseSvgLength(value, {
        reference: reference[axis],
        fontSize: state.fontSize,
      });
    const subpaths = parseSvgPath(shapePathData(node, length)).filter(
      (path) => path.points.length >= 2
    );
    if (!subpaths.length) {
      skip("Géométries invalides");
      return;
    }
    const scale = Math.sqrt(
      Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2])
    );
    const fillColor = node.tag === "line" ? null : paintColor(state.fill);
    const strokeColor = paintColor(state.stroke);
    const fillOpacity = state.fillOpacity * state.opacity;
    const strokeOpacity = state.strokeOpacity * state.opacity;
    const strokeStyle = strokeColor && {
      strokeColor,
      strokeWidth: state.strokeWidth * scale,
      strokeOpacity,
    };
    if (!fillColor && !strokeColor) {
      skip("Formes sans trait ni remplissage");
      return;
    }
    const rings = subpaths.map((path) => ({
      ...path,
      points: path.points.map((p) => transform(p, matrix)),
    }));
    if (rings.some((ring) => ring.curved)) builder.countCurve();
    const polyline = (ring) =>
      addObject(
        {
          kind: "POLYLINE",
          points: ring.points,
          closed: ring.closed,
          color: strokeColor,
          ...strokeStyle,
        },
        node,
        layer,
        elementId
      );
    if (!fillColor) {
      rings.forEach(polyline);
      return;
    }
    // Filled subpaths: the larger rings are outlines, the rings they
    // contain are holes (one nesting level, as the even-odd rule draws it).
    const fillable = [];
    for (const ring of rings) {
      const area = Math.abs(signedArea(ring.points));
      if (ring.points.length >= 3 && area > 1e-12)
        fillable.push({ ...ring, area, holes: [] });
      else if (strokeColor) polyline(ring);
      else skip("Remplissages sans surface");
    }
    fillable.sort((a, b) => b.area - a.area);
    const outers = [];
    for (const ring of fillable) {
      const host = outers.find(
        (outer) =>
          isInside(ring.points[0], outer.points) &&
          !outer.holes.some((hole) => isInside(ring.points[0], hole.points))
      );
      if (host) host.holes.push(ring);
      else outers.push(ring);
    }
    const pattern = isPattern(state.fill);
    if (pattern) warn("Motifs remplacés par des hachures diagonales");
    for (const outer of outers) {
      const allClosed =
        outer.closed && outer.holes.every((hole) => hole.closed);
      addObject(
        {
          kind: "POLYGON",
          closed: true,
          points: outer.points,
          holes: outer.holes.map((hole) => hole.points),
          color: fillColor,
          fillColor,
          fillType: pattern ? "HATCHING" : "SOLID",
          fillOpacity,
          // An open filled path is only stroked along its drawn part.
          ...(strokeColor && allClosed ? strokeStyle : { strokeOpacity: 0 }),
        },
        node,
        layer,
        elementId
      );
      if (strokeColor && !allClosed) [outer, ...outer.holes].forEach(polyline);
    }
  };

  const emitText = (node, state, matrix, layer, elementId) => {
    const color = paintColor(state.fill) ?? paintColor(state.stroke);
    if (!color) {
      skip("Textes sans couleur");
      return;
    }
    const fontSize = state.fontSize;
    const length = (value, axis) =>
      parseSvgLength(
        String(value ?? "")
          .trim()
          .split(/[\s,]+/)[0],
        {
          reference: reference[axis],
          fontSize,
        }
      );
    const x = length(node.attrs.x, "x") || 0,
      y = length(node.attrs.y, "y") || 0;
    // A tspan that repositions itself (x, y or dy) starts a new line.
    const lines = [{ text: "", y }];
    for (const child of node.children) {
      if (typeof child === "string") {
        lines[lines.length - 1].text += child;
        continue;
      }
      if (child.tag !== "tspan" && child.tag !== "a") continue;
      const text = collectText(child).join("");
      const previous = lines[lines.length - 1];
      const dy = length(child.attrs.dy, "y");
      const ownY = length(child.attrs.y, "y");
      const moves =
        child.attrs.x != null || Number.isFinite(ownY) || (dy && dy !== 0);
      if (moves && cleanText(previous.text)) {
        lines.push({
          text,
          y: Number.isFinite(ownY) ? ownY : previous.y + (dy || 0),
        });
      } else {
        if (moves)
          previous.y = Number.isFinite(ownY) ? ownY : previous.y + (dy || 0);
        previous.text += text;
      }
    }
    const kept = lines
      .map((line) => ({ ...line, text: cleanText(line.text) }))
      .filter((line) => line.text);
    if (!kept.length) {
      skip("Textes vides");
      return;
    }
    const textLength =
      kept.length === 1 ? length(node.attrs.textLength, "x") : NaN;
    const localWidth =
      textLength > 0
        ? textLength
        : Math.max(
            ...kept.map((line) => measureTextWidth(line.text, fontSize))
          );
    const anchor = state.textAnchor;
    const h = anchor === "middle" ? 0.5 : anchor === "end" ? 1 : 0;
    const firstY = kept[0].y,
      lastY = kept[kept.length - 1].y;
    // Baseline → visual middle of the line: roughly a third of the size.
    const center = transform(
      {
        x: x + localWidth * (0.5 - h),
        y: (firstY + lastY) / 2 - fontSize * 0.35,
      },
      matrix
    );
    const sx = Math.hypot(matrix[0], matrix[1]),
      sy = Math.hypot(matrix[2], matrix[3]);
    if (!(sx > 0 && sy > 0)) {
      skip("Géométries invalides");
      return;
    }
    if (
      matrix[0] * matrix[3] - matrix[1] * matrix[2] < 0 ||
      Math.abs(sx - sy) > 1e-6 * Math.max(sx, sy)
    )
      warn("Textes étirés ou miroirs : mise en forme simplifiée");
    const rotation = Math.atan2(matrix[1], matrix[0]);
    const textWidth = localWidth * sx,
      textHeight = fontSize * sy;
    const boxHeight = kept.length * textHeight * 1.2;
    const c = Math.cos(rotation),
      s = Math.sin(rotation);
    const points = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([px, py]) => ({
      x: center.x + (c * px * textWidth) / 2 - (s * py * boxHeight) / 2,
      y: center.y + (s * px * textWidth) / 2 + (c * py * boxHeight) / 2,
    }));
    addObject(
      {
        kind: "TEXT",
        points,
        center,
        text: kept.map((line) => line.text).join("\n"),
        textHeight,
        textWidth,
        rotation,
        textAlign: h === 0.5 ? "CENTER" : h === 1 ? "RIGHT" : "LEFT",
        color,
      },
      node,
      layer,
      elementId
    );
  };

  const visit = (node, parentState, parentMatrix, layer, elementId, stack) => {
    if (++visited > MAX_VECTOR_OBJECTS * 4)
      throw new Error(
        "Ce SVG contient trop d’objets. Importez une sélection plus petite."
      );
    if (NON_RENDERED_TAGS.has(node.tag)) return;
    const { state, displayNone } = resolveState(node, parentState);
    if (displayNone || state.hidden) {
      skip("Objets invisibles");
      return;
    }
    if (node.attrs["clip-path"] || node.attrs.mask)
      warn("Masques et découpes ignorés");
    const matrix = multiply(
      parentMatrix,
      parseSvgTransform(node.attrs.transform)
    );
    const id = node.attrs.id ?? elementId;
    if (GROUP_TAGS.has(node.tag)) {
      let local = matrix;
      if (node.tag === "svg") {
        // nested viewport: its offset only, not its own viewBox scaling
        const x = parseSvgLength(node.attrs.x) || 0,
          y = parseSvgLength(node.attrs.y) || 0;
        local = multiply(matrix, [1, 0, 0, 1, x, y]);
        if (node.attrs.viewBox) warn("Vues imbriquées : échelle ignorée");
      }
      for (const child of elementChildren(node))
        visit(child, state, local, layer, id, stack);
      return;
    }
    if (node.tag === "use") {
      const href = node.attrs.href ?? node.attrs["xlink:href"] ?? "";
      const target = byId.get(href.replace(/^#/, ""));
      if (!target || stack.includes(target) || stack.length >= 16) {
        skip("Symboles absents ou récursifs");
        return;
      }
      const x = parseSvgLength(node.attrs.x) || 0,
        y = parseSvgLength(node.attrs.y) || 0;
      const local = multiply(matrix, [1, 0, 0, 1, x, y]);
      const nextStack = [...stack, target];
      if (target.tag === "symbol" || target.tag === "svg") {
        if (target.attrs.viewBox) warn("Vues imbriquées : échelle ignorée");
        const { state: targetState } = resolveState(target, state);
        for (const child of elementChildren(target))
          visit(child, targetState, local, layer, id, nextStack);
      } else visit(target, state, local, layer, id, nextStack);
      return;
    }
    if (SHAPE_TAGS.has(node.tag)) emitShape(node, state, matrix, layer, id);
    else if (node.tag === "text") emitText(node, state, matrix, layer, id);
    else if (node.tag === "image") skip("Images incorporées");
    else skip(`<${node.tag}>`);
  };

  // layers: the wrapper groups only carry style and transform
  const { wrappers, entries } = getSvgLayerEntries(root);
  let state = INITIAL_STATE,
    matrix = IDENTITY_MATRIX;
  for (const wrapper of wrappers) {
    state = resolveState(wrapper, state).state;
    if (wrapper !== root)
      matrix = multiply(matrix, parseSvgTransform(wrapper.attrs.transform));
  }
  for (const { node, layerName } of entries) {
    builder.getLayer(layerName);
    // A hidden top-level group is a hidden layer: imported, initially off.
    const own = getOwnDeclarations(node, rules);
    let layerNode = node;
    if (node.tag === "g" && own.display === "none") {
      builder.getLayer(layerName).visible = false;
      const attrs = { ...node.attrs };
      delete attrs.display;
      if (attrs.style)
        attrs.style = attrs.style.replace(/display\s*:\s*none\s*;?/i, "");
      layerNode = { ...node, attrs };
    }
    visit(layerNode, state, matrix, layerName, null, []);
  }

  if (!builder.objects.length)
    throw new Error(
      `Aucune géométrie compatible. Objets rencontrés : ${Object.keys(builder.skipped).join(", ") || "aucun"}.`
    );
  const bounds = viewBox ?? builder.getObjectsBounds();
  return builder.build({ bounds, hasViewBox: Boolean(viewBox) });
}
