import { useDispatch, useSelector } from "react-redux";

import {
  setIsCalibrating,
  setShowCalibration,
} from "Features/baseMapEditor/baseMapEditorSlice";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useShowMainBaseMapControls from "../hooks/useShowMainBaseMapControls";
import calibrateBaseMapVersionService from "Features/mapEditor/services/calibrateBaseMapVersionService";

import { Box, Button } from "@mui/material";

import FieldCalibrationOptions from "Features/mapEditor/components/FieldCalibrationOptions";
import BaseMapSelectorInMapEditorV2 from "./BaseMapSelectorInMapEditorV2";
import BaseMapVersionSelectorInTopBar from "./BaseMapVersionSelectorInTopBar";
import FieldBaseMapZInTopBar from "./FieldBaseMapZInTopBar";

// Controls of the selected (main) base map: selector, versions, altitude (Z,
// not on a phone)
// and, while a versions calibration runs in the BaseMaps module, its
// Annuler / Calibrer buttons. Rendered in the center of the top bar, and —
// in full screen, where the top bar is gone — at the top center of the
// displayed editor. Visibility rule:
// useShowMainBaseMapControls.
export default function SectionMainBaseMapControls() {
  const dispatch = useDispatch();

  // data

  const viewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const show = useShowMainBaseMapControls();
  const isCalibrating = useSelector((s) => s.baseMapEditor.isCalibrating);
  const versionCompareId = useSelector((s) => s.baseMapEditor.versionCompareId);
  const calibrationTargetsByVersionId = useSelector(
    (s) => s.baseMapEditor.calibrationTargetsByVersionId
  );
  const calibrationKeepScale = useSelector(
    (s) => s.baseMapEditor.calibrationKeepScale
  );
  const calibrationAnchor = useSelector(
    (s) => s.baseMapEditor.calibrationAnchor
  );
  const baseMap = useMainBaseMap();
  const isPhoneLayout = useSelector((s) => s.layout.deviceType === "MOBILE");

  // helpers

  const isBaseMapsModule = viewerKey === "BASE_MAPS";
  // Infos is a consultation module: switching the base map only, no version
  // / altitude edition.
  const isCommentsModule = viewerKey === "COMMENTS";

  // handlers

  function handleCancelCalibration() {
    dispatch(setIsCalibrating(false));
    dispatch(setShowCalibration(false));
  }

  async function handleConfirmCalibration() {
    if (!baseMap || !versionCompareId) return;

    const newTransform = await calibrateBaseMapVersionService({
      baseMap,
      referenceVersionId: versionCompareId,
      calibrationTargetsByVersionId,
      keepScale: calibrationKeepScale,
      anchor: calibrationAnchor,
      dispatch,
    });
    if (!newTransform) return;

    dispatch(setIsCalibrating(false));
    dispatch(setShowCalibration(false));
  }

  // render

  if (!show) return null;

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
      <BaseMapSelectorInMapEditorV2
        // The BaseMaps module edits the image itself: no eye there.
        showImageToggle={!isBaseMapsModule}
      />
      {!isCommentsModule && <BaseMapVersionSelectorInTopBar />}
      {/* phone: the top bar has no room for the altitude field */}
      {!isCommentsModule && !isPhoneLayout && <FieldBaseMapZInTopBar />}
      {isBaseMapsModule && isCalibrating && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, ml: 2 }}>
          <FieldCalibrationOptions dense />
          <Button
            size="small"
            variant="outlined"
            onClick={handleCancelCalibration}
          >
            Annuler
          </Button>
          <Button
            size="small"
            variant="contained"
            onClick={handleConfirmCalibration}
            sx={{
              bgcolor: "warning.main",
              color: "warning.contrastText",
              "&:hover": { bgcolor: "warning.dark" },
            }}
          >
            Calibrer
          </Button>
        </Box>
      )}
    </Box>
  );
}
