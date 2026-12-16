import { elementChildren } from "./parseSvgXml.js";

// Elements that never draw by themselves.
export const NON_RENDERED_TAGS = new Set([
  "defs",
  "symbol",
  "pattern",
  "clipPath",
  "mask",
  "marker",
  "linearGradient",
  "radialGradient",
  "filter",
  "style",
  "metadata",
  "title",
  "desc",
  "script",
  "sodipodi:namedview",
]);
export const GROUP_TAGS = new Set(["g", "svg", "a", "switch"]);
export const DEFAULT_SVG_LAYER = "Dessin";

const renderedChildren = (node) =>
  elementChildren(node).filter((child) => !NON_RENDERED_TAGS.has(child.tag));

// SVG has no layers: the groups of the first level holding several drawn
// elements play that role (single wrapper groups are walked through).
// Returns { wrappers, entries } where wrappers are the walked-through groups
// (root first) and entries are [{ node, layerName }] in document order.
// The parser and the rasterizer both use it, so a hidden layer removes
// exactly the same elements in the annotations and in the image.
export function getSvgLayerEntries(root) {
  const wrappers = [root];
  let container = root;
  for (;;) {
    const children = renderedChildren(container);
    if (children.length !== 1 || children[0].tag !== "g") break;
    container = children[0];
    wrappers.push(container);
  }
  let unnamed = 0;
  const entries = renderedChildren(container).map((node) => ({
    node,
    layerName:
      node.tag === "g"
        ? node.attrs["inkscape:label"]?.trim() ||
          node.attrs.id?.trim() ||
          `Groupe ${++unnamed}`
        : DEFAULT_SVG_LAYER,
  }));
  return { wrappers, entries };
}
