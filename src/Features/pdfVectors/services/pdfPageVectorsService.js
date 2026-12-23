import { OPS } from "pdfjs-dist";

import extractPdfPageVectors from "../utils/extractPdfPageVectors";
import classifyPdfVectorPaths from "../utils/classifyPdfVectorPaths";
import filterPdfVectorPaths, {
  getPdfVectorGroups,
  resolvePdfVectorFilters,
} from "../utils/filterPdfVectorPaths";
import buildPdfVectorPack from "../utils/buildPdfVectorPack";

// Vector paths of one page of a PDF, in the viewport frame at scale 1 with
// the given ABSOLUTE rotation (the frame of the page image of the base map
// creator, see createdFrom.rotation).
//
// Returns { paths, hasLayers, colors, layers, hiddenLayerNames, pageSize }.
// The operator list read here is pdf.js's own copy for this call: the
// renders of the page do not touch it.
export async function loadPdfPageVectors(pdfDocument, pageNumber, rotation) {
  const page = await pdfDocument.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1, rotation });
  const [operatorList, optionalContent] = await Promise.all([
    page.getOperatorList(),
    pdfDocument.getOptionalContentConfig().catch(() => null),
  ]);
  const hiddenLayerNames = new Set();
  const getLayerName = (props) => {
    const id = props.type === "OCMD" ? props.ids?.[0] : props.id;
    const group = id != null ? optionalContent?.getGroup(id) : null;
    if (!group?.name) return null;
    if (group.visible === false) hiddenLayerNames.add(group.name);
    return group.name;
  };
  const { paths, hasLayers } = extractPdfPageVectors({
    fnArray: operatorList.fnArray,
    argsArray: operatorList.argsArray,
    OPS,
    viewportTransform: viewport.transform,
    getLayerName,
  });
  // hatch lines and ±45° strokes, for the filters
  classifyPdfVectorPaths(paths);
  return {
    paths,
    hasLayers,
    ...getPdfVectorGroups(paths),
    hiddenLayerNames: [...hiddenLayerNames],
    pageSize: { width: viewport.width, height: viewport.height },
  };
}

// Same, kept per document for the page being edited (a few pages at most).
const MAX_CACHED_PAGES = 3;
const cacheByDocument = new WeakMap(); // pdfDocument → Map(key → Promise)

export function getPdfPageVectors(pdfDocument, pageNumber, rotation) {
  let cache = cacheByDocument.get(pdfDocument);
  if (!cache) {
    cache = new Map();
    cacheByDocument.set(pdfDocument, cache);
  }
  const key = `${pageNumber}:${rotation}`;
  let promise = cache.get(key);
  if (!promise) {
    promise = loadPdfPageVectors(pdfDocument, pageNumber, rotation);
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
    if (cache.size > MAX_CACHED_PAGES) cache.delete(cache.keys().next().value);
  }
  return promise;
}

// What a base map keeps of its vector pack: the `vectorPack` of a temp base
// map of the creator, then the `pdf` provenance of the base map.
//   { file, layers, objectCount, filters }
export function toPdfVectorPackData({ pack, name, filters }) {
  return {
    file: new File([pack.buffer], `${name}.kvec`, {
      type: "application/octet-stream",
    }),
    layers: pack.layers,
    objectCount: pack.objectCount,
    filters,
  };
}

// Vector pack of a base map made of a (cropped) page, from stored filters:
// the « one base map per page » batch and « Régénérer depuis le PDF ».
// Returns the result of buildPdfVectorPack (null, { tooLarge } or the pack)
// plus the resolved `filters`.
export async function buildPdfPageVectorPack({
  pdfDocument,
  pageNumber,
  rotation,
  filters,
  bboxInRatio,
  dpi,
  imageSize,
  blueprintScale,
}) {
  const vectors = await loadPdfPageVectors(pdfDocument, pageNumber, rotation);
  const resolved = resolvePdfVectorFilters(filters, vectors.hiddenLayerNames);
  const pack = buildPdfVectorPack({
    kept: filterPdfVectorPaths(vectors.paths, resolved),
    pageSize: vectors.pageSize,
    bboxInRatio,
    dpi,
    imageSize,
    blueprintScale,
  });
  return pack ? { ...pack, filters: resolved } : null;
}

// Size of a rendered page image.
export async function getImageFileSize(file) {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close?.();
  return size;
}
