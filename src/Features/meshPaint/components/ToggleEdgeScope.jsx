import { useDispatch, useSelector } from "react-redux";

import { setEdgeScopeMode } from "Features/mapEditor/mapEditorSlice";

import { ToggleButton, ToggleButtonGroup, Tooltip } from "@mui/material";

import IconEdgeScopeAll from "Features/icons/IconEdgeScopeAll";
import IconEdgeScopeContinuous from "Features/icons/IconEdgeScopeContinuous";
import IconEdgeScopeSegment from "Features/icons/IconEdgeScopeSegment";

import { EDGE_SCOPE_MODES } from "Features/meshPaint/constants/edgeScopeModes";

const OPTIONS = [
  {
    value: EDGE_SCOPE_MODES.SEGMENT,
    label: "Un segment",
    Icon: IconEdgeScopeSegment,
  },
  {
    value: EDGE_SCOPE_MODES.CONTINUOUS,
    label: "Arêtes continues (contour, trou, ligne entière)",
    Icon: IconEdgeScopeContinuous,
  },
  {
    value: EDGE_SCOPE_MODES.ANNOTATION,
    label: "Toutes les arêtes de l'annotation",
    Icon: IconEdgeScopeAll,
  },
];

// Edge scope toggle (mapEditor.edgeScopeMode) shared by the « Pinceau » in
// edge mode and the « Offset » command: segment / continuous edges / every
// edge of the annotation.
export default function ToggleEdgeScope() {
  const dispatch = useDispatch();

  // data

  const edgeScopeMode = useSelector((s) => s.mapEditor.edgeScopeMode);

  // handlers

  function handleChange(e, value) {
    if (value) dispatch(setEdgeScopeMode(value));
  }

  // render

  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={edgeScopeMode}
      onChange={handleChange}
    >
      {OPTIONS.map(({ value, label, Icon }) => (
        <Tooltip key={value} title={label}>
          <ToggleButton value={value} sx={{ py: 0.25, px: 0.75 }}>
            <Icon sx={{ fontSize: 18 }} />
          </ToggleButton>
        </Tooltip>
      ))}
    </ToggleButtonGroup>
  );
}
