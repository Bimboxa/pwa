import parseSvgXml, { serializeSvgXml } from "./parseSvgXml.js";
import { decodeSvg } from "./prepareSvg.js";
import { getSvgLayerEntries } from "./svgLayers.js";

// SVG text ready for a native rasterization in the frame: hidden layers
// removed, explicit pixel size and viewBox. Returns null when unusable.
export function buildSvgForRaster(text, frame, hiddenLayers) {
  const root = parseSvgXml(text);
  if (!root) return null;
  const { wrappers, entries } = getSvgLayerEntries(root);
  const container = wrappers[wrappers.length - 1];
  const hidden = new Set(
    entries
      .filter((entry) => hiddenLayers.has(entry.layerName))
      .map((entry) => entry.node)
  );
  container.children = container.children.filter((child) => !hidden.has(child));
  // Layers hidden in the file but kept visible by the user must draw.
  for (const { node } of entries) {
    if (hidden.has(node) || node.tag !== "g") continue;
    if (node.attrs.display === "none") delete node.attrs.display;
    if (node.attrs.style)
      node.attrs.style = node.attrs.style.replace(
        /display\s*:\s*none\s*;?/i,
        ""
      );
  }
  const spanX = frame.width / frame.scale,
    spanY = frame.height / frame.scale;
  root.attrs = {
    ...root.attrs,
    // Entity-declared namespaces do not survive the reader: restate them.
    xmlns: "http://www.w3.org/2000/svg",
    "xmlns:xlink": "http://www.w3.org/1999/xlink",
    width: String(frame.width),
    height: String(frame.height),
    viewBox: `${frame.minX} ${frame.minY} ${spanX} ${spanY}`,
    preserveAspectRatio: "none",
  };
  return serializeSvgXml(root);
}

// Top view image of the SVG, drawn by the browser itself (fonts, patterns,
// gradients and line widths as authored). An SVG loaded as an image runs no
// script and fetches no external resource.
export default async function rasterizeSvgFile({
  file,
  frame,
  hiddenLayers,
  fileName,
}) {
  const svg = buildSvgForRaster(
    decodeSvg(await file.arrayBuffer()),
    frame,
    hiddenLayers
  );
  if (!svg) throw new Error("Le fichier n’est pas un SVG valide.");
  const url = URL.createObjectURL(
    new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
  );
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Le rendu du SVG a échoué."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = frame.width;
    canvas.height = frame.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Le rendu de l’image est indisponible.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, frame.width, frame.height);
    context.drawImage(image, 0, 0, frame.width, frame.height);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png")
    );
    if (!blob) throw new Error("Impossible de créer l’image du SVG.");
    return new File([blob], fileName, { type: "image/png" });
  } finally {
    URL.revokeObjectURL(url);
  }
}
