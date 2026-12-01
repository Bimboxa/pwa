import { useDispatch, useSelector } from "react-redux";

import { setViewerContentMode } from "../popperMapListingsSlice";

import { ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";

// ---------------------------------------------------------------------------
// ToggleContentMode — header toggle of the floating PopperMapListings and
// of the docked Dessin panel (PanelDrawing, "Annotations | Fonds de plan"):
// the module's objects (`showObjects`, labelled
// after the business-objects module — "Ouvrages", "Quantités"…, far left) |
// "Contenu" (`showContent`, the scope content of the SCOPE module) |
// "Quantités" (`showQuantities`, the read-only quantities lists of the SCOPE
// module, labelled after the quantities module) |
// "Annotations" | "Photos" (Viewer module with photos, `showPhotos`) |
// "Fonds de plan" (`showBaseMaps`, off in the popper while the base maps
// list is detached). The
// mode lives in redux (popperMapListings.viewerContentMode) so both
// surfaces agree.
// ---------------------------------------------------------------------------

export default function ToggleContentMode({
  // "Maillage" side (Maillage module, mailles drawer closed): far left.
  showMeshes = false,
  showObjects = false,
  objectsLabel = "Objets",
  showContent = false,
  showQuantities = false,
  quantitiesLabel = "Quantités",
  showPhotos = false,
  showBaseMaps = true,
  annotationsLabel = "Annotations",
}) {
  const dispatch = useDispatch();

  // strings

  const meshesS = "Maillage";
  const contentS = "Contenu";
  const photosS = "Photos";
  const baseMapsS = "Fonds de plan";

  // data

  const contentMode = useSelector((s) => s.popperMapListings.viewerContentMode);

  // helpers

  const options = [
    ...(showMeshes ? [{ value: "MESHES", label: meshesS }] : []),
    ...(showObjects ? [{ value: "OBJECTS", label: objectsLabel }] : []),
    ...(showContent ? [{ value: "CONTENT", label: contentS }] : []),
    ...(showQuantities
      ? [{ value: "QUANTITIES", label: quantitiesLabel }]
      : []),
    { value: "ANNOTATIONS", label: annotationsLabel },
    ...(showPhotos ? [{ value: "PHOTOS", label: photosS }] : []),
    ...(showBaseMaps ? [{ value: "BASE_MAPS", label: baseMapsS }] : []),
  ];
  // "PHOTOS" stored from the Viewer module while this surface has no Photos
  // side: the body shows the annotations, so does the toggle.
  const value = options.some((o) => o.value === contentMode)
    ? contentMode
    : "ANNOTATIONS";

  // handlers

  function handleChange(_e, value) {
    if (value) dispatch(setViewerContentMode(value));
  }

  // render

  return (
    <ToggleButtonGroup
      value={value}
      exclusive
      size="small"
      // Inside the popper the header is the drag handle.
      onMouseDown={(e) => e.stopPropagation()}
      onChange={handleChange}
      sx={{ flex: 1, minWidth: 0 }}
    >
      {options.map(({ value, label }) => (
        <ToggleButton
          key={value}
          value={value}
          sx={{ flex: 1, py: 0.25, px: 0.5, minWidth: 0 }}
        >
          <Typography
            variant="caption"
            noWrap
            sx={{ fontWeight: 600, textTransform: "none" }}
          >
            {label}
          </Typography>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
