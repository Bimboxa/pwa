import { buildVectorPack } from "../../vectorImport/utils/vectorPack.js";

import buildPdfVectorDrawing from "./buildPdfVectorDrawing.js";

const METERS_PER_POINT = 0.0254 / 72;

// A plan drawn by a CAD tool easily holds more paths than a DXF import
// keeps objects; the pack and its readers are sized for it.
export const MAX_PDF_VECTOR_OBJECTS = 250000;
export const MAX_PDF_VECTOR_POINTS = 2000000;

// Vector pack (vectorImport/utils/vectorPack) of a base map cropped out of
// a PDF page, in the pixels of its image.
//
//   kept: the filtered vectors of the page (filterPdfVectorPaths);
//   pageSize: viewport size at scale 1 (page points, rotation applied);
//   bboxInRatio: the crop, in ratio of the page (null = whole page);
//   dpi: resolution of the rendered image;
//   imageSize: size of the rendered image, when known;
//   blueprintScale: the "1 : n" of the plan, when known — line widths then
//     become real-world widths, else hairlines.
//
// Returns { buffer, layers, objectCount } — null when nothing is kept in
// the crop, { tooLarge: true, objectCount } beyond the limits above.
export default function buildPdfVectorPack({
  kept,
  pageSize,
  bboxInRatio,
  dpi,
  imageSize,
  blueprintScale,
}) {
  const { x1, y1, x2, y2 } = bboxInRatio ?? { x1: 0, y1: 0, x2: 1, y2: 1 };
  const crop = {
    minX: Math.min(x1, x2) * pageSize.width,
    minY: Math.min(y1, y2) * pageSize.height,
    maxX: Math.max(x1, x2) * pageSize.width,
    maxY: Math.max(y1, y2) * pageSize.height,
  };
  const drawing = buildPdfVectorDrawing(kept, crop);
  const objectCount = drawing.objects.length;
  if (!objectCount) return null;
  if (
    objectCount > MAX_PDF_VECTOR_OBJECTS ||
    drawing.pointCount > MAX_PDF_VECTOR_POINTS
  )
    return { tooLarge: true, objectCount };

  const scale = dpi / 72;
  const frame = {
    minX: crop.minX,
    minY: crop.minY,
    scale,
    // same integer size as the canvas of the page render (pdfToPngAsync)
    width:
      imageSize?.width ??
      Math.max(1, Math.floor((crop.maxX - crop.minX) * scale)),
    height:
      imageSize?.height ??
      Math.max(1, Math.floor((crop.maxY - crop.minY) * scale)),
    yDown: true,
  };
  const scaleNumber = Number(blueprintScale);
  const metersPerUnit =
    scaleNumber > 0 ? METERS_PER_POINT * scaleNumber : undefined;
  const { buffer, layers } = buildVectorPack({ drawing, frame, metersPerUnit });
  return { buffer, layers, objectCount };
}
