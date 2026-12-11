import { useDispatch, useSelector } from "react-redux";

import { setRectNormalAxis } from "Features/mapEditor/mapEditorSlice";

import { Paper } from "@mui/material";

import RowNormalAxisToggle from "./RowNormalAxisToggle";

const TITLES = {
  AUTO: "Plan détecté selon la vue",
  X: "Rectangle vertical, normal à l'axe X",
  Y: "Rectangle vertical, normal à l'axe Y",
  Z: "Rectangle à plat, normal à l'axe Z",
};

// ---------------------------------------------------------------------------
// SectionRectangleNormalAxis — drawing-helper card of a rectangle drawn in
// the 3D editor (template / "Dessin", not "Coupe face"): the axis of the user
// frame its plane is normal to (mapEditor.rectNormalAxis), cycled with N
// (useDrawingPointerHandlers) or picked here. "Auto" keeps the natural plane
// of the view (pickNaturalPlane). The 3D preview follows every change.
// ---------------------------------------------------------------------------

export default function SectionRectangleNormalAxis() {
  const dispatch = useDispatch();

  // data

  const normalAxis = useSelector((s) => s.mapEditor.rectNormalAxis);

  // handlers

  function handleChange(axis) {
    dispatch(setRectNormalAxis(axis));
  }

  // render

  return (
    <Paper
      variant="outlined"
      sx={{ px: 1, py: 0.75, borderRadius: 1, bgcolor: "background.paper" }}
    >
      <RowNormalAxisToggle
        value={normalAxis}
        onChange={handleChange}
        titles={TITLES}
      />
    </Paper>
  );
}
