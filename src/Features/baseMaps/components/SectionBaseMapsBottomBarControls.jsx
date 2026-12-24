import { useSelector } from "react-redux";

import { Box } from "@mui/material";

import ButtonSoloDimStyle from "Features/annotations/components/ButtonSoloDimStyle";
import ToggleButtonPrintView from "./ToggleButtonPrintView";
import SelectorBaseMapsImageMode from "./SelectorBaseMapsImageMode";
import SelectorBaseMapsVectorMode from "./SelectorBaseMapsVectorMode";
import SelectorLegendMode from "Features/legend/components/SelectorLegendMode";
import ButtonToggleOtherBaseMapsGreyed from "./ButtonToggleOtherBaseMapsGreyed";
import SelectorBaseMapsScanMode from "./SelectorBaseMapsScanMode";
import ButtonOpenBaseMapsGrid from "Features/baseMapsGrid/components/ButtonOpenBaseMapsGrid";
import ButtonOpenBaseMapsGrid3d from "Features/baseMapsGrid3d/components/ButtonOpenBaseMapsGrid3d";
import ButtonToggleAntiAliasingShrink from "Features/threedEditor/components/ButtonToggleAntiAliasingShrink";
import ButtonToggleCameraOrtho from "Features/threedEditor/components/ButtonToggleCameraOrtho";

import {
  selectCaptureFramingActive,
  selectEffectiveViewerKey,
} from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import useHasScanBaseMaps from "Features/baseMaps/hooks/useHasScanBaseMaps";
import useHasVectorBaseMaps from "Features/baseMaps/hooks/useHasVectorBaseMaps";
import useMainBaseMapHasVectors from "Features/baseMaps/hooks/useMainBaseMapHasVectors";
import selectIsAnySoloActive from "Features/annotations/utils/selectIsAnySoloActive";

// Bottom bar controls of the displayed editor: the look of the annotations
// left out of a solo (while a solo is active: hidden / wireframe /
// translucent, ButtonSoloDimStyle), the legend of the annotations (own
// colors / styles of a business objects listing, SelectorLegendMode — only
// when the scope has such a listing), the base map image display
// mode (hidden / faded / as is), the display mode of the vectors of the
// base maps (2D: active base map with imported vectors, 3D: project with
// such a base map — hidden / translucent / as imported), the « other base maps greyed / as is »
// toggle (Dessin module only), the scans display mode (3D editor, project
// with scan base maps: hidden / points / realistic), the « Séparer les surfaces en contact »
// and « Caméra ortho » toggles (3D editor only) and the base maps grid button (2D grid layer, or
// the 3D "lay the base maps flat" mode) — formerly the top-right rows of
// the editors. Rendered for the 2D map editors and the 3D editor, Maillage
// module included — without the base maps grid button there (meshing mode
// is forced on, the grid cannot open); nothing under a capture / POV
// framing. The hotkey badges hang above the buttons (bottom edge). The
// buttons are flat here (no elevation, a thin border): they belong to the
// bar, they do not float over the editor like the in-editor rows.
export default function SectionBaseMapsBottomBarControls() {
  // data

  const viewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const effectiveViewerKey = useSelector(selectEffectiveViewerKey);
  const disable3D = useSelector((s) => s.appConfig.disable3D);
  const captureFramingActive = useSelector(selectCaptureFramingActive);
  const hasScanBaseMaps = useHasScanBaseMaps();
  const hasVectorBaseMaps = useHasVectorBaseMaps();
  const mainBaseMapHasVectors = useMainBaseMapHasVectors();
  const isAnySoloActive = useSelector(selectIsAnySoloActive);
  // an active legend dims the annotations it does not cover the same way
  const isLegendActive = useSelector((s) => Boolean(s.viewers.legendListingId));

  // helpers

  const is2dEditor =
    effectiveViewerKey === "MAP" || effectiveViewerKey === "BASE_MAPS";
  const is3dEditor = isThreedFamilyViewerKey(effectiveViewerKey) && !disable3D;
  const isMeshesViewer = viewerKey === "MESHES";
  const isDessinModule = viewerKey === "MAP";
  // 2D: only the vectors of the active base map show; 3D: those of every
  // base map of the scene
  const showVectorMode = is3dEditor ? hasVectorBaseMaps : mainBaseMapHasVectors;

  // render

  if ((!is2dEditor && !is3dEditor) || captureFramingActive) return null;

  return (
    <Box
      data-capture-hide
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 0.5,
        "& > .MuiPaper-root": {
          boxShadow: "none",
          border: "1px solid",
          borderColor: "divider",
        },
      }}
    >
      {is2dEditor && <ToggleButtonPrintView />}
      {(isAnySoloActive || isLegendActive) && <ButtonSoloDimStyle />}
      <SelectorLegendMode />
      <SelectorBaseMapsImageMode />
      {showVectorMode && <SelectorBaseMapsVectorMode />}
      {isDessinModule && <ButtonToggleOtherBaseMapsGreyed />}
      {is3dEditor && hasScanBaseMaps && <SelectorBaseMapsScanMode />}
      {is3dEditor && <ButtonToggleAntiAliasingShrink />}
      {is3dEditor && <ButtonToggleCameraOrtho />}
      {isMeshesViewer ? null : is3dEditor ? (
        <ButtonOpenBaseMapsGrid3d />
      ) : (
        <ButtonOpenBaseMapsGrid />
      )}
    </Box>
  );
}
