import { useDispatch, useSelector } from "react-redux";

import {
  setScaleFigureEnabled,
  setScaleFigurePosition,
} from "../scaleFigureSlice";

import { IconButton, Tooltip } from "@mui/material";

import IconLocateScaleFigure from "Features/icons/IconLocateScaleFigure";

import useScaleFigures from "../hooks/useScaleFigures";

// « Localiser le personnage »: brings the scale figure (« Personnage »
// command) to a world point — its feet on `point` ({ x, y, z }, world
// metres: a reference point) — and shows it when it was hidden. The figure
// is a view helper of the device: available in a read-only scope too.
// Renders nothing when the organisation ships no character.
export default function IconButtonLocateScaleFigure({
  point,
  iconSize = 18,
  onDone,
  sx,
}) {
  const dispatch = useDispatch();

  // strings

  const locateS = "Localiser le personnage";

  // data

  const figures = useScaleFigures();
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  // handlers

  function handleClick(e) {
    e.stopPropagation();
    dispatch(
      setScaleFigurePosition({
        scopeId,
        position: [point.x, point.y, point.z],
      })
    );
    // A located figure must be seen.
    dispatch(setScaleFigureEnabled(true));
    onDone?.();
  }

  // render

  if (!point || figures.length === 0) return null;

  return (
    <Tooltip title={locateS}>
      <IconButton
        size="small"
        onClick={handleClick}
        onMouseDown={(e) => e.stopPropagation()}
        sx={{ flexShrink: 0, color: "text.disabled", ...sx }}
      >
        <IconLocateScaleFigure sx={{ fontSize: iconSize }} />
      </IconButton>
    </Tooltip>
  );
}
