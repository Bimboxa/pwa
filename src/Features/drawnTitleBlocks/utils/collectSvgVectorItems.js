import { parseCssColor } from "Features/portfolioEditor/utils/freeTextVectorStyle";

// Generic « rendered SVG → vector items » reader, used to export a drawn
// title block as vector content: every primitive under `scopeEl` (path, line,
// rect, circle, ellipse, polyline, polygon, image, text) is read from the
// DOM as rendered — geometry in its own user units + the matrix to the root
// svg (1 unit = 1 pt of the page), paint from the computed style. What you
// see is what you export, whatever the annotation type behind the node.
//
// Left to the caller: FREE_TEXT boxes (collectFreeTextVectorItems, skipped
// here). Not supported: clip paths, masks, patterns / gradients (a `url()`
// paint is dropped), filters, fill-rule evenodd.

const SHAPE_SELECTOR =
  "path, line, rect, circle, ellipse, polyline, polygon, image, text";
const SKIPPED_ANCESTORS =
  'defs, clipPath, mask, pattern, marker, symbol, foreignObject, [data-annotation-type="FREE_TEXT"]';

const num = (el, name) => parseFloat(el.getAttribute(name)) || 0;

function ellipsePath(cx, cy, rx, ry) {
  if (!(rx > 0) || !(ry > 0)) return null;
  return (
    `M ${cx - rx} ${cy} ` +
    `A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} ` +
    `A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`
  );
}

function rectPath(el) {
  const x = num(el, "x");
  const y = num(el, "y");
  const w = num(el, "width");
  const h = num(el, "height");
  if (!(w > 0) || !(h > 0)) return null;
  let rx = num(el, "rx");
  let ry = num(el, "ry");
  if (rx && !ry) ry = rx;
  if (ry && !rx) rx = ry;
  rx = Math.min(rx, w / 2);
  ry = Math.min(ry, h / 2);
  if (!(rx > 0) || !(ry > 0))
    return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
  return (
    `M ${x + rx} ${y} L ${x + w - rx} ${y} ` +
    `A ${rx} ${ry} 0 0 1 ${x + w} ${y + ry} L ${x + w} ${y + h - ry} ` +
    `A ${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h} L ${x + rx} ${y + h} ` +
    `A ${rx} ${ry} 0 0 1 ${x} ${y + h - ry} L ${x} ${y + ry} ` +
    `A ${rx} ${ry} 0 0 1 ${x + rx} ${y} Z`
  );
}

function pointsPath(el, close) {
  const points = Array.from(el.points ?? []);
  if (points.length < 2) return null;
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");
  return close ? `${d} Z` : d;
}

function getPathD(el) {
  switch (el.tagName.toLowerCase()) {
    case "path":
      return el.getAttribute("d") || null;
    case "line":
      return `M ${num(el, "x1")} ${num(el, "y1")} L ${num(el, "x2")} ${num(el, "y2")}`;
    case "rect":
      return rectPath(el);
    case "circle":
      return ellipsePath(
        num(el, "cx"),
        num(el, "cy"),
        num(el, "r"),
        num(el, "r")
      );
    case "ellipse":
      return ellipsePath(
        num(el, "cx"),
        num(el, "cy"),
        num(el, "rx"),
        num(el, "ry")
      );
    case "polyline":
      return pointsPath(el, false);
    case "polygon":
      return pointsPath(el, true);
    default:
      return null;
  }
}

// Alpha of a computed color ("rgba(r, g, b, a)" / "rgb(r g b / a)"), 1 when
// absent.
function getColorAlpha(value) {
  const text = String(value ?? "");
  if (!text.startsWith("rgb")) return 1;
  const parts = text.match(/[\d.]+%?/g) ?? [];
  if (parts.length < 4) return 1;
  const raw = parts[3];
  const alpha = raw.endsWith("%") ? parseFloat(raw) / 100 : parseFloat(raw);
  return Number.isFinite(alpha) ? alpha : 1;
}

// Paint (fill / stroke) from a computed value: {color, opacity} or null.
function getPaint(value, opacityValue) {
  if (!value || value === "none" || String(value).startsWith("url(")) {
    return null;
  }
  const color = parseCssColor(value);
  if (!color) return null;
  const opacity = getColorAlpha(value) * (parseFloat(opacityValue) || 0);
  return opacity > 0 ? { color, opacity } : null;
}

// Whether the element is rendered, and the product of the group opacities
// from the element up to the scope.
function getVisibility(el, scopeEl) {
  let opacity = 1;
  let node = el;
  while (node && node !== scopeEl.parentNode) {
    const cs = getComputedStyle(node);
    if (cs.display === "none") return null;
    if (node === el && cs.visibility === "hidden") return null;
    opacity *= parseFloat(cs.opacity);
    if (!(opacity > 0)) return null;
    node = node.parentNode;
  }
  return opacity;
}

/**
 * @param {SVGSVGElement} rootSvg - svg whose user units are page points
 * @param {Element} [scopeEl] - subtree to read (defaults to the whole svg)
 * @returns {Object[]} items, in document order:
 *   {kind: "path", d, matrix, fill, stroke, strokeWidth, dash, lineCap}
 *   {kind: "image", href, x, y, width, height, matrix, opacity}
 *   {kind: "text", text, x, y, fontSize, bold, italic, color, opacity, matrix}
 * `matrix` = [a, b, c, d, e, f]: element user units → page points (top-left
 * origin, y down). fill / stroke = {color: {r,g,b}, opacity} | null.
 */
export default function collectSvgVectorItems(rootSvg, scopeEl = rootSvg) {
  const rootCtm = rootSvg?.getScreenCTM?.();
  if (!rootCtm) return [];
  const screenToPage = rootCtm.inverse();

  const items = [];
  scopeEl.querySelectorAll(SHAPE_SELECTOR).forEach((el) => {
    if (el.closest(SKIPPED_ANCESTORS)) return;
    const ctm = el.getScreenCTM?.();
    if (!ctm) return;
    const groupOpacity = getVisibility(el, scopeEl);
    if (groupOpacity == null) return;

    const m = screenToPage.multiply(ctm);
    const matrix = [m.a, m.b, m.c, m.d, m.e, m.f];
    const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    if (!(scale > 0)) return;
    const cs = getComputedStyle(el);
    const tag = el.tagName.toLowerCase();

    if (tag === "image") {
      const href =
        el.getAttribute("href") || el.getAttribute("xlink:href") || null;
      const width = num(el, "width");
      const height = num(el, "height");
      if (!href || !(width > 0) || !(height > 0)) return;
      items.push({
        kind: "image",
        href,
        x: num(el, "x"),
        y: num(el, "y"),
        width,
        height,
        matrix,
        opacity: groupOpacity,
      });
      return;
    }

    if (tag === "text") {
      const text = el.textContent ?? "";
      const paint = getPaint(cs.fill, cs.fillOpacity);
      if (!text.trim() || !paint) return;
      let bbox;
      try {
        bbox = el.getBBox();
      } catch {
        return;
      }
      const weight = String(cs.fontWeight || "400");
      items.push({
        kind: "text",
        text,
        // left edge + approximate baseline of the rendered text
        x: bbox.x,
        y: bbox.y + bbox.height * 0.8,
        fontSize: parseFloat(cs.fontSize) || 12,
        bold: weight === "bold" || parseInt(weight, 10) >= 600,
        italic: cs.fontStyle === "italic",
        color: paint.color,
        opacity: paint.opacity * groupOpacity,
        matrix,
      });
      return;
    }

    const d = getPathD(el);
    if (!d) return;
    const fill = getPaint(cs.fill, cs.fillOpacity);
    let stroke = getPaint(cs.stroke, cs.strokeOpacity);
    // a "non-scaling-stroke" width is in page units already: brought back to
    // the element units, the matrix scales it up again at draw time
    const unit = cs.vectorEffect === "non-scaling-stroke" ? 1 / scale : 1;
    const strokeWidth = (parseFloat(cs.strokeWidth) || 0) * unit;
    if (!(strokeWidth > 0)) stroke = null;
    if (!fill && !stroke) return;

    const dash =
      cs.strokeDasharray && cs.strokeDasharray !== "none"
        ? cs.strokeDasharray
            .split(/[\s,]+/)
            .map((v) => parseFloat(v) * unit)
            .filter((v) => Number.isFinite(v) && v >= 0)
        : [];

    items.push({
      kind: "path",
      d,
      matrix,
      fill: fill && { ...fill, opacity: fill.opacity * groupOpacity },
      stroke: stroke && { ...stroke, opacity: stroke.opacity * groupOpacity },
      strokeWidth,
      dash: dash.some((v) => v > 0) ? dash : null,
      lineCap: cs.strokeLinecap || "butt",
    });
  });
  return items;
}
