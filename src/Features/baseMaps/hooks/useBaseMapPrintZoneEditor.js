import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";

import db from "App/db/db";

import useUpdateBaseMapPrintZone from "./useUpdateBaseMapPrintZone";
import {
  applyPrintZoneFormatChange,
  centerPrintZoneOnImage,
  fitPrintZoneToImage,
  getMeterByPxFromPrintZone,
  getPdfPagePrintZone,
  getScaleFromPrintZone,
} from "../utils/printZone";

// Common plan scales of the presets; "free" = null (the sheet follows the
// image size).
export const PRINT_ZONE_SCALE_PRESETS = [20, 50, 100, 200];

// Derived state + edit handlers of the print zone of a base map, shared by
// its properties sub-panel (SectionBaseMapPrintZone) and its edit toolbar in
// the map editor (ToolbarEditPrintZone). Every write goes through
// useUpdateBaseMapPrintZone.
export default function useBaseMapPrintZoneEditor(baseMap) {
  const dispatch = useDispatch();

  // data

  const updatePrintZone = useUpdateBaseMapPrintZone();

  // helpers

  const zone = baseMap?.getPrintZone?.() ?? null;
  const isStored = Boolean(baseMap?.printZone);
  const imageSize = baseMap?.getImageSize?.();
  const isDefaultFromPdf =
    !isStored &&
    Boolean(
      getPdfPagePrintZone({ createdFrom: baseMap?.createdFrom, imageSize })
    );
  const meterByPx = baseMap?.getMeterByPx?.();
  const hasMeterByPx = meterByPx > 0;
  // Locked: the sheet size is fixed by its 1:N scale.
  const locked = Boolean(zone?.scale > 0 && hasMeterByPx);
  const derivedScale = zone ? getScaleFromPrintZone(zone, meterByPx) : null;
  const scaleMismatch =
    zone?.scale > 0 &&
    (!hasMeterByPx || Math.abs(derivedScale - zone.scale) > 1e-6);
  const presetValue =
    zone?.scale > 0
      ? PRINT_ZONE_SCALE_PRESETS.includes(zone.scale)
        ? String(zone.scale)
        : "custom"
      : "free";
  const effectiveScale = zone?.scale > 0 ? zone.scale : derivedScale;

  // handlers

  function handlePresetChange(_, value) {
    if (!value || value === presetValue) return;
    if (value === "custom") return;
    const scale = value === "free" ? null : Number(value);
    updatePrintZone(
      baseMap.id,
      applyPrintZoneFormatChange(zone, { scale, meterByPx })
    );
  }

  function handleFormatChange(_, format) {
    if (!format || format === zone.format) return;
    updatePrintZone(
      baseMap.id,
      applyPrintZoneFormatChange(zone, { format, meterByPx })
    );
  }

  function handleOrientationChange(_, orientation) {
    if (!orientation || orientation === zone.orientation) return;
    updatePrintZone(
      baseMap.id,
      applyPrintZoneFormatChange(zone, { orientation, meterByPx })
    );
  }

  function handleScaleChange(value) {
    const raw = String(value ?? "")
      .replace(",", ".")
      .trim();
    const parsed = raw === "" ? null : Number(raw);
    const scale = parsed > 0 && Number.isFinite(parsed) ? parsed : null;
    if (scale === (zone.scale ?? null)) return;
    // Free sheet: blurring the displayed (derived) value unchanged is a no-op.
    if (!(zone.scale > 0) && scale != null && derivedScale != null) {
      if (Math.abs(scale - derivedScale) < 0.05) return;
    }
    updatePrintZone(
      baseMap.id,
      applyPrintZoneFormatChange(zone, { scale, meterByPx })
    );
  }

  function handleFit() {
    const rect = fitPrintZoneToImage({
      format: zone.format,
      orientation: zone.orientation,
      imageSize,
    });
    if (rect) updatePrintZone(baseMap.id, { ...zone, ...rect });
  }

  function handleCenter() {
    updatePrintZone(baseMap.id, centerPrintZoneOnImage(zone, imageSize));
  }

  // Inverse calibration: the sheet IS a 1:N print of the plan → meterByPx.
  // Same side effects as FieldBaseMapBlueprintScale (quantities refresh).
  async function handleApplyScale() {
    const next = getMeterByPxFromPrintZone(zone);
    if (!(next > 0)) return;
    await db.baseMaps.update(baseMap.id, { meterByPx: next });
    dispatch(triggerEntitiesTableUpdate("baseMaps"));
    dispatch(triggerAnnotationsUpdate());
  }

  function handleReset() {
    updatePrintZone(baseMap.id, null);
  }

  return {
    zone,
    isStored,
    isDefaultFromPdf,
    locked,
    derivedScale,
    scaleMismatch,
    presetValue,
    effectiveScale,
    handlePresetChange,
    handleFormatChange,
    handleOrientationChange,
    handleScaleChange,
    handleFit,
    handleCenter,
    handleApplyScale,
    handleReset,
  };
}
