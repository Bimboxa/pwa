import { useSelector } from "react-redux";

import { selectScaleFigurePosition } from "../scaleFigureSlice";

import useScaleFigures from "./useScaleFigures";

// The scale figure as the 3D editor must show it:
// - enabled: toggle on AND a character available;
// - figure: the chosen character (falls back on the first one);
// - position: world [x, y, z] of the feet for the current scope, null when
//   the figure was never moved (the caller falls back on the frame origin).
export default function useScaleFigure() {
  const figures = useScaleFigures();
  const storedEnabled = useSelector((s) => s.scaleFigure.enabled);
  const figureKey = useSelector((s) => s.scaleFigure.figureKey);
  const position = useSelector((s) =>
    selectScaleFigurePosition(s, s.scopes.selectedScopeId)
  );

  const figure = figures.find((f) => f.key === figureKey) ?? figures[0] ?? null;

  return { enabled: storedEnabled && Boolean(figure), figure, position };
}
