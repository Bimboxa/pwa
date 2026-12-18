import { useDispatch, useSelector } from "react-redux";

import { setMeshBrushFaceScopeMode } from "Features/mapEditor/mapEditorSlice";

import { ToggleButton, ToggleButtonGroup, Tooltip } from "@mui/material";

import IconFaceScopeAll from "Features/icons/IconFaceScopeAll";
import IconFaceScopeFacet from "Features/icons/IconFaceScopeFacet";
import IconFaceScopeSurface from "Features/icons/IconFaceScopeSurface";

import { FACE_SCOPE_MODES } from "Features/meshPaint/constants/faceScopeModes";

const OPTIONS = [
  {
    value: FACE_SCOPE_MODES.FACET,
    label: "Surface isolée (délimitée par les arêtes ajoutées)",
    Icon: IconFaceScopeFacet,
  },
  {
    value: FACE_SCOPE_MODES.SURFACE,
    label: "Surface continue (arêtes ajoutées ignorées)",
    Icon: IconFaceScopeSurface,
  },
  {
    value: FACE_SCOPE_MODES.ANNOTATION,
    label: "Toutes les faces de l'annotation",
    Icon: IconFaceScopeAll,
  },
];

// Face scope toggle of the « Pinceau » in facet mode
// (mapEditor.meshBrushFaceScopeMode): isolated surface / continuous surface /
// every face of the annotation.
export default function ToggleFaceScope() {
  const dispatch = useDispatch();

  // data

  const faceScopeMode = useSelector((s) => s.mapEditor.meshBrushFaceScopeMode);

  // handlers

  function handleChange(e, value) {
    if (value) dispatch(setMeshBrushFaceScopeMode(value));
  }

  // render

  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={faceScopeMode}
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
