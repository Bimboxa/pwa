import {
  setRotateAnnotationAxisDirection,
  setRotateAnnotationCarriedIds,
  setRotateAnnotationReferenceSet,
} from "Features/threedEditor/threedEditorSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { ROTATE_AXIS_OFF_PLAN_REFUSED_MESSAGE } from "Features/annotationTransform/constants/transformToolStrings";

import { restoreCarriedRootPoses } from "../utils/getCarriedAnnotationRoot";
import { setRotateGrabAxis } from "../utils/rotateAxisFrame";
import { disposeCopyGhosts } from "./moveCopyGhostsThreed";
import {
  clearRotateAnnotationGrab,
  getRotateAnnotationGrab,
} from "./rotateAnnotationSessionStore";

// « Direction de l'axe » of the 3D « Tourner » tool ("Z" | "NORMAL" — the
// « D » key and the helper's toggle). An in-progress rotation keeps its
// pivot and goes back to the reference pick (2/3): the bearings live in
// another plane, the angle and the copies typed so far no longer mean the
// same thing. A grab the new axis cannot turn (see setRotateGrabAxis) is
// dropped, with a toaster.
export default function setRotateAxisDirectionService({
  editor,
  axisDirection,
  yawDeg,
  dispatch,
}) {
  dispatch(setRotateAnnotationAxisDirection(axisDirection));
  const grab = getRotateAnnotationGrab();
  if (!grab) return;

  disposeCopyGhosts(grab);
  restoreCarriedRootPoses(editor, grab);
  grab.refPoint = null;
  grab.refBearing = null;
  grab.currentPhi = 0;
  grab.mousePhiDeg = null;
  grab.angleBuffer = "";

  const group = editor?.sceneManager?.imagesManager?.getGroup(grab.baseMapId);
  if (setRotateGrabAxis(grab, { group, axisDirection, yawDeg })) {
    dispatch(setRotateAnnotationReferenceSet(false));
  } else {
    clearRotateAnnotationGrab();
    dispatch(setRotateAnnotationCarriedIds([]));
    dispatch(
      setToaster({
        message: ROTATE_AXIS_OFF_PLAN_REFUSED_MESSAGE,
        severity: "warning",
      })
    );
  }
  editor?.renderScene?.();
}
