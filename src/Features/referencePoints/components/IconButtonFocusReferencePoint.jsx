import { useDispatch, useSelector } from "react-redux";

import { setReferencePointsVisible } from "../referencePointsSlice";

import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import { IconButton, Tooltip } from "@mui/material";
import CenterFocusStrongIcon from "@mui/icons-material/CenterFocusStrong";

import { REFERENCE_POINT_FOCUS_DISTANCE_M } from "../constants/referencePoints";

import { getActiveMapEditor } from "Features/mapEditor/services/mapEditorRegistry";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

// Focus button of a reference point (`point`: { x, y, z }, world metres),
// for the rows of the « Points de repère » list and the toolbar of the
// selected point. 3D viewer: the camera comes 2 m away from the point. 2D
// editor: the plan is panned so that the projection of the point on the
// displayed base map sits at the centre of the view (zoom unchanged). The
// display of the points is turned on when it was off.
export default function IconButtonFocusReferencePoint({
  point,
  iconSize = 18,
  onDone,
  sx,
}) {
  const dispatch = useDispatch();

  // strings

  const focus3dS = "Centrer la vue sur le point (caméra à 2 m)";
  const focus2dS = "Centrer la vue sur le point";

  // data

  const visible = useSelector((s) => s.referencePoints.visible);
  const isThreed = useSelector(selectEffectiveViewerKey) === "THREED";

  // handlers

  function handleClick(e) {
    e.stopPropagation();
    // A focused point must be seen.
    if (!visible) dispatch(setReferencePointsVisible(true));
    if (isThreed) {
      getActiveThreedEditor()?.focusOnPoint?.({
        point,
        distance: REFERENCE_POINT_FOCUS_DISTANCE_M,
      });
    } else {
      getActiveMapEditor()?.centerOnWorldPoint?.(point);
    }
    onDone?.();
  }

  // render

  if (!point) return null;

  return (
    <Tooltip title={isThreed ? focus3dS : focus2dS}>
      <IconButton
        size="small"
        onClick={handleClick}
        onMouseDown={(e) => e.stopPropagation()}
        sx={{ flexShrink: 0, color: "text.disabled", ...sx }}
      >
        <CenterFocusStrongIcon sx={{ fontSize: iconSize }} />
      </IconButton>
    </Tooltip>
  );
}
