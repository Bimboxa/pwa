// Turns the text of a dropped .svg file into the markup stored on a template
// (`svgIcon.content`, see getAnnotationSvgIcon):
// - active content removed (scripts, foreignObject, event handlers, external
//   references) — the pictogram is only ever rendered as an image, this is a
//   second barrier;
// - a viewBox guaranteed and the intrinsic width / height dropped, so the
//   drawing scales and centres in whatever box it is given.
//
// Returns null when the text is not a usable SVG.

export const SVG_ICON_MAX_BYTES = 300 * 1024;

const FORBIDDEN_TAGS = ["script", "foreignObject", "iframe", "object", "embed"];

function parseLength(value) {
  const n = parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function isExternalReference(value) {
  const v = String(value ?? "").trim();
  return v !== "" && !v.startsWith("#") && !v.startsWith("data:image/");
}

export default function sanitizeSvgContent(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  if (text.length > SVG_ICON_MAX_BYTES) return null;

  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg") return null;
  if (doc.getElementsByTagName("parsererror").length > 0) return null;

  for (const tag of FORBIDDEN_TAGS) {
    Array.from(root.getElementsByTagName(tag)).forEach((el) => el.remove());
  }

  for (const el of [root, ...Array.from(root.getElementsByTagName("*"))]) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const isHref = name === "href" || name === "xlink:href";
      if (
        name.startsWith("on") ||
        (isHref && isExternalReference(attr.value))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }

  if (!root.getAttribute("viewBox")) {
    const width = parseLength(root.getAttribute("width"));
    const height = parseLength(root.getAttribute("height"));
    if (!width || !height) return null;
    root.setAttribute("viewBox", `0 0 ${width} ${height}`);
  }
  root.removeAttribute("width");
  root.removeAttribute("height");
  // Own coordinates only: the pictogram is positioned by its wrapper.
  root.removeAttribute("x");
  root.removeAttribute("y");
  if (!root.getAttribute("xmlns")) {
    root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }

  return new XMLSerializer().serializeToString(root);
}
