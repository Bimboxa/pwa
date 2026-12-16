import { getVectorFrame } from "../../vectorImport/utils/vectorFrame.js";

// The frame is the viewBox itself (no margin, Y down), so the native
// rasterization of the file and the imported annotations overlap exactly.
// Without a viewBox the bounds are the drawn geometry: keep a small margin.
export default function getSvgFrame(drawing, maxSize) {
  return getVectorFrame(drawing.bounds, maxSize, {
    paddingRatio: drawing.hasViewBox ? 0 : 0.025,
    yDown: true,
  });
}
