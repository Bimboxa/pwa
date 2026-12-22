import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setImageModeAspectRatio } from "../mapEditorSlice";

import { selectCaptureHostViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import useMainBaseMap from "./useMainBaseMap";

// Arming the capture tool starts the frame in the orientation of the print
// zone of the main base map: a portrait sheet opens a PORTRAIT frame, a
// landscape one a LANDSCAPE frame. Runs once per activation (the hook lives in
// a component mounted only while the capture tool is active), as soon as the
// base map is resolved; the user can then pick another ratio freely.
// The SQUARE and BASE_MAP choices are left alone, and so is the 3D editor
// (no sheet to follow there).
export default function useAlignCaptureRatioOnPrintZone() {
  const dispatch = useDispatch();

  // data

  const aspectRatio = useSelector((s) => s.mapEditor.imageModeAspectRatio);
  const hostViewerKey = useSelector(selectCaptureHostViewerKey);
  const baseMap = useMainBaseMap();

  // helpers

  const orientation = baseMap?.getPrintZone?.()?.orientation;
  const doneRef = useRef(false);

  // effect

  useEffect(() => {
    if (doneRef.current || !orientation) return;
    doneRef.current = true;

    if (hostViewerKey === "THREED") return;
    if (aspectRatio !== "LANDSCAPE" && aspectRatio !== "PORTRAIT") return;

    const target = orientation === "portrait" ? "PORTRAIT" : "LANDSCAPE";
    if (target !== aspectRatio) dispatch(setImageModeAspectRatio(target));
  }, [orientation, hostViewerKey, aspectRatio, dispatch]);
}
