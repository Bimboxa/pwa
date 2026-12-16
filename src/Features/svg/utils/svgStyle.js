import { parseNumbers } from "./svgTransform.js";

const NAMED_COLORS = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  orange: "#ffa500",
  purple: "#800080",
  pink: "#ffc0cb",
  brown: "#a52a2a",
  cyan: "#00ffff",
  aqua: "#00ffff",
  magenta: "#ff00ff",
  fuchsia: "#ff00ff",
  lime: "#00ff00",
  navy: "#000080",
  teal: "#008080",
  olive: "#808000",
  maroon: "#800000",
  silver: "#c0c0c0",
  gray: "#808080",
  grey: "#808080",
  lightgray: "#d3d3d3",
  lightgrey: "#d3d3d3",
  darkgray: "#a9a9a9",
  darkgrey: "#a9a9a9",
  dimgray: "#696969",
  dimgrey: "#696969",
};
const FALLBACK_COLOR = "#202020";
const hex2 = (value) =>
  Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0");

// Paint value → null (none), { url: id } (paint server) or "#rrggbb".
export function parseSvgPaint(value, currentColor = "#000000") {
  const paint = String(value ?? "").trim();
  const lower = paint.toLowerCase();
  if (!lower || lower === "none" || lower === "transparent") return null;
  const url = /^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/.exec(paint);
  if (url) return { url: url[1] };
  if (lower === "currentcolor") return currentColor;
  if (lower[0] === "#") {
    const digits = lower.slice(1);
    if (/^[0-9a-f]{3,4}$/.test(digits))
      return `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`;
    if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(digits))
      return `#${digits.slice(0, 6)}`;
    return FALLBACK_COLOR;
  }
  const rgb = /^rgba?\(([^)]*)\)/.exec(lower);
  if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return FALLBACK_COLOR;
    return `#${parts
      .slice(0, 3)
      .map((part) =>
        hex2(part.endsWith("%") ? parseFloat(part) * 2.55 : parseFloat(part))
      )
      .join("")}`;
  }
  return NAMED_COLORS[lower] ?? FALLBACK_COLOR;
}

const UNIT_PX = {
  px: 1,
  pt: 96 / 72,
  pc: 16,
  mm: 96 / 25.4,
  cm: 96 / 2.54,
  in: 96,
};

// CSS length → user units. `reference` resolves percentages, `fontSize` em.
export function parseSvgLength(value, { reference = 0, fontSize = 16 } = {}) {
  const match =
    /^\s*([-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?)\s*([a-z%]*)/i.exec(
      String(value ?? "")
    );
  if (!match) return NaN;
  const number = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (!unit) return number;
  if (unit === "%") return (number * reference) / 100;
  if (unit === "em") return number * fontSize;
  if (unit === "ex") return number * fontSize * 0.5;
  return UNIT_PX[unit] != null ? number * UNIT_PX[unit] : number;
}

export function parseSvgOpacity(value) {
  if (value == null || value === "") return 1;
  const text = String(value).trim();
  const number = parseFloat(text);
  if (!Number.isFinite(number)) return 1;
  return Math.max(0, Math.min(1, text.endsWith("%") ? number / 100 : number));
}

export function parseStyleDeclarations(value = "") {
  const declarations = {};
  for (const part of String(value).split(";")) {
    const index = part.indexOf(":");
    if (index < 0) continue;
    const name = part.slice(0, index).trim().toLowerCase();
    if (name) declarations[name] = part.slice(index + 1).trim();
  }
  return declarations;
}

// <style> sheets, simple selectors only: tag, .class, #id and tag.class.
// Returns rules sorted by specificity (tag < class < id).
export function parseSvgStyleSheet(css = "") {
  const rules = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = rule.exec(text))) {
    const declarations = parseStyleDeclarations(match[2]);
    for (const selector of match[1].split(",")) {
      const simple = /^\s*([a-z][\w-]*)?(?:([.#])([\w-]+))?\s*$/i.exec(
        selector
      );
      if (!simple || (!simple[1] && !simple[2])) continue;
      rules.push({
        tag: simple[1] ?? null,
        className: simple[2] === "." ? simple[3] : null,
        id: simple[2] === "#" ? simple[3] : null,
        specificity: simple[2] === "#" ? 2 : simple[2] === "." ? 1 : 0,
        declarations,
      });
    }
  }
  return rules.sort((a, b) => a.specificity - b.specificity);
}

const PRESENTATION = [
  "fill",
  "stroke",
  "stroke-width",
  "fill-opacity",
  "stroke-opacity",
  "opacity",
  "color",
  "font-size",
  "text-anchor",
  "display",
  "visibility",
];

// Own declarations of a node: presentation attributes < sheets < style="".
export function getOwnDeclarations(node, rules) {
  const own = {};
  for (const name of PRESENTATION)
    if (node.attrs[name] != null) own[name] = node.attrs[name];
  if (rules.length) {
    const classes = (node.attrs.class ?? "").split(/\s+/).filter(Boolean);
    for (const rule of rules) {
      if (rule.tag && rule.tag !== node.tag) continue;
      if (rule.className && !classes.includes(rule.className)) continue;
      if (rule.id && rule.id !== node.attrs.id) continue;
      Object.assign(own, rule.declarations);
    }
  }
  if (node.attrs.style)
    Object.assign(own, parseStyleDeclarations(node.attrs.style));
  return own;
}

export { parseNumbers };
