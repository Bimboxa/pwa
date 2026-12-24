// Tolerance on the sheet ratio: A formats are rounded to the point.
const RATIO_TOLERANCE = 0.01;

// Whether a drawn title block (with its `render` content) fits a page: the
// page (`pageDims`, any unit) must have the ratio of the drawn sheet — a
// square capture frame or a folio whose PDF page is not the declared format
// keeps the manifest title block.
export default function isDrawnTitleBlockForPage(titleBlock, pageDims) {
  const imageSize = titleBlock?.render?.imageSize;
  if (!(imageSize?.width > 0) || !(imageSize?.height > 0)) return false;
  if (!(pageDims?.width > 0) || !(pageDims?.height > 0)) return false;
  const pageRatio = pageDims.width / pageDims.height;
  const sheetRatio = imageSize.width / imageSize.height;
  return Math.abs(pageRatio / sheetRatio - 1) <= RATIO_TOLERANCE;
}
