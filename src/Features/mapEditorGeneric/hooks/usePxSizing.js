import { createContext, useContext } from "react";

import useMapZoom from "./useMapZoom";

// How the px / pt sizes of the annotations (stroke widths, texts, PX points)
// are drawn:
// - "SCREEN": fixed on screen whatever the zoom (2D editor, default);
// - "PAGE": fixed in the print zone frame, 1 px = 1 pt of the sheet (2D
//   editor with « Vue impression » on);
// - null (no provider: portfolio, base maps grid, previews…): each node keeps
//   its historical rule (texts / cotes in page pt, PX strokes non-scaling).
// Physical sizes (CM / M) are never concerned.
export const PxSizingContext = createContext(null);

export function usePxSizingMode() {
  return useContext(PxSizingContext);
}

// `pageScale`: page-pt → image-px scale (getCotePageScale / getTextPageScale).
// Returns `unitScale`, the image px of ONE px / pt unit: the page scale, or
// the inverse of the on-screen scale (camera zoom × containerK) in "SCREEN"
// mode — the node then re-renders on each zoom flush (useMapZoom).
// `enabled: false` skips that subscription (node without px size to draw).
export default function usePxSizing({ pageScale, containerK, enabled = true }) {
  const mode = useContext(PxSizingContext);
  const isScreen = mode === "SCREEN";
  const mapZoom = useMapZoom(isScreen && enabled);
  const unitScale = isScreen
    ? 1 / ((mapZoom || 1) * (containerK || 1))
    : pageScale;
  return { mode, unitScale };
}
