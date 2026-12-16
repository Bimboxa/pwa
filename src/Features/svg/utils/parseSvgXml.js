// Minimal XML reader for SVG files. It runs in a worker (no DOMParser there)
// and keeps only what the importer needs: elements, attributes and text.
// A node is { tag, attrs, children } where children are nodes or strings.
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
const ATTRIBUTE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function decodeEntities(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (match, entity) => {
    if (entity[0] !== "#") return ENTITIES[entity] ?? match;
    const code =
      entity[1].toLowerCase() === "x"
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : match;
  });
}

const localName = (name) => name.replace(/^svg:/, "");

// Returns the root <svg> node, or null when the text is not an SVG document.
export default function parseSvgXml(text) {
  const document = { tag: "#document", attrs: {}, children: [] };
  const stack = [document];
  TOKEN.lastIndex = 0;
  let match;
  while ((match = TOKEN.exec(text))) {
    const [, cdata, closeTag, openTag, rawAttrs, selfClosing, rawText] = match;
    const parent = stack[stack.length - 1];
    if (cdata != null) parent.children.push(cdata);
    else if (rawText != null) parent.children.push(decodeEntities(rawText));
    else if (closeTag != null) {
      const tag = localName(closeTag);
      const index = stack.map((node) => node.tag).lastIndexOf(tag);
      if (index > 0) stack.length = index;
    } else if (openTag != null) {
      const attrs = {};
      ATTRIBUTE.lastIndex = 0;
      let attribute;
      while ((attribute = ATTRIBUTE.exec(rawAttrs ?? "")))
        attrs[attribute[1]] = decodeEntities(attribute[2] ?? attribute[3]);
      const node = { tag: localName(openTag), attrs, children: [] };
      parent.children.push(node);
      if (!selfClosing) stack.push(node);
    }
  }
  return (
    document.children.find(
      (node) => typeof node !== "string" && node.tag === "svg"
    ) ?? null
  );
}

const escapeText = (value) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function serializeSvgXml(node) {
  if (typeof node === "string") return escapeText(node);
  const attrs = Object.entries(node.attrs)
    .map(
      ([name, value]) =>
        ` ${name}="${escapeText(value).replace(/"/g, "&quot;")}"`
    )
    .join("");
  if (!node.children.length) return `<${node.tag}${attrs}/>`;
  return `<${node.tag}${attrs}>${node.children.map(serializeSvgXml).join("")}</${node.tag}>`;
}

export const elementChildren = (node) =>
  node.children.filter((child) => typeof child !== "string");
