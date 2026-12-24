import { useDispatch, useSelector } from "react-redux";

import { setViewerContentMode } from "../popperMapListingsSlice";

import { ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";

// ---------------------------------------------------------------------------
// ToggleContentMode — header toggle of the floating PopperMapListings and
// of the docked Dessin panel (PanelDrawing, "Fonds de plan | Annotations"):
// "Contenu" (`showContent`, the scope content of the SCOPE module) |
// "Fonds de plan" (`showBaseMaps`, off in the popper while the base maps
// list is detached) | "Annotations" |
// the module's objects (`showObjects`, labelled after the business-objects
// module — "Ouvrages", "Quantités"…) |
// "Quantités" (`showQuantities`, the read-only quantities lists of the SCOPE
// module, labelled after the quantities module) | "Photos" (Viewer module
// with photos, `showPhotos`) | "Infos" (`showInfos`, the infos management
// of the Infos module, last side). The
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
  showInfos = false,
  showBaseMaps = true,
  annotationsLabel = "Annotations",
}) {
  const dispatch = useDispatch();

  // strings

  const meshesS = "Maillage";
  const contentS = "Contenu";
  const photosS = "Photos";
  const infosS = "Infos";
  const baseMapsS = "Fonds de plan";

  // data

  const contentMode = useSelector((s) => s.popperMapListings.viewerContentMode);

  // helpers

  const options = [
    ...(showMeshes ? [{ value: "MESHES", label: meshesS }] : []),
    ...(showContent ? [{ value: "CONTENT", label: contentS }] : []),
    ...(showBaseMaps ? [{ value: "BASE_MAPS", label: baseMapsS }] : []),
    { value: "ANNOTATIONS", label: annotationsLabel },
    // the module's own objects ("Quantités", "Ouvrages"…): after Annotations
    ...(showObjects ? [{ value: "OBJECTS", label: objectsLabel }] : []),
    ...(showQuantities
      ? [{ value: "QUANTITIES", label: quantitiesLabel }]
      : []),
    ...(showPhotos ? [{ value: "PHOTOS", label: photosS }] : []),
    ...(showInfos ? [{ value: "INFOS", label: infosS }] : []),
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
