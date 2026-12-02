import db from "App/db/db";

import { setCalibrationTargets } from "Features/baseMapEditor/baseMapEditorSlice";

import computeCalibrationTransform, {
  DEFAULT_RED,
  DEFAULT_GREEN,
  getCalibratedTargets,
} from "Features/mapEditor/utils/computeCalibrationTransform";

const IDENTITY = { x: 0, y: 0, scale: 1, rotation: 0 };
const DEFAULT_TARGETS = { red: DEFAULT_RED, green: DEFAULT_GREEN };

// Registers the ACTIVE version of `baseMap` onto `referenceVersionId` from
// the red / green calibration targets of both versions, and persists the new
// version transform. Shared by the top bar « Calibrer » button and the
// « Calage 2D » dialog.
//
// keepScale / anchor: see computeCalibrationTransform.
// Returns the new transform, or null when nothing could be solved.
export default async function calibrateBaseMapVersionService({
  baseMap,
  referenceVersionId,
  calibrationTargetsByVersionId,
  keepScale = false,
  anchor = "AUTO",
  dispatch,
}) {
  const activeVersion = baseMap?.getActiveVersion?.();
  if (!activeVersion || !referenceVersionId) return null;

  const refSize = baseMap.getImageSize();
  if (!refSize) return null;

  const activeTargets =
    calibrationTargetsByVersionId?.[activeVersion.id] || DEFAULT_TARGETS;
  const refTargets =
    calibrationTargetsByVersionId?.[referenceVersionId] || DEFAULT_TARGETS;
  const activeTransform = activeVersion.transform || IDENTITY;

  const newTransform = computeCalibrationTransform({
    activeTargets,
    refTargets,
    refSize,
    activeTransform,
    keepScale,
    anchor,
  });
  if (!newTransform) return null;

  await db.baseMapVersions.update(activeVersion.id, {
    transform: newTransform,
  });

  // The targets stay on their image feature. With a solved scale both land
  // on the reference targets; with a kept scale only the anchor does.
  const nextTargets = getCalibratedTargets({
    activeTargets,
    refSize,
    activeTransform,
    nextTransform: newTransform,
  });
  dispatch?.(
    setCalibrationTargets({
      versionId: activeVersion.id,
      red: nextTargets.red,
      green: nextTargets.green,
    })
  );

  return newTransform;
}
